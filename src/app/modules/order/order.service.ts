import httpStatus from "http-status";
import { prisma } from "../../lib/prisma";
import AppError from "../../errorHelper/AppError";
import OutOfStockError from "../../errorHelper/OutOfStockError";
import { calculateDiscountedPrice } from "../../utils/offerUtils";
import { NotificationType, Order, OrderItem, OrderStatus, Prisma } from "../../../../generated/prisma/client";
import { stripe } from "../../lib/stripe";
import { TCreateOrderInput } from "./order.interface";
import { IQueryParams } from "../../interfaces/query.interface";
import { QueryBuilder } from "../../utils/queryBuilder";
import {
  orderFilterableFields,
  orderListRelationFields,
  orderNumericSearchableFields,
  orderSearchableFields,
  paymentFilterableFields,
  paymentListRelationFields,
  paymentNumericSearchableFields,
  paymentSearchableFields,
  userPaymentFilterableFields,
  userPaymentListRelationFields,
  userPaymentNumericSearchableFields,
  userPaymentSearchableFields,
  vatIncludedIn,
} from "./order.constants";
import { InvoiceService } from "../invoice/invoice.service";
import {
  formatOrderNumber,
  normalizeOrderNumberSearch,
} from "../../utils/orderNumber";
import {
  recordStatusChange,
  StatusActor,
  statusEntry,
  SYSTEM_ACTORS,
} from "./order.statusHistory";
import { sendEmail } from "../../utils/email";
import config from "../../config/env";
import { sumNetRevenue } from "../../utils/revenue";
import { startOfUkDay } from "../../utils/ukTime";

const createOrderFromCart = async (
  userId: string,
  input: TCreateOrderInput,
) => {
  const {
    shippingStreet,
    shippingCity,
    shippingCountry,
    shippingPostalCode,
    contactNumber,
    billingSameAsShipping = true,
    billingStreet,
    billingCity,
    billingCountry,
    billingPostalCode,
  } = input;

  // Resolve billing — copy from shipping when the flag is set
  const billing = billingSameAsShipping
    ? {
        billingStreet: shippingStreet,
        billingCity: shippingCity,
        billingCountry: shippingCountry,
        billingPostalCode: shippingPostalCode,
      }
    : {
        billingStreet: billingStreet!,
        billingCity: billingCity!,
        billingCountry: billingCountry ?? "UK",
        billingPostalCode: billingPostalCode!,
      };

  const cart = await prisma.cart.findUnique({
    where: { userId },
    include: {
      cartItems: {
        include: {
          variant: {
            include: {
              product: { select: { title: true } },
              offerAssignment: {
                select: {
                  startsAt: true,
                  endsAt: true,
                  offer: {
                    select: { type: true, value: true, isActive: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!cart || cart.cartItems.length === 0) {
    throw new AppError(httpStatus.BAD_REQUEST, "Cart is empty");
  }

  // Validate all items before touching anything
  for (const item of cart.cartItems) {
    const { variant } = item;

    if (variant.isDeleted || !variant.isActive) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        `"${variant.sku}" is no longer available`,
      );
    }

    if (variant.stock < item.quantity) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        `Insufficient stock for "${variant.sku}". Only ${variant.stock} available.`,
      );
    }
  }

  // Build order items and compute total
  let total = 0;
  const orderItemsData = cart.cartItems.map((item) => {
    const { variant } = item;
    const unitPrice = variant.price;
    const discountedPrice = calculateDiscountedPrice(
      unitPrice,
      variant.offerAssignment,
    );
    const effectivePrice = discountedPrice ?? unitPrice;
    const discount = unitPrice - effectivePrice;
    const finalPrice = effectivePrice * item.quantity;

    total += finalPrice;

    return {
      variantId: variant.id,
      productName: variant.product.title,
      sku: variant.sku,
      unitPrice,
      quantity: item.quantity,
      discount: Math.round(discount * 100) / 100,
      finalPrice: Math.round(finalPrice * 100) / 100,
      image: variant.images[0] || null,
      attributes: {
        model: variant.model,
        colorName: variant.colorName,
        colorCode: variant.colorCode,
        ram: variant.ram,
        storage: variant.storage,
        processor: variant.processor,
        screenSize: variant.screenSize,
        condition: variant.condition,
      },
    };
  });

  // Prices are VAT-inclusive: the customer is charged the item total. The
  // VAT shown is 20% of the subtotal (list prices × quantity, before offer
  // discounts) — stored for display only, never deducted.
  const totalInCents = Math.round(total * 100);
  const chargedTotal = totalInCents / 100;
  const subtotal = orderItemsData.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0,
  );
  const vatAmount = vatIncludedIn(subtotal);

  // Fetch the user once — needed for Stripe billing_details (receipt, AVS context)
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, email: true },
  });

  // Reserve the running number first so the order is inserted with its
  // finished order number in one write (TV + yymmdd + N + displayId). A
  // reserved number is never reused, even if the insert below fails.
  const [reserved] = await prisma.$queryRaw<{ nextval: bigint }[]>`
    SELECT nextval(pg_get_serial_sequence('"orders"', 'displayId'))`;
  const displayId = Number(reserved!.nextval);
  const createdAt = new Date();
  const orderNumber = formatOrderNumber(displayId, createdAt);

  // Create order in DB first (PENDING — no stock change yet)
  const order = await prisma.order.create({
    data: {
      displayId,
      orderNumber,
      createdAt,
      userId,
      total: chargedTotal,
      vatAmount,
      shippingStreet,
      shippingCity,
      shippingCountry,
      shippingPostalCode,
      contactNumber: contactNumber ?? null,
      ...billing,
      billingSameAsShipping,
      orderItems: { create: orderItemsData },
      statusHistory: [
        statusEntry(null, OrderStatus.PENDING, {
          type: "CUSTOMER",
          id: userId,
          name: user?.name ?? "Customer",
        }),
      ],
    },
    include: { orderItems: true },
  });

  // Map UK → GB for Stripe (ISO 3166-1 alpha-2). Stripe rejects "UK".
  const toIso = (country: string) =>
    country.trim().toUpperCase() === "UK" ? "GB" : country.trim().toUpperCase();

  // Create Stripe PaymentIntent.
  // - `shipping` is sent to Stripe for fulfillment context + fraud signal
  // - billing address goes in `metadata` for dispute records (the actual
  //   AVS-bearing `billing_details` must be attached by the frontend at
  //   confirm time via PaymentElement / stripe.confirmPayment)
  const paymentIntent = await stripe.paymentIntents.create(
    {
      amount: totalInCents,
      currency: "gbp",
      // Card only. (`payment_method_types` was replaced by this in API 2026-09-30.endive.)
      allowed_payment_method_types: ["card"],
      ...(user?.email ? { receipt_email: user.email } : {}),
      shipping: {
        name: user?.name ?? "Customer",
        ...(contactNumber ? { phone: contactNumber } : {}),
        address: {
          line1: shippingStreet,
          city: shippingCity,
          postal_code: shippingPostalCode,
          country: toIso(shippingCountry),
        },
      },
      // Shown in the Stripe dashboard, so payments match orders at a glance.
      description: `Order ${order.orderNumber}`,
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        userId,
        billingStreet: billing.billingStreet,
        billingCity: billing.billingCity,
        billingPostalCode: billing.billingPostalCode,
        billingCountry: toIso(billing.billingCountry),
        billingSameAsShipping: String(billingSameAsShipping),
      },
    },
    { idempotencyKey: order.id },
  );

  // Store paymentIntentId on the order
  await prisma.order.update({
    where: { id: order.id },
    data: { paymentIntentId: paymentIntent.id },
  });

  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    clientSecret: paymentIntent.client_secret,
    total: order.total,
    vatAmount: order.vatAmount,
  };
};

