import httpStatus from "http-status";
import { Prisma } from "../../../../generated/prisma/client";
import { brand } from "../../../config/brand";
import { prisma } from "../../../lib/prisma";
import { stripe } from "../../../lib/stripe";
import ApiError from "../../error/ApiErrors";
import { InvoiceSnapshot, InvoiceView } from "./invoice.interface";
import { renderInvoicePdf } from "./invoice.pdf";

const round2 = (n: number) => Math.round(n * 100) / 100;

// "INV-2026-000018" — year of issue + the table's sequence number.
const formatInvoiceNumber = (sequence: number, issuedAt: Date) =>
  `INV-${issuedAt.getFullYear()}-${String(sequence).padStart(6, "0")}`;

type OrderAttributes = Partial<
  Record<"colorName" | "ram" | "storage" | "processor" | "screenSize" | "condition", string | null>
>;

// "Midnight · 16 GB RAM · 1 TB · Good · SKU ABC-123"
const describeItem = (sku: string, attributes: unknown) => {
  const a = (attributes ?? {}) as OrderAttributes;
  const condition = a.condition
    ? a.condition.replace(/([a-z])([A-Z])/g, "$1 $2") // LikeNew -> Like New
    : null;
  return [
    a.colorName,
    a.ram ? `${a.ram} RAM` : null,
    a.storage,
    condition,
    `SKU ${sku}`,
  ]
    .filter(Boolean)
    .join(" · ");
};

// Card brand/last4 from Stripe. Optional — an invoice must never fail to be
// issued because Stripe is briefly unreachable.
const fetchCard = async (paymentIntentId: string | null) => {
  if (!paymentIntentId) return null;
  try {
    const pi = await stripe.paymentIntents.retrieve(paymentIntentId, {
      expand: ["latest_charge"],
    });
    const charge = typeof pi.latest_charge === "string" ? null : pi.latest_charge;
    const card = charge?.payment_method_details?.card;
    return card?.last4 ? { brand: card.brand ?? "card", last4: card.last4 } : null;
  } catch (err) {
    console.error("Invoice: could not fetch card details from Stripe", err);
    return null;
  }
};

const buildSnapshot = async (orderId: string): Promise<InvoiceSnapshot> => {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      orderItems: true,
      user: { select: { name: true, email: true } },
    },
  });
  if (!order) throw new ApiError(httpStatus.NOT_FOUND, "Order not found");

  const subtotal = order.orderItems.reduce((n, i) => n + i.unitPrice * i.quantity, 0);
  const discount = order.orderItems.reduce((n, i) => n + i.discount * i.quantity, 0);

  return {
    version: 1,
    currency: "GBP",
    company: {
      name: brand.name,
      addressLines: [...brand.addressLines],
      email: brand.email.label,
      phone: brand.phone.label,
      website: brand.website.label,
      registrationNo: brand.registrationNo,
      vatNo: brand.vatNo,
    },
    billedTo: {
      name: order.user.name,
      email: order.user.email,
      street: order.billingStreet,
      city: order.billingCity,
      postalCode: order.billingPostalCode,
      country: order.billingCountry,
    },
    shippedTo: {
      name: order.user.name,
      street: order.shippingStreet,
      city: order.shippingCity,
      postalCode: order.shippingPostalCode,
      country: order.shippingCountry,
      phone: order.contactNumber,
    },
    order: {
      id: order.id,
      displayId: order.displayId,
      orderedAt: order.createdAt.toISOString(),
      paidAt: order.paidAt?.toISOString() ?? null,
    },
    payment: await fetchCard(order.paymentIntentId),
    items: order.orderItems.map((i) => ({
      name: i.productName,
      details: describeItem(i.sku, i.attributes),
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      discount: i.discount,
      amount: i.finalPrice,
    })),
    totals: {
      subtotal: round2(subtotal),
      discount: round2(discount),
      total: order.total,
    },
  };
};

/**
 * Issues the invoice for a paid order, once. Safe to call repeatedly and
 * concurrently (webhook redelivery, first view racing the webhook): the
 * unique orderId means only one invoice is ever created; losers re-read it.
 */
const ensureInvoiceForOrder = async (orderId: string) => {
  const existing = await prisma.invoice.findUnique({ where: { orderId } });
  if (existing) return existing;

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { paidAt: true },
  });
  if (!order) throw new ApiError(httpStatus.NOT_FOUND, "Order not found");
  if (!order.paidAt) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "An invoice is available once the order has been paid.",
    );
  }

  const snapshot = await buildSnapshot(orderId);

  try {
    return await prisma.$transaction(async (tx) => {
      const issuedAt = new Date();
      // Placeholder number, replaced once the sequence is known.
      const created = await tx.invoice.create({
        data: {
          orderId,
          issuedAt,
          number: `PENDING-${orderId}`,
          snapshot: snapshot as unknown as Prisma.InputJsonValue,
        },
      });
      return tx.invoice.update({
        where: { id: created.id },
        data: { number: formatInvoiceNumber(created.sequence, issuedAt) },
      });
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const winner = await prisma.invoice.findUnique({ where: { orderId } });
      if (winner) return winner;
    }
    throw err;
  }
};

// Order.serials is free-form JSON; keep only well-formed label/value pairs.
const parseSerials = (raw: unknown): { key: string; value: string }[] =>
  Array.isArray(raw)
    ? raw.filter(
        (s): s is { key: string; value: string } =>
          typeof s?.key === "string" && typeof s?.value === "string",
      )
    : [];

/**
 * Loads the invoice for display. Pass `userId` to scope it to that customer
 * (another user's order returns 404); omit it for admins.
 */
const getInvoiceView = async (
  orderId: string,
  scope: { userId?: string } = {},
): Promise<InvoiceView> => {
  const order = await prisma.order.findFirst({
    where: { id: orderId, ...(scope.userId ? { userId: scope.userId } : {}) },
    select: {
      orderNumber: true,
      status: true,
      refundedAmount: true,
      deliveryType: true,
      carrier: true,
      trackingNumber: true,
      serials: true,
      refunds: {
        select: { amount: true, createdAt: true, reason: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!order) throw new ApiError(httpStatus.NOT_FOUND, "Invoice not found");

  const invoice = await ensureInvoiceForOrder(orderId);

  return {
    number: invoice.number,
    issuedAt: invoice.issuedAt,
    snapshot: invoice.snapshot as unknown as InvoiceSnapshot,
    live: {
      orderNumber: order.orderNumber,
      status: order.status,
      refundedAmount: order.refundedAmount,
      refunds: order.refunds,
      deliveryType: order.deliveryType,
      carrier: order.carrier,
      trackingNumber: order.trackingNumber,
      serials: parseSerials(order.serials),
    },
  };
};

/** Renders the invoice PDF. Returns the file name alongside the bytes. */
const getInvoicePdf = async (orderId: string, scope: { userId?: string } = {}) => {
  const view = await getInvoiceView(orderId, scope);
  const pdf = await renderInvoicePdf(view);
  return { pdf, fileName: `${view.number}.pdf`, number: view.number };
};

export const InvoiceService = {
  ensureInvoiceForOrder,
  getInvoiceView,
  getInvoicePdf,
};