// Called by webhook: payment_intent.succeeded
const handlePaymentSuccess = async (paymentIntentId: string) => {
  const order = await prisma.order.findFirst({
    where: { paymentIntentId },
    include: { orderItems: true },
  });

  if (!order) return; // unrelated intent
  if (order.status !== OrderStatus.PENDING) return; // already handled

  let txResult: {
    user: { name: string; email: string } | null;
    adminEmails: string[];
  } | null;

  try {
    txResult = await prisma.$transaction(async (tx) => {
      // Claim the order atomically (PENDING → PAID). Stripe can deliver the
      // same event more than once, concurrently — the row lock serializes the
      // deliveries and every loser sees count 0, so one order can never
      // decrement stock twice.
      const claimed = await tx.order.updateMany({
        where: { id: order.id, status: OrderStatus.PENDING },
        data: { status: OrderStatus.PAID, paidAt: new Date() },
      });
      if (claimed.count === 0) return null;
      await recordStatusChange(
        tx,
        order.id,
        OrderStatus.PENDING,
        OrderStatus.PAID,
        SYSTEM_ACTORS.payment,
      );

      // Decrement stock only where enough remains. Checkout reserves nothing,
      // so an item can sell out while this customer is paying — count 0
      // catches that, and aborting rolls the PAID claim back with it.
      for (const item of order.orderItems) {
        const decremented = await tx.productVariant.updateMany({
          where: { id: item.variantId, stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } },
        });
        if (decremented.count === 0) {
          throw new OutOfStockError(item.sku);
        }
      }

      // Clear the user's cart
      const cart = await tx.cart.findUnique({
        where: { userId: order.userId },
      });
      if (cart) {
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      }

      // Notify the user
      await tx.notification.create({
        data: {
          userId: order.userId,
          type: "ORDER_CONFIRMED",
          title: "Order Confirmed",
          message: `Your order ${order.orderNumber} has been confirmed. Total: £${order.total.toFixed(2)}`,
          metadata: { orderId: order.id, total: order.total },
        },
      });

      // Notify all admins
      const admins = await tx.user.findMany({
        where: { role: { in: ["ADMIN", "SUPER_ADMIN"] } },
        select: { id: true, email: true },
      });

      if (admins.length > 0) {
        await tx.notification.createMany({
          data: admins.map((admin) => ({
            userId: admin.id,
            type: "ORDER_CONFIRMED" as const,
            title: "New Order Received",
            message: `Order ${order.orderNumber} placed — £${order.total.toFixed(2)} (${order.orderItems.length} item${order.orderItems.length > 1 ? "s" : ""})`,
            metadata: { orderId: order.id, total: order.total, customerId: order.userId },
          })),
        });
      }

      const userRecord = await tx.user.findUnique({
        where: { id: order.userId },
        select: { name: true, email: true },
      });

      return {
        user: userRecord,
        adminEmails: admins.map((a) => a.email).filter(Boolean) as string[],
      };
    });
  } catch (err) {
    if (err instanceof OutOfStockError) {
      // The card was charged but the stock is gone. Refund in full and close
      // the order out. If anything in there fails, the error propagates → the
      // webhook returns 500 → Stripe redelivers and this path re-runs safely
      // (the Stripe refund is idempotency-keyed, the DB writes status-guarded).
      await refundOutOfStockOrder(order, err.sku);
      return;
    }
    throw err;
  }

  if (!txResult) return; // a concurrent delivery already handled this order
  const { user, adminEmails } = txResult;

  // Issue the invoice now (numbered in payment order) and attach its PDF to
  // the confirmation email. Never allowed to break the payment flow: if this
  // fails, the email goes without it and the invoice is issued on first view.
  let invoiceAttachment: InvoiceAttachment | null = null;
  try {
    const { pdf, fileName } = await InvoiceService.getInvoicePdf(order.id);
    invoiceAttachment = { filename: fileName, content: pdf, contentType: "application/pdf" };
  } catch (err) {
    console.error(`Failed to issue invoice for order ${order.id}:`, err);
  }

  // Await emails before returning. On serverless (Vercel) the function is
  // frozen the moment the webhook responds, so any un-awaited async work is
  // dropped — which is why fire-and-forget emails never sent in production.
  // Still wrapped so an email failure can never break the payment/fulfilment
  // flow (sendOrderEmails uses allSettled internally and won't reject per-email).
  try {
    // Re-read so the emails see the PAID status and paidAt set in the tx.
    const paidOrder =
      (await prisma.order.findUnique({
        where: { id: order.id },
        include: { orderItems: true },
      })) ?? order;
    await sendOrderEmails(paidOrder, user, adminEmails, invoiceAttachment);
  } catch (err) {
    console.error("Failed to send order emails:", err);
  }
};

type InvoiceAttachment = {
  filename: string;
  content: Buffer;
  contentType: string;
};

// A variant sold out between checkout and payment: the customer's card was
// charged for stock that no longer exists. Refund the full amount, mark the
// order REFUNDED with an audit row, and tell the customer (and admins) what
// happened. Safe under webhook redelivery: Stripe replays the original refund
// for the idempotency key instead of moving money twice, and the status guard
// means only one delivery records the refund and sends notifications.
const refundOutOfStockOrder = async (
  order: Order & { orderItems: OrderItem[] },
  soldOutSku: string,
) => {
  const stripeRefund = await stripe.refunds.create(
    { payment_intent: order.paymentIntentId! },
    { idempotencyKey: `oos-refund-${order.id}` },
  );

  const recorded = await prisma.$transaction(async (tx) => {
    const updated = await tx.order.updateMany({
      where: { id: order.id, status: OrderStatus.PENDING },
      data: { status: OrderStatus.REFUNDED, refundedAmount: order.total },
    });
    if (updated.count === 0) return false;
    await recordStatusChange(
      tx,
      order.id,
      OrderStatus.PENDING,
      OrderStatus.REFUNDED,
      SYSTEM_ACTORS.outOfStock,
    );

    await tx.orderRefund.create({
      data: {
        orderId: order.id,
        amount: order.total,
        reason: `Automatic refund — "${soldOutSku}" sold out before the payment completed`,
        stripeRefundId: stripeRefund.id,
        authorName: "System",
      },
    });
    return true;
  });

  if (!recorded) return;

  try {
    await notifyOutOfStockRefund(order, soldOutSku);
  } catch (err) {
    console.error("Failed to send out-of-stock refund notifications:", err);
  }
};

const notifyOutOfStockRefund = async (
  order: Order & { orderItems: OrderItem[] },
  soldOutSku: string,
) => {
  const orderNumber = order.orderNumber;

  const [user, admins] = await Promise.all([
    prisma.user.findUnique({
      where: { id: order.userId },
      select: { name: true, email: true },
    }),
    prisma.user.findMany({
      where: { role: { in: ["ADMIN", "SUPER_ADMIN"] } },
      select: { id: true },
    }),
  ]);

  await prisma.notification.create({
    data: {
      userId: order.userId,
      type: NotificationType.ORDER_REFUNDED,
      title: "Order Refunded — Item Sold Out",
      message: `"${soldOutSku}" sold out just before your payment for order ${orderNumber} completed, so the order was cancelled and your payment of £${order.total.toFixed(2)} has been refunded in full.`,
      metadata: {
        orderId: order.id,
        refundAmount: order.total,
        fullyRefunded: true,
        soldOutSku,
      },
    },
  });

  if (admins.length > 0) {
    await prisma.notification.createMany({
      data: admins.map((admin) => ({
        userId: admin.id,
        type: NotificationType.ORDER_REFUNDED,
        title: "Order Auto-Refunded — Oversell Prevented",
        message: `Order ${orderNumber} was paid after "${soldOutSku}" had sold out. The payment of £${order.total.toFixed(2)} was refunded automatically.`,
        metadata: { orderId: order.id, refundAmount: order.total, soldOutSku },
      })),
    });
  }

  if (!user?.email) return;

  await sendEmail({
    to: user.email,
    subject: `Order Refunded — ${orderNumber}`,
    templateName: "order-refunded",
    templateData: {
      userName: user.name,
      orderNumber,
      total: order.total,
      vatAmount: order.vatAmount,
      refundAmount: order.total,
      fullyRefunded: true,
      orderItems: order.orderItems,
    },
  });
};

// Sends confirmation to user + notification to all admins, in parallel
const sendOrderEmails = async (
  order: Awaited<ReturnType<typeof prisma.order.findFirst>> & {
    orderItems: Array<{
      productName: string;
      sku: string;
      quantity: number;
      finalPrice: number;
      image: string | null;
    }>;
  },
  user: { name: string; email: string } | null,
  adminEmails: string[],
  invoiceAttachment: InvoiceAttachment | null = null,
) => {
  if (!order) return;

  const orderNumber = order.orderNumber;
  const paidAt = (order.paidAt ?? new Date()).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const sharedTemplateData = {
    orderNumber,
    paidAt,
    total: order.total,
    vatAmount: order.vatAmount,
    orderItems: order.orderItems,
    shippingStreet: order.shippingStreet,
    shippingCity: order.shippingCity,
    shippingCountry: order.shippingCountry,
    shippingPostalCode: order.shippingPostalCode,
    contactNumber: order.contactNumber,
  };

  const tasks: Promise<unknown>[] = [];

  if (user?.email) {
    tasks.push(
      sendEmail({
        to: user.email,
        subject: `Order confirmed ${orderNumber}`,
        templateName: "order-confirmation",
        templateData: {
          ...sharedTemplateData,
          userName: user.name,
          hasInvoice: !!invoiceAttachment,
        },
        ...(invoiceAttachment ? { attachments: [invoiceAttachment] } : {}),
      }),
    );
  }

  if (adminEmails.length > 0) {
    const adminOrderUrl = `${config.app_url ?? ""}/admin-dashboard/order/${order.id}`;
    tasks.push(
      ...adminEmails.map((adminEmail) =>
        sendEmail({
          to: adminEmail,
          subject: `New order ${orderNumber} — £${order.total.toFixed(2)}`,
          templateName: "new-order-admin",
          templateData: {
            ...sharedTemplateData,
            userName: user?.name ?? "Unknown",
            userEmail: user?.email ?? "",
            itemCount: order.orderItems.length,
            adminOrderUrl,
          },
        }),
      ),
    );
  }

  await Promise.allSettled(tasks);
};

// Called by webhook: payment_intent.payment_failed
const handlePaymentFailed = async (paymentIntentId: string) => {
  const order = await prisma.order.findFirst({
    where: { paymentIntentId },
  });

  if (!order) return;
  if (order.status !== OrderStatus.PENDING) return;

  await prisma.$transaction(async (tx) => {
    const updated = await tx.order.updateMany({
      where: { id: order.id, status: OrderStatus.PENDING },
      data: { status: OrderStatus.CANCELLED },
    });
    if (updated.count === 0) return;
    await recordStatusChange(
      tx,
      order.id,
      OrderStatus.PENDING,
      OrderStatus.CANCELLED,
      SYSTEM_ACTORS.paymentFailed,
    );
  });
};

const getUserOrdersFromDB = async (userId: string) => {
  // PENDING orders are unpaid checkouts (abandoned or awaiting payment) —
  // they only become real orders once the webhook marks them PAID, so they
  // are hidden from the customer's order list.
  const orders = await prisma.order.findMany({
    where: { userId, status: { not: OrderStatus.PENDING } },
    omit: { statusHistory: true }, // admin-only audit log
    include: {
      orderItems: {
        select: {
          id: true,
          displayId: true,
          productName: true,
          sku: true,
          unitPrice: true,
          quantity: true,
          discount: true,
          finalPrice: true,
          image: true,
          attributes: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return orders;
};

const getOrderByIdFromDB = async (userId: string, orderId: string) => {
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId },
    omit: { statusHistory: true }, // admin-only audit log
    include: { orderItems: true },
  });

  if (!order) {
    throw new AppError(httpStatus.NOT_FOUND, "Order not found");
  }

  return order;
};

const cancelOrderInDB = async (userId: string, orderId: string) => {
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId },
    include: { orderItems: true },
  });

  if (!order) {
    throw new AppError(httpStatus.NOT_FOUND, "Order not found");
  }

  if (order.status !== OrderStatus.PENDING) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Cannot cancel an order with status "${order.status}"`,
    );
  }

  // Cancel the PaymentIntent on Stripe so the user isn't charged
  if (order.paymentIntentId) {
    await stripe.paymentIntents.cancel(order.paymentIntentId);
  }

  const customer = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true },
  });
  return prisma.$transaction(async (tx) => {
    await recordStatusChange(tx, orderId, order.status, OrderStatus.CANCELLED, {
      type: "CUSTOMER",
      id: userId,
      name: customer?.name ?? "Customer",
    });
    return tx.order.update({
      where: { id: orderId },
      data: { status: OrderStatus.CANCELLED },
      omit: { statusHistory: true },
    });
  });
};

// ─────────── Admin ───────────────────────────────────────────────────────

// Defines which status transitions are allowed from each state.
const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: [OrderStatus.CANCELLED],
  PAID: [OrderStatus.SHIPPED, OrderStatus.REFUNDED, OrderStatus.CANCELLED],
  SHIPPED: [OrderStatus.COMPLETED, OrderStatus.REFUNDED],
  COMPLETED: [OrderStatus.REFUNDED],
  CANCELLED: [],
  REFUNDED: [],
};

// Headline numbers for the admin orders page. Pending (unpaid) checkouts are
// excluded, like everywhere else in the admin. Revenue uses the same rules as
// the dashboard: PAID + SHIPPED + COMPLETED totals, last 30 days by paidAt.
const getOrderStatsForAdmin = async () => {
  const thirtyDaysAgo = startOfUkDay(new Date(), -30);

  // Revenue = charged − refunded over paid orders (utils/revenue.ts), the
  // same figure the dashboard shows.
  const [byStatus, revenueAllTime, revenueLast30Days] = await Promise.all([
    prisma.order.groupBy({
      by: ["status"],
      where: { status: { not: OrderStatus.PENDING } },
      _count: { _all: true },
    }),
    sumNetRevenue(),
    sumNetRevenue({ paidAt: { gte: thirtyDaysAgo } }),
  ]);

  const count = (status: OrderStatus) =>
    byStatus.find((row) => row.status === status)?._count._all ?? 0;

  return {
    total: byStatus.reduce((sum, row) => sum + row._count._all, 0),
    toShip: count(OrderStatus.PAID),
    shipped: count(OrderStatus.SHIPPED),
    completed: count(OrderStatus.COMPLETED),
    cancelled: count(OrderStatus.CANCELLED),
    refunded: count(OrderStatus.REFUNDED),
    revenueAllTime,
    revenueLast30Days,
  };
};

const getAllOrdersForAdmin = async (query: IQueryParams) => {
  const { minTotal, maxTotal, from, to, ...restQuery } = query;
  // "tv-261111-n21" etc. → "TV261111N21" so order-number searches match.
  if (typeof restQuery.searchTerm === "string") {
    restQuery.searchTerm = normalizeOrderNumberSearch(restQuery.searchTerm);
  }

  const rangeFilter: Prisma.OrderWhereInput = {};
  // Hide unpaid checkouts (PENDING) by default. Applied only when no explicit
  // ?status= filter is present — .where() deep-merges AFTER .filter(), so it
  // would otherwise clobber a requested status (e.g. ?status=PAID).
  if (!restQuery.status) {
    rangeFilter.status = { not: OrderStatus.PENDING };
  }
  if (minTotal || maxTotal) {
    rangeFilter.total = {
      ...(minTotal && { gte: Number(minTotal) }),
      ...(maxTotal && { lte: Number(maxTotal) }),
    };
  }
  if (from || to) {
    rangeFilter.createdAt = {
      ...(from && { gte: new Date(from) }),
      ...(to && { lte: new Date(to) }),
    };
  }

  const queryBuilder = new QueryBuilder<
    Order,
    Prisma.OrderWhereInput,
    Prisma.OrderInclude
  >(prisma.order, restQuery, {
    searchableFields: orderSearchableFields,
    numericSearchableFields: orderNumericSearchableFields,
    filterableFields: orderFilterableFields,
    listRelationFields: orderListRelationFields,
  });

  return queryBuilder
    .search()
    .filter()
    .where(rangeFilter)
    .include({
      user: {
        select: { id: true, name: true, email: true, image: true },
      },
      _count: { select: { orderItems: true } },
    })
    .paginate()
    .sort()
    .execute();
};

const getOrderByIdForAdmin = async (orderId: string) => {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: {
        select: { id: true, name: true, email: true, image: true },
      },
      orderItems: {
        include: {
          variant: {
            select: {
              id: true,
              displayId: true,
              stock: true,
              isActive: true,
              isDeleted: true,
              product: {
                select: { id: true, displayId: true, slug: true, isDeleted: true },
              },
            },
          },
        },
      },
      notes: {
        orderBy: { createdAt: "desc" },
      },
      refunds: {
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!order) {
    throw new AppError(httpStatus.NOT_FOUND, "Order not found");
  }

  return order;
};

type TStatusUpdateInput = {
  status: OrderStatus;
  trackingNumber?: string;
  carrier?: string;
  trackingLink?: string;
  deliveryType?: string;
};

const updateOrderStatusByAdmin = async (
  orderId: string,
  input: TStatusUpdateInput,
  author: { id: string; name: string },
) => {
  const {
    status: newStatus,
    trackingNumber,
    carrier,
    trackingLink,
    deliveryType,
  } = input;

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { orderItems: true, user: { select: { name: true, email: true } } },
  });

  if (!order) {
    throw new AppError(httpStatus.NOT_FOUND, "Order not found");
  }

  const allowed = ALLOWED_TRANSITIONS[order.status];
  if (!allowed.includes(newStatus)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Cannot transition from "${order.status}" to "${newStatus}". Allowed: [${allowed.join(", ") || "none"}]`,
    );
  }

  const actor: StatusActor = { type: "ADMIN", id: author.id, name: author.name };
  let updated: Order;

  if (newStatus === OrderStatus.REFUNDED) {
    // REFUNDED via the status endpoint = full refund of the remaining balance
    // with every item restocked — preserves the legacy semantics of this
    // endpoint. Partial refunds (and refunds without restock) go through
    // refundOrderByAdmin via POST /admin/:orderId/refund. The refund flow
    // sends its own customer notification (and records the status change),
    // so the status-change notify below deliberately no-ops for REFUNDED.
    await refundOrderByAdmin(orderId, author, {
      restock: order.orderItems.map((item) => ({
        orderItemId: item.id,
        quantity: item.quantity,
      })),
    });
    updated = (await prisma.order.findUnique({ where: { id: orderId } }))!;
  } else if (
    newStatus === OrderStatus.CANCELLED &&
    order.status === OrderStatus.PAID
  ) {
    // CANCELLED from PAID: restore stock (no Stripe refund — admin decides separately)
    updated = await prisma.$transaction(async (tx) => {
      for (const item of order.orderItems) {
        await tx.productVariant.update({
          where: { id: item.variantId },
          data: { stock: { increment: item.quantity } },
        });
      }
      await recordStatusChange(tx, orderId, order.status, newStatus, actor);
      return tx.order.update({
        where: { id: orderId },
        data: { status: OrderStatus.CANCELLED },
      });
    });
  } else if (newStatus === OrderStatus.SHIPPED) {
    // SHIPPED: persist tracking info + shippedAt
    updated = await prisma.$transaction(async (tx) => {
      await recordStatusChange(tx, orderId, order.status, newStatus, actor);
      return tx.order.update({
        where: { id: orderId },
        data: {
          status: OrderStatus.SHIPPED,
          trackingNumber: trackingNumber!,
          carrier: carrier!,
          ...(trackingLink ? { trackingLink } : {}),
          ...(deliveryType ? { deliveryType } : {}),
          shippedAt: new Date(),
        },
      });
    });
  } else {
    // COMPLETED / CANCELLED-from-PENDING — simple status update
    updated = await prisma.$transaction(async (tx) => {
      await recordStatusChange(tx, orderId, order.status, newStatus, actor);
      return tx.order.update({
        where: { id: orderId },
        data: { status: newStatus },
      });
    });
  }

  // Notify customer (in-app + email); on SHIPPED also alert every admin with
  // the tracking details. Awaited via allSettled — un-awaited work is dropped
  // on serverless (see the webhook email note above) — but a notification
  // failure can never undo the status change.
  const notifyTasks: Promise<unknown>[] = [
    notifyCustomerOfStatusChange({ ...order, ...updated }, newStatus, order.user),
  ];
  if (newStatus === OrderStatus.SHIPPED) {
    notifyTasks.push(notifyAdminsOfShipment({ ...order, ...updated }, order.user));
  }
  const notifyResults = await Promise.allSettled(notifyTasks);
  for (const result of notifyResults) {
    if (result.status === "rejected") {
      console.error("Failed to send status-change notifications:", result.reason);
    }
  }

  return updated;
};

// ─────────── Order details (admin) ───────────────────────────────────────

type TOrderDetailsInput = {
  // undefined = leave unchanged, null = clear
  customerNote?: string | null | undefined;
  serials?: { key: string; value: string }[] | null | undefined;
};

// Saves the note shown to the customer and the device serials. Any status;
// no notification — the customer sees the note next time they open the order.
const updateOrderDetailsByAdmin = async (
  orderId: string,
  input: TOrderDetailsInput,
) => {
  const exists = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true },
  });
  if (!exists) {
    throw new AppError(httpStatus.NOT_FOUND, "Order not found");
  }

  const { customerNote, serials } = input;
  return prisma.order.update({
    where: { id: orderId },
    data: {
      ...(customerNote !== undefined ? { customerNote } : {}),
      ...(serials !== undefined
        ? { serials: serials?.length ? serials : Prisma.DbNull }
        : {}),
    },
    select: { id: true, customerNote: true, serials: true, updatedAt: true },
  });
};

// ─────────── Refunds (admin) ─────────────────────────────────────────────

type TRefundInput = {
  amount?: number;
  reason?: string;
  restock?: Array<{ orderItemId: string; quantity: number }>;
};

// Refund policy: money can only go back within this window of the order date.
const REFUND_WINDOW_MONTHS = 6;

// Issues a (possibly partial) Stripe refund and records it as an OrderRefund
// row. Restocking is explicit — only the quantities listed in `restock` go
// back into inventory (a goodwill refund returns no items). The order's
// status is left alone until cumulative refunds reach the full total, at
// which point it flips to REFUNDED automatically.
const refundOrderByAdmin = async (
  orderId: string,
  author: { id: string; name: string },
  input: TRefundInput,
) => {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      orderItems: true,
      user: { select: { name: true, email: true } },
    },
  });

  if (!order) {
    throw new AppError(httpStatus.NOT_FOUND, "Order not found");
  }
  if (!order.paymentIntentId || !order.paidAt) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "This order has no captured payment to refund",
    );
  }
  if (order.status === OrderStatus.REFUNDED) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "This order has already been fully refunded",
    );
  }

  const refundDeadline = new Date(order.createdAt);
  refundDeadline.setMonth(refundDeadline.getMonth() + REFUND_WINDOW_MONTHS);
  if (new Date() > refundDeadline) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Refunds are only possible within ${REFUND_WINDOW_MONTHS} months of the order date. This order was placed on ${order.createdAt.toISOString().slice(0, 10)} and is no longer refundable.`,
    );
  }

  // All money maths in integer pence — float arithmetic drifts.
  const totalPence = Math.round(order.total * 100);
  const refundedPence = Math.round(order.refundedAmount * 100);
  const remainingPence = totalPence - refundedPence;
  const amountPence =
    input.amount !== undefined
      ? Math.round(input.amount * 100)
      : remainingPence;

  if (amountPence <= 0) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Refund amount must be greater than zero",
    );
  }
  if (amountPence > remainingPence) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Refund amount exceeds the remaining refundable balance of £${(remainingPence / 100).toFixed(2)}`,
    );
  }

  // Validate restock lines against this order's items before moving money
  const restock = input.restock ?? [];
  const itemsById = new Map(order.orderItems.map((i) => [i.id, i]));
  for (const line of restock) {
    const item = itemsById.get(line.orderItemId);
    if (!item) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        `Order item "${line.orderItemId}" does not belong to this order`,
      );
    }
    if (line.quantity > item.quantity) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        `Cannot restock ${line.quantity} of "${item.sku}" — only ${item.quantity} were ordered`,
      );
    }
  }

  // Move the money first — nothing may be recorded unless Stripe accepted it.
  const stripeRefund = await stripe.refunds.create({
    payment_intent: order.paymentIntentId,
    amount: amountPence,
  });

  const newRefundedPence = refundedPence + amountPence;
  const fullyRefunded = newRefundedPence >= totalPence;

  const refund = await prisma.$transaction(async (tx) => {
    for (const line of restock) {
      const item = itemsById.get(line.orderItemId)!;
      await tx.productVariant.update({
        where: { id: item.variantId },
        data: { stock: { increment: line.quantity } },
      });
    }

    await tx.order.update({
      where: { id: orderId },
      data: {
        refundedAmount: newRefundedPence / 100,
        ...(fullyRefunded ? { status: OrderStatus.REFUNDED } : {}),
      },
    });
    if (fullyRefunded) {
      await recordStatusChange(tx, orderId, order.status, OrderStatus.REFUNDED, {
        type: "ADMIN",
        id: author.id,
        name: author.name,
      });
    }

    return tx.orderRefund.create({
      data: {
        orderId,
        amount: amountPence / 100,
        reason: input.reason ?? null,
        stripeRefundId: stripeRefund.id,
        authorId: author.id,
        authorName: author.name,
      },
    });
  });

  // Notify the customer (in-app + email). Awaited — see the serverless note
  // in handlePaymentSuccess — but a notification failure can't undo a refund.
  try {
    await notifyCustomerOfRefund(
      order,
      order.user,
      amountPence / 100,
      fullyRefunded,
    );
  } catch (err) {
    console.error("Failed to send refund notifications:", err);
  }

  return {
    refund,
    refundedAmount: newRefundedPence / 100,
    remainingAmount: (totalPence - newRefundedPence) / 100,
    fullyRefunded,
    orderStatus: fullyRefunded ? OrderStatus.REFUNDED : order.status,
  };
};

const notifyCustomerOfRefund = async (
  order: Order & {
    orderItems: Array<{
      productName: string;
      sku: string;
      quantity: number;
      finalPrice: number;
      image: string | null;
    }>;
  },
  user: { name: string; email: string } | null,
  refundAmount: number,
  fullyRefunded: boolean,
) => {
  const orderNumber = order.orderNumber;
  const title = fullyRefunded ? "Order Refunded" : "Partial Refund Issued";

  await prisma.notification.create({
    data: {
      userId: order.userId,
      type: NotificationType.ORDER_REFUNDED,
      title,
      message: `£${refundAmount.toFixed(2)} has been refunded on order ${orderNumber}. The funds will return to your original payment method.`,
      metadata: { orderId: order.id, refundAmount, fullyRefunded },
    },
  });

  if (!user?.email) return;

  await sendEmail({
    to: user.email,
    subject: `${title} — ${orderNumber}`,
    templateName: "order-refunded",
    templateData: {
      userName: user.name,
      orderNumber,
      total: order.total,
      vatAmount: order.vatAmount,
      refundAmount,
      fullyRefunded,
      orderItems: order.orderItems,
    },
  }).catch((err) => console.error("Failed to send refund email:", err));
};

// ─────────── Status-change notifications ────────────────────────────────

// REFUNDED is absent from both maps on purpose — refund notifications (with
// the refunded amount) are sent by notifyCustomerOfRefund in the refund flow.
const STATUS_NOTIFICATION_TYPE: Partial<Record<OrderStatus, NotificationType>> = {
  SHIPPED: NotificationType.ORDER_SHIPPED,
  COMPLETED: NotificationType.ORDER_COMPLETED,
  CANCELLED: NotificationType.ORDER_CANCELLED,
};

const STATUS_EMAIL_TEMPLATE: Partial<Record<OrderStatus, string>> = {
  SHIPPED: "order-shipped",
  COMPLETED: "order-completed",
  CANCELLED: "order-cancelled",
};

const notifyCustomerOfStatusChange = async (
  order: Order & {
    orderItems: Array<{
      productName: string;
      sku: string;
      quantity: number;
      finalPrice: number;
      image: string | null;
    }>;
  },
  newStatus: OrderStatus,
  user: { name: string; email: string } | null,
) => {
  const notifType = STATUS_NOTIFICATION_TYPE[newStatus];
  const templateName = STATUS_EMAIL_TEMPLATE[newStatus];
  if (!notifType || !templateName) return;

  const orderNumber = order.orderNumber;

  const messageByStatus: Record<string, { title: string; message: string }> = {
    SHIPPED: {
      title: "Order Shipped",
      message: `Your order ${orderNumber} is on its way${order.carrier ? ` with ${order.carrier}` : ""}.`,
    },
    COMPLETED: {
      title: "Order Completed",
      message: `Your order ${orderNumber} has been completed. Thanks for shopping with us!`,
    },
    CANCELLED: {
      title: "Order Cancelled",
      message: `Your order ${orderNumber} has been cancelled.`,
    },
  };

  const { title, message } = messageByStatus[newStatus]!;

  await prisma.notification.create({
    data: {
      userId: order.userId,
      type: notifType,
      title,
      message,
      metadata: { orderId: order.id, status: newStatus },
    },
  });

  if (!user?.email) return;

  await sendEmail({
    to: user.email,
    subject: `${title} — ${orderNumber}`,
    templateName,
    templateData: {
      userName: user.name,
      orderNumber,
      total: order.total,
      vatAmount: order.vatAmount,
      orderItems: order.orderItems,
      shippingStreet: order.shippingStreet,
      shippingCity: order.shippingCity,
      shippingCountry: order.shippingCountry,
      shippingPostalCode: order.shippingPostalCode,
      contactNumber: order.contactNumber,
      trackingNumber: order.trackingNumber,
      carrier: order.carrier,
      trackingLink: order.trackingLink,
      deliveryType: order.deliveryType,
    },
  }).catch((err) => console.error("Failed to send status-change email:", err));
};

// On shipment, every admin gets an in-app notification and an email carrying
// the tracking details, mirroring the new-order admin alerts.
const notifyAdminsOfShipment = async (
  order: Order & {
    orderItems: Array<{
      productName: string;
      sku: string;
      quantity: number;
      finalPrice: number;
      image: string | null;
    }>;
  },
  user: { name: string; email: string } | null,
) => {
  const admins = await prisma.user.findMany({
    where: { role: { in: ["ADMIN", "SUPER_ADMIN"] } },
    select: { id: true, email: true },
  });
  if (admins.length === 0) return;

  const orderNumber = order.orderNumber;

  await prisma.notification.createMany({
    data: admins.map((admin) => ({
      userId: admin.id,
      type: NotificationType.ORDER_SHIPPED,
      title: "Order Shipped",
      message: `Order ${orderNumber} shipped${order.carrier ? ` via ${order.carrier}` : ""}${order.trackingNumber ? ` — tracking ${order.trackingNumber}` : ""}.`,
      metadata: {
        orderId: order.id,
        status: OrderStatus.SHIPPED,
        trackingNumber: order.trackingNumber,
        carrier: order.carrier,
      },
    })),
  });

  const adminEmails = admins.map((a) => a.email).filter(Boolean) as string[];
  if (adminEmails.length === 0) return;

  const adminOrderUrl = `${config.app_url ?? ""}/admin-dashboard/order/${order.id}`;
  const shippedAt = (order.shippedAt ?? new Date()).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  await Promise.allSettled(
    adminEmails.map((adminEmail) =>
      sendEmail({
        to: adminEmail,
        subject: `Order shipped — ${orderNumber}`,
        templateName: "order-shipped-admin",
        templateData: {
          orderNumber,
          shippedAt,
          userName: user?.name ?? "Unknown",
          userEmail: user?.email ?? "",
          trackingNumber: order.trackingNumber,
          carrier: order.carrier,
          trackingLink: order.trackingLink,
          deliveryType: order.deliveryType,
          itemCount: order.orderItems.length,
          orderItems: order.orderItems,
          total: order.total,
          vatAmount: order.vatAmount,
          shippingStreet: order.shippingStreet,
          shippingCity: order.shippingCity,
          shippingCountry: order.shippingCountry,
          shippingPostalCode: order.shippingPostalCode,
          contactNumber: order.contactNumber,
          adminOrderUrl,
        },
      }).catch((err) =>
        console.error("Failed to send admin shipped email:", err),
      ),
    ),
  );
};

// ─────────── Auto-complete shipped orders ───────────────────────────────

const AUTO_COMPLETE_AFTER_DAYS = 4;

// Invoked by the daily cron route: flips orders that have been SHIPPED for
// 4+ days to COMPLETED. The status guard inside each updateMany means an
// order that was refunded (or otherwise moved) between the find and the
// update is silently skipped — only orders still in SHIPPED can ever be
// touched, and re-runs are no-ops.
const autoCompleteShippedOrders = async () => {
  const cutoff = new Date(
    Date.now() - AUTO_COMPLETE_AFTER_DAYS * 24 * 60 * 60 * 1000,
  );

  const dueOrders = await prisma.order.findMany({
    where: { status: OrderStatus.SHIPPED, shippedAt: { lte: cutoff } },
    include: {
      orderItems: {
        select: {
          productName: true,
          sku: true,
          quantity: true,
          finalPrice: true,
          image: true,
        },
      },
      user: { select: { name: true, email: true } },
    },
  });

  let completed = 0;
  for (const order of dueOrders) {
    const result = await prisma.$transaction(async (tx) => {
      const r = await tx.order.updateMany({
        where: { id: order.id, status: OrderStatus.SHIPPED },
        data: { status: OrderStatus.COMPLETED },
      });
      if (r.count > 0) {
        await recordStatusChange(
          tx,
          order.id,
          OrderStatus.SHIPPED,
          OrderStatus.COMPLETED,
          SYSTEM_ACTORS.autoComplete,
        );
      }
      return r;
    });
    if (result.count === 0) continue;

    completed += 1;
    await notifyCustomerOfStatusChange(
      { ...order, status: OrderStatus.COMPLETED },
      OrderStatus.COMPLETED,
      order.user,
    ).catch((err) =>
      console.error(
        `Failed to send auto-complete notifications for order ${order.id}:`,
        err,
      ),
    );
  }

  return { checked: dueOrders.length, completed };
};

// ─────────── Delete stale pending orders ────────────────────────────────

const DELETE_PENDING_AFTER_HOURS = 24;

// Invoked by the daily cron route: removes PENDING orders (abandoned
// checkouts) older than 24 hours. Order items and notes go with them via
// onDelete: Cascade. For each order the Stripe PaymentIntent is cancelled
// FIRST — deleting the row while the intent is still payable would let a
// customer be charged for an order that no longer exists. An intent that is
// already succeeded/processing means the payment webhook is about to flip
// the order to PAID, so that order is skipped; the delete itself is guarded
// on status so a mid-sweep payment can never be wiped.
const deleteStalePendingOrders = async () => {
  const cutoff = new Date(
    Date.now() - DELETE_PENDING_AFTER_HOURS * 60 * 60 * 1000,
  );

  const staleOrders = await prisma.order.findMany({
    where: { status: OrderStatus.PENDING, createdAt: { lte: cutoff } },
    select: { id: true, paymentIntentId: true },
  });

  let deleted = 0;
  let skipped = 0;
  for (const order of staleOrders) {
    if (order.paymentIntentId) {
      try {
        const pi = await stripe.paymentIntents.retrieve(order.paymentIntentId);
        if (pi.status === "succeeded" || pi.status === "processing") {
          skipped += 1;
          continue;
        }
        if (pi.status !== "canceled") {
          await stripe.paymentIntents.cancel(order.paymentIntentId);
        }
      } catch (err) {
        // Stripe unreachable or the intent changed state mid-flight — leave
        // this order for the next run rather than risk deleting a payable one.
        skipped += 1;
        console.error(
          `[cron/daily] could not cancel payment intent for pending order ${order.id}, skipping:`,
          err,
        );
        continue;
      }
    }

    const result = await prisma.order.deleteMany({
      where: { id: order.id, status: OrderStatus.PENDING },
    });
    deleted += result.count;
  }

  return { checked: staleOrders.length, deleted, skipped };
};

// ─────────── Payment history (admin) ────────────────────────────────────

// Headline numbers for the admin payments page. Same scope as the payments
// list: every order that has actually been paid (paidAt set), whatever its
// status is now. Refunds come from the refundedAmount cache (partials included).
const getPaymentStatsForAdmin = async () => {
  const thirtyDaysAgo = startOfUkDay(new Date(), -30);
  const paid: Prisma.OrderWhereInput = { paidAt: { not: null } };

  const [allTime, refundedOrders, last30Days] = await Promise.all([
    prisma.order.aggregate({
      where: paid,
      _sum: { total: true, refundedAmount: true },
      _count: { _all: true },
    }),
    prisma.order.count({ where: { ...paid, refundedAmount: { gt: 0 } } }),
    prisma.order.aggregate({
      where: { paidAt: { gte: thirtyDaysAgo } },
      _sum: { total: true },
      _count: { _all: true },
    }),
  ]);

  const collected = allTime._sum.total ?? 0;
  const refunded = allTime._sum.refundedAmount ?? 0;

  return {
    collected,
    paidOrders: allTime._count._all,
    refunded,
    refundedOrders,
    net: collected - refunded,
    collectedLast30Days: last30Days._sum.total ?? 0,
    paidOrdersLast30Days: last30Days._count._all,
  };
};

const getPaymentHistoryForAdmin = async (query: IQueryParams) => {
  const { minTotal, maxTotal, from, to, ...restQuery } = query;
  // "tv-261111-n21" etc. → "TV261111N21" so order-number searches match.
  if (typeof restQuery.searchTerm === "string") {
    restQuery.searchTerm = normalizeOrderNumberSearch(restQuery.searchTerm);
  }

  // Default sort to paidAt so the most recent charges surface first.
  const queryParams: IQueryParams = {
    ...restQuery,
    sortBy: restQuery.sortBy ?? "paidAt",
  };

  // Always scope to orders that have actually been paid. The date-range
  // filter (when supplied) narrows further on paidAt rather than createdAt.
  const baseFilter: Prisma.OrderWhereInput = {
    paidAt:
      from || to
        ? {
            not: null,
            ...(from && { gte: new Date(from) }),
            ...(to && { lte: new Date(to) }),
          }
        : { not: null },
  };

  if (minTotal || maxTotal) {
    baseFilter.total = {
      ...(minTotal && { gte: Number(minTotal) }),
      ...(maxTotal && { lte: Number(maxTotal) }),
    };
  }

  const queryBuilder = new QueryBuilder<
    Order,
    Prisma.OrderWhereInput,
    Prisma.OrderInclude
  >(prisma.order, queryParams, {
    searchableFields: paymentSearchableFields,
    numericSearchableFields: paymentNumericSearchableFields,
    filterableFields: paymentFilterableFields,
    listRelationFields: paymentListRelationFields,
  });

  queryBuilder
    .search()
    .filter()
    .where(baseFilter)
    .paginate()
    .sort();

  // Use a top-level `select` so only the payment-history projection comes
  // back (the QueryBuilder's `.include()` would also pull every scalar).
  // Mutating the built query directly — execute() reads the same object.
  const builtQuery = queryBuilder.getQuery();
  const paymentSelect: Prisma.OrderSelect = {
    id: true,
    displayId: true,
    orderNumber: true,
    total: true,
    status: true,
    // Drives the "Partially refunded" badge and "− £x refunded" note
    refundedAmount: true,
    paymentIntentId: true,
    stripeSessionId: true,
    paidAt: true,
    shippedAt: true,
    user: { select: { name: true, email: true, image: true } },
    _count: { select: { orderItems: true } },
  };
  builtQuery.select = paymentSelect as unknown as Record<
    string,
    boolean | Record<string, unknown>
  >;
  delete builtQuery.include;

  return queryBuilder.execute();
};

const getPaymentDetailForAdmin = async (orderId: string) => {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      user: {
        select: { id: true, name: true, email: true, image: true },
      },
      orderItems: {
        include: {
          variant: {
            select: {
              id: true,
              stock: true,
              isActive: true,
              isDeleted: true,
              product: {
                select: {
                  id: true,
                  slug: true,
                  title: true,
                  isDeleted: true,
                },
              },
            },
          },
        },
      },
      notes: { orderBy: { createdAt: "desc" } },
      refunds: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!order) {
    throw new AppError(httpStatus.NOT_FOUND, "Payment not found");
  }

  if (!order.paymentIntentId) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "This order has no payment record",
    );
  }

  // Live lookup against Stripe for card/receipt/risk data. Degrade gracefully
  // — if Stripe is unreachable the DB record still comes back with stripe=null.
  let stripeInfo: Record<string, unknown> | null = null;
  let stripeError: string | null = null;
  try {
    const pi = await stripe.paymentIntents.retrieve(order.paymentIntentId, {
      expand: ["latest_charge", "latest_charge.payment_method_details"],
    });

    const charge =
      pi.latest_charge && typeof pi.latest_charge !== "string"
        ? pi.latest_charge
        : null;
    const card = charge?.payment_method_details?.card ?? null;
    const outcome = charge?.outcome ?? null;

    stripeInfo = {
      paymentIntentId: pi.id,
      chargeId: charge?.id ?? null,
      amount: pi.amount / 100,
      currency: pi.currency,
      status: pi.status,
      createdAt: new Date(pi.created * 1000).toISOString(),
      receiptUrl: charge?.receipt_url ?? null,
      paymentMethod: card
        ? {
            type: "card",
            brand: card.brand,
            last4: card.last4,
            expMonth: card.exp_month,
            expYear: card.exp_year,
            country: card.country ?? null,
            network: card.network ?? null,
          }
        : null,
      riskLevel: outcome?.risk_level ?? null,
      riskScore: outcome?.risk_score ?? null,
      refunded: charge?.refunded ?? false,
      amountRefunded: charge?.amount_refunded
        ? charge.amount_refunded / 100
        : 0,
    };
  } catch (err) {
    stripeError =
      err instanceof Error ? err.message : "Failed to fetch Stripe details";
  }

  return { ...order, stripe: stripeInfo, stripeError };
};

// ─────────── Admin notes ────────────────────────────────────────────────

const getUserPaymentHistory = async (userId: string, query: IQueryParams) => {
  const { minTotal, maxTotal, from, to, ...restQuery } = query;
  // "tv-261111-n21" etc. → "TV261111N21" so order-number searches match.
  if (typeof restQuery.searchTerm === "string") {
    restQuery.searchTerm = normalizeOrderNumberSearch(restQuery.searchTerm);
  }

  // Most-recent charge first by default.
  const queryParams: IQueryParams = {
    ...restQuery,
    sortBy: restQuery.sortBy ?? "paidAt",
  };

  // Lock to THIS user's paid orders. Applied via where() AFTER filter() so
  // `userId` can never be overridden by a query param.
  const baseFilter: Prisma.OrderWhereInput = {
    userId,
    paidAt:
      from || to
        ? {
            not: null,
            ...(from && { gte: new Date(from) }),
            ...(to && { lte: new Date(to) }),
          }
        : { not: null },
  };

  if (minTotal || maxTotal) {
    baseFilter.total = {
      ...(minTotal && { gte: Number(minTotal) }),
      ...(maxTotal && { lte: Number(maxTotal) }),
    };
  }

  const queryBuilder = new QueryBuilder<
    Order,
    Prisma.OrderWhereInput,
    Prisma.OrderInclude
  >(prisma.order, queryParams, {
    searchableFields: userPaymentSearchableFields,
    numericSearchableFields: userPaymentNumericSearchableFields,
    filterableFields: userPaymentFilterableFields,
    listRelationFields: userPaymentListRelationFields,
  });

  queryBuilder.search().filter().where(baseFilter).paginate().sort();

  // Top-level select so only the payment projection comes back (no other
  // customers' data, no internal Stripe identifiers).
  const builtQuery = queryBuilder.getQuery();
  const paymentSelect: Prisma.OrderSelect = {
    id: true,
    displayId: true,
    orderNumber: true,
    total: true,
    status: true,
    // Drives the "Partially refunded" badge and "− £x refunded" note
    refundedAmount: true,
    paidAt: true,
    createdAt: true,
    shippedAt: true,
    trackingNumber: true,
    carrier: true,
    trackingLink: true,
    deliveryType: true,
    _count: { select: { orderItems: true } },
  };
  builtQuery.select = paymentSelect as unknown as Record<
    string,
    boolean | Record<string, unknown>
  >;
  delete builtQuery.include;

  return queryBuilder.execute();
};

const getPaymentDetailByIdForUser = async (
  userId: string,
  orderId: string,
) => {
  // Scope to THIS user's order — a mismatched userId returns 404, so one
  // customer can never read another's payment by guessing an orderId.
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId },
    omit: { statusHistory: true }, // admin-only audit log
    include: {
      orderItems: {
        include: {
          variant: {
            select: {
              id: true,
              product: {
                select: { id: true, slug: true, title: true },
              },
            },
          },
        },
      },
    },
  });

  if (!order) {
    throw new AppError(httpStatus.NOT_FOUND, "Payment not found");
  }

  if (!order.paymentIntentId) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "This order has no payment record",
    );
  }

  // Live lookup against Stripe for card/receipt data. Degrade gracefully — if
  // Stripe is unreachable the DB record still comes back with stripe=null.
  // Note: risk_level/risk_score are intentionally NOT surfaced to the user
  // (admin-only fraud signals).
  let stripeInfo: Record<string, unknown> | null = null;
  let stripeError: string | null = null;
  try {
    const pi = await stripe.paymentIntents.retrieve(order.paymentIntentId, {
      expand: ["latest_charge", "latest_charge.payment_method_details"],
    });

    const charge =
      pi.latest_charge && typeof pi.latest_charge !== "string"
        ? pi.latest_charge
        : null;
    const card = charge?.payment_method_details?.card ?? null;

    stripeInfo = {
      amount: pi.amount / 100,
      currency: pi.currency,
      status: pi.status,
      createdAt: new Date(pi.created * 1000).toISOString(),
      receiptUrl: charge?.receipt_url ?? null,
      paymentMethod: card
        ? {
            type: "card",
            brand: card.brand,
            last4: card.last4,
            expMonth: card.exp_month,
            expYear: card.exp_year,
          }
        : null,
      refunded: charge?.refunded ?? false,
      amountRefunded: charge?.amount_refunded
        ? charge.amount_refunded / 100
        : 0,
    };
  } catch (err) {
    stripeError =
      err instanceof Error ? err.message : "Failed to fetch Stripe details";
  }

  // Strip internal Stripe identifiers before returning to the customer.
  const { paymentIntentId, stripeSessionId, ...safeOrder } = order;

  return { ...safeOrder, stripe: stripeInfo, stripeError };
};

const addOrderNoteByAdmin = async (
  orderId: string,
  author: { id: string; name: string },
  body: string,
) => {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true },
  });

  if (!order) {
    throw new AppError(httpStatus.NOT_FOUND, "Order not found");
  }

  return prisma.orderNote.create({
    data: {
      orderId,
      authorId: author.id,
      authorName: author.name,
      body,
    },
  });
};

export const OrderService = {
  getPaymentStatsForAdmin,
  getOrderStatsForAdmin,
  createOrderFromCart,
  handlePaymentSuccess,
  handlePaymentFailed,
  getUserOrdersFromDB,
  getUserPaymentHistory,
  getPaymentDetailByIdForUser,
  getOrderByIdFromDB,
  cancelOrderInDB,
  getAllOrdersForAdmin,
  getOrderByIdForAdmin,
  updateOrderStatusByAdmin,
  updateOrderDetailsByAdmin,
  refundOrderByAdmin,
  addOrderNoteByAdmin,
  getPaymentHistoryForAdmin,
  getPaymentDetailForAdmin,
  autoCompleteShippedOrders,
  deleteStalePendingOrders,
};
