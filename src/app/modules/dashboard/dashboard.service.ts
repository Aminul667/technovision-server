import httpStatus from "http-status";
import { OrderStatus, Prisma } from "../../../../generated/prisma/client";
import { prisma } from "../../../lib/prisma";
import ApiError from "../../error/ApiErrors";
import { averageKept, keptAmount, sumNetRevenue } from "../../../helpers/revenue";
import { nextDateKey, startOfUkDay, ukDateKey } from "../../../helpers/ukTime";

// Orders whose items count towards product sales (top products). Revenue
// figures use sumNetRevenue instead — charged minus refunded, see
// helpers/revenue.ts.
export const REVENUE_STATUSES: OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.SHIPPED,
  OrderStatus.COMPLETED,
];

// PENDING orders are unpaid checkouts (abandoned or awaiting payment) — they
// are excluded from every dashboard stat, matching the order-list endpoints.
const NOT_PENDING: Prisma.OrderWhereInput["status"] = {
  not: OrderStatus.PENDING,
};

const LOW_STOCK_THRESHOLD = 10;
const RECENT_ORDERS_LIMIT = 8;
const TOP_PRODUCTS_LIMIT = 5;
const LOW_STOCK_LIST_LIMIT = 5;
const RECENT_NOTIFICATIONS_LIMIT = 5;
const SALES_TREND_DAYS = 30;
// Cap on zero-filling the custom-range trend. Beyond this span we emit only
// days that actually have paid orders, so an ancient `from` can't balloon the
// payload with tens of thousands of empty daily buckets.
const MAX_TREND_FILL_DAYS = 731;

// Start of the UK calendar day (00:00 Europe/London) containing `d`.
const startOfDay = (d: Date) => startOfUkDay(d);

// Parse + validate the optional [from, to] window. `to` defaults to now.
// Throws 400 on malformed input or an inverted range.
const parseRange = (from: string, to?: string) => {
  const fromDate = new Date(from);
  if (isNaN(fromDate.getTime())) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid 'from' date-time");
  }
  const toDate = to ? new Date(to) : new Date();
  if (isNaN(toDate.getTime())) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid 'to' date-time");
  }
  if (fromDate > toDate) {
    throw new ApiError(httpStatus.BAD_REQUEST, "'from' must be before 'to'");
  }
  return { fromDate, toDate };
};

// Time-scopable statistics for an arbitrary [from, to] window. Mirrors the
// fixed-window conventions: revenue/AOV are recognised on `paidAt`, while
// order/customer/rating counts use `createdAt`.
const getRangeStats = async (from: string, to?: string) => {
  const { fromDate, toDate } = parseRange(from, to);

  const createdInRange = { gte: fromDate, lte: toDate };
  // Revenue is recognised at payment and counts what was kept (net of refunds).
  const paidInRange: Prisma.OrderWhereInput = {
    paidAt: { gte: fromDate, lte: toDate },
  };

  const [
    revenue,
    ordersCount,
    newCustomers,
    ordersByStatusRaw,
    ratingsCount,
    trendOrders,
    topProductGroups,
  ] = await Promise.all([
    sumNetRevenue(paidInRange),
    prisma.order.count({
      where: { status: NOT_PENDING, createdAt: createdInRange },
    }),
    prisma.user.count({ where: { role: "USER", createdAt: createdInRange } }),
    prisma.order.groupBy({
      by: ["status"],
      where: { status: NOT_PENDING, createdAt: createdInRange },
      _count: { _all: true },
    }),
    prisma.rating.count({ where: { createdAt: createdInRange } }),
    prisma.order.findMany({
      where: paidInRange,
      select: { paidAt: true, total: true, refundedAmount: true },
    }),
    prisma.orderItem.groupBy({
      by: ["variantId"],
      where: {
        order: { status: { in: REVENUE_STATUSES }, createdAt: createdInRange },
      },
      _sum: { quantity: true, finalPrice: true },
      orderBy: { _sum: { quantity: "desc" } },
      take: TOP_PRODUCTS_LIMIT,
    }),
  ]);

  // Orders by status — fill missing statuses with 0 (PENDING excluded)
  const byStatus: Record<Exclude<OrderStatus, "PENDING">, number> = {
    PAID: 0,
    SHIPPED: 0,
    COMPLETED: 0,
    CANCELLED: 0,
    REFUNDED: 0,
  };
  for (const row of ordersByStatusRaw) {
    if (row.status === OrderStatus.PENDING) continue;
    byStatus[row.status] = row._count._all;
  }

  // Sales trend — zero-fill each day across the window when it's short enough;
  // otherwise emit only days with paid orders (see MAX_TREND_FILL_DAYS).
  const dailyBuckets = new Map<string, { revenue: number; orders: number }>();
  const firstDay = startOfDay(fromDate);
  const lastDay = startOfDay(toDate);
  const spanDays =
    Math.round((lastDay.getTime() - firstDay.getTime()) / 86400000) + 1;
  if (spanDays <= MAX_TREND_FILL_DAYS) {
    const lastKey = ukDateKey(toDate);
    for (let key = ukDateKey(fromDate); key <= lastKey; key = nextDateKey(key)) {
      dailyBuckets.set(key, { revenue: 0, orders: 0 });
    }
  }
  for (const order of trendOrders) {
    if (!order.paidAt) continue;
    const key = ukDateKey(order.paidAt);
    let bucket = dailyBuckets.get(key);
    if (!bucket) {
      bucket = { revenue: 0, orders: 0 };
      dailyBuckets.set(key, bucket);
    }
    bucket.revenue += keptAmount(order);
    bucket.orders += 1;
  }
  const salesTrend = Array.from(dailyBuckets, ([date, value]) => ({
    date,
    revenue: Math.round(value.revenue * 100) / 100,
    orders: value.orders,
  })).sort((a, b) => a.date.localeCompare(b.date));

  // Top products — hydrate variant info for the grouped variantIds
  const topVariantIds = topProductGroups.map((g) => g.variantId);
  const topVariants = topVariantIds.length
    ? await prisma.productVariant.findMany({
        where: { id: { in: topVariantIds } },
        select: {
          id: true,
          sku: true,
          images: true,
          product: { select: { id: true, title: true, slug: true } },
        },
      })
    : [];
  const topVariantsById = new Map(topVariants.map((v) => [v.id, v]));
  const topProducts = topProductGroups
    .map((g) => {
      const v = topVariantsById.get(g.variantId);
      if (!v) return null;
      return {
        variantId: g.variantId,
        sku: v.sku,
        productId: v.product.id,
        productTitle: v.product.title,
        productSlug: v.product.slug,
        image: v.images[0] ?? null,
        unitsSold: g._sum.quantity ?? 0,
        revenue: Math.round((g._sum.finalPrice ?? 0) * 100) / 100,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return {
    from: fromDate.toISOString(),
    to: toDate.toISOString(),
    revenue: Math.round(revenue * 100) / 100,
    ordersCount,
    averageOrderValue: averageKept(trendOrders),
    newCustomers,
    ordersByStatus: byStatus,
    ratingsCount,
    salesTrend,
    topProducts,
  };
};

const getDashboardOverview = async (
  adminUserId: string,
  options?: { from?: string | undefined; to?: string | undefined },
) => {
  const now = new Date();
  // Day boundaries are UK calendar days (the server runs in UTC).
  const startOfToday = startOfUkDay(now);
  const startOfYesterday = startOfUkDay(now, -1);
  const startOfLast7Days = startOfUkDay(now, -7);
  const startOfLast30Days = startOfUkDay(now, -SALES_TREND_DAYS);

  // Revenue is recognised at payment (`paidAt`) and is net of refunds.
  const paidIn = (gte: Date, lt?: Date): Prisma.OrderWhereInput => ({
    paidAt: lt ? { gte, lt } : { gte },
  });

  const [
    revenueToday,
    revenueYesterday,
    revenueLast7Days,
    revenueLast30Days,
    revenueAllTime,
    refundedLast30Days,

    ordersTodayCount,
    ordersLast7DaysCount,
    ordersLast30DaysCount,
    ordersByStatusRaw,
    pendingFulfillmentCount,

    totalCustomers,
    newCustomersToday,
    newCustomersLast7Days,
    newCustomersLast30Days,

    totalProducts,
    totalActiveProducts,
    totalVariants,
    lowStockCount,
    outOfStockCount,

    totalRatings,
    ratingAggregate,
    ratingsLast7DaysCount,

    activeOffersCount,

    unreadNotificationsCount,
    recentNotifications,

    salesTrendOrders,
    recentOrders,
    topProductGroups,
    lowStockItemsRaw,
  ] = await Promise.all([
    sumNetRevenue(paidIn(startOfToday)),
    sumNetRevenue(paidIn(startOfYesterday, startOfToday)),
    sumNetRevenue(paidIn(startOfLast7Days)),
    sumNetRevenue(paidIn(startOfLast30Days)),
    sumNetRevenue(),
    // Sum actual refund rows (partial refunds included), not REFUNDED-order
    // totals — an order partially refunded counts only what was returned.
    prisma.orderRefund
      .aggregate({
        where: { createdAt: { gte: startOfLast30Days } },
        _sum: { amount: true },
      })
      .then((r) => r._sum.amount ?? 0),

    prisma.order.count({
      where: { status: NOT_PENDING, createdAt: { gte: startOfToday } },
    }),
    prisma.order.count({
      where: { status: NOT_PENDING, createdAt: { gte: startOfLast7Days } },
    }),
    prisma.order.count({
      where: { status: NOT_PENDING, createdAt: { gte: startOfLast30Days } },
    }),
    prisma.order.groupBy({
      by: ["status"],
      where: { status: NOT_PENDING },
      _count: { _all: true },
    }),
    prisma.order.count({ where: { status: OrderStatus.PAID } }),

    prisma.user.count({ where: { role: "USER" } }),
    prisma.user.count({
      where: { role: "USER", createdAt: { gte: startOfToday } },
    }),
    prisma.user.count({
      where: { role: "USER", createdAt: { gte: startOfLast7Days } },
    }),
    prisma.user.count({
      where: { role: "USER", createdAt: { gte: startOfLast30Days } },
    }),

    prisma.product.count({ where: { isDeleted: false } }),
    prisma.product.count({ where: { isDeleted: false, status: "ACTIVE" } }),
    prisma.productVariant.count({ where: { isDeleted: false } }),
    prisma.productVariant.count({
      where: {
        isDeleted: false,
        isActive: true,
        stock: { gt: 0, lt: LOW_STOCK_THRESHOLD },
      },
    }),
    prisma.productVariant.count({
      where: { isDeleted: false, isActive: true, stock: 0 },
    }),

    prisma.rating.count(),
    prisma.rating.aggregate({ _avg: { rating: true } }),
    prisma.rating.count({ where: { createdAt: { gte: startOfLast7Days } } }),

    prisma.offer.count({ where: { isActive: true } }),

    prisma.notification.count({
      where: { userId: adminUserId, isRead: false },
    }),
    prisma.notification.findMany({
      where: { userId: adminUserId },
      orderBy: { createdAt: "desc" },
      take: RECENT_NOTIFICATIONS_LIMIT,
    }),

    // Sales trend: fetch paidAt + total for last 30d, bucket by day in JS.
    // Small data volumes — fine without a raw SQL date_trunc.
    prisma.order.findMany({
      where: { paidAt: { gte: startOfLast30Days } },
      select: { paidAt: true, total: true, refundedAmount: true },
    }),

    prisma.order.findMany({
      where: { status: NOT_PENDING },
      orderBy: { createdAt: "desc" },
      take: RECENT_ORDERS_LIMIT,
      select: {
        id: true,
        displayId: true,
        orderNumber: true,
        status: true,
        total: true,
        createdAt: true,
        user: { select: { id: true, name: true, email: true, image: true } },
        _count: { select: { orderItems: true } },
      },
    }),

    // Top products: group order items by variant in last 30 days.
    // We filter on the parent order's status + creation window.
    prisma.orderItem.groupBy({
      by: ["variantId"],
      where: {
        order: {
          status: { in: REVENUE_STATUSES },
          createdAt: { gte: startOfLast30Days },
        },
      },
      _sum: { quantity: true, finalPrice: true },
      orderBy: { _sum: { quantity: "desc" } },
      take: TOP_PRODUCTS_LIMIT,
    }),

    prisma.productVariant.findMany({
      where: {
        isDeleted: false,
        isActive: true,
        stock: { lt: LOW_STOCK_THRESHOLD },
      },
      orderBy: { stock: "asc" },
      take: LOW_STOCK_LIST_LIMIT,
      select: {
        id: true,
        sku: true,
        stock: true,
        images: true,
        product: { select: { id: true, title: true, slug: true } },
      },
    }),
  ]);

  // ─── Post-processing ──────────────────────────────────────────────────

  // Order counts by status — fill missing statuses with 0 (PENDING excluded)
  const byStatus: Record<Exclude<OrderStatus, "PENDING">, number> = {
    PAID: 0,
    SHIPPED: 0,
    COMPLETED: 0,
    CANCELLED: 0,
    REFUNDED: 0,
  };
  for (const row of ordersByStatusRaw) {
    if (row.status === OrderStatus.PENDING) continue;
    byStatus[row.status] = row._count._all;
  }

  // Today vs yesterday revenue change
  const todayChangePct =
    revenueYesterday > 0
      ? ((revenueToday - revenueYesterday) / revenueYesterday) * 100
      : revenueToday > 0
        ? 100
        : 0;

  // Sales trend: zero-fill each day in the last 30 days
  const dailyBuckets = new Map<string, { revenue: number; orders: number }>();
  for (let i = SALES_TREND_DAYS - 1; i >= 0; i--) {
    dailyBuckets.set(ukDateKey(startOfUkDay(now, -i)), { revenue: 0, orders: 0 });
  }
  for (const order of salesTrendOrders) {
    if (!order.paidAt) continue;
    const bucket = dailyBuckets.get(ukDateKey(order.paidAt));
    if (bucket) {
      bucket.revenue += keptAmount(order);
      bucket.orders += 1;
    }
  }
  const salesTrend = Array.from(dailyBuckets, ([date, value]) => ({
    date,
    revenue: Math.round(value.revenue * 100) / 100,
    orders: value.orders,
  }));

  // Top products — hydrate variant info for the grouped variantIds
  const topVariantIds = topProductGroups.map((g) => g.variantId);
  const topVariants = topVariantIds.length
    ? await prisma.productVariant.findMany({
        where: { id: { in: topVariantIds } },
        select: {
          id: true,
          sku: true,
          images: true,
          product: { select: { id: true, title: true, slug: true } },
        },
      })
    : [];
  const topVariantsById = new Map(topVariants.map((v) => [v.id, v]));
  const topProducts = topProductGroups
    .map((g) => {
      const v = topVariantsById.get(g.variantId);
      if (!v) return null;
      return {
        variantId: g.variantId,
        sku: v.sku,
        productId: v.product.id,
        productTitle: v.product.title,
        productSlug: v.product.slug,
        image: v.images[0] ?? null,
        unitsSold: g._sum.quantity ?? 0,
        revenue: Math.round((g._sum.finalPrice ?? 0) * 100) / 100,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const lowStockItems = lowStockItemsRaw.map((v) => ({
    variantId: v.id,
    sku: v.sku,
    stock: v.stock,
    productId: v.product.id,
    productTitle: v.product.title,
    productSlug: v.product.slug,
    image: v.images[0] ?? null,
  }));

  // Optional custom-range block — only present when `from` is supplied.
  // Snapshot metrics (inventory, offers, notifications) stay "as of now".
  const range = options?.from
    ? await getRangeStats(options.from, options.to)
    : null;

  return {
    range,
    revenue: {
      today: Math.round(revenueToday * 100) / 100,
      yesterday: Math.round(revenueYesterday * 100) / 100,
      last7Days: Math.round(revenueLast7Days * 100) / 100,
      last30Days: Math.round(revenueLast30Days * 100) / 100,
      allTime: Math.round(revenueAllTime * 100) / 100,
      refundedLast30Days: Math.round(refundedLast30Days * 100) / 100,
      todayChangePct: Math.round(todayChangePct * 10) / 10,
    },
    orders: {
      todayCount: ordersTodayCount,
      last7DaysCount: ordersLast7DaysCount,
      last30DaysCount: ordersLast30DaysCount,
      byStatus,
      pendingFulfillmentCount,
      averageOrderValue30d: averageKept(salesTrendOrders),
    },
    customers: {
      total: totalCustomers,
      newToday: newCustomersToday,
      newLast7Days: newCustomersLast7Days,
      newLast30Days: newCustomersLast30Days,
    },
    inventory: {
      totalProducts,
      totalActiveProducts,
      totalVariants,
      lowStockCount,
      outOfStockCount,
      lowStockThreshold: LOW_STOCK_THRESHOLD,
    },
    reviews: {
      total: totalRatings,
      averageRating:
        Math.round((ratingAggregate._avg.rating ?? 0) * 100) / 100,
      last7DaysCount: ratingsLast7DaysCount,
    },
    offers: {
      activeCount: activeOffersCount,
    },
    notifications: {
      unreadCount: unreadNotificationsCount,
      recent: recentNotifications,
    },
    salesTrend,
    recentOrders: recentOrders.map((o) => ({
      id: o.id,
      displayId: o.displayId,
      orderNumber: o.orderNumber,
      status: o.status,
      total: o.total,
      createdAt: o.createdAt,
      itemCount: o._count.orderItems,
      user: o.user,
    })),
    topProducts,
    lowStockItems,
  };
};

// Orders that are still "active" — paid but not yet in a terminal state
// (COMPLETED / CANCELLED / REFUNDED). PENDING is excluded: unpaid checkouts
// aren't real orders yet.
const IN_PROGRESS_STATUSES: OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.SHIPPED,
];

const USER_RECENT_ORDERS_LIMIT = 5;

const getUserDashboard = async (userId: string) => {
  const [
    totalOrders,
    ordersInProgress,
    totalSpent,
    wishlistCount,
    cartItemCount,
    unreadNotificationsCount,
    recentNotifications,
    recentOrders,
  ] = await Promise.all([
    prisma.order.count({ where: { userId, status: NOT_PENDING } }),

    prisma.order.count({
      where: { userId, status: { in: IN_PROGRESS_STATUSES } },
    }),

    // Total spent = what the customer paid minus what was refunded to them.
    sumNetRevenue({ userId }),

    prisma.wishlistItem.count({ where: { userId } }),

    prisma.cartItem.count({ where: { cart: { userId } } }),

    prisma.notification.count({ where: { userId, isRead: false } }),

    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: RECENT_NOTIFICATIONS_LIMIT,
    }),

    prisma.order.findMany({
      where: { userId, status: NOT_PENDING },
      orderBy: { createdAt: "desc" },
      take: USER_RECENT_ORDERS_LIMIT,
      select: {
        id: true,
        displayId: true,
        orderNumber: true,
        status: true,
        total: true,
        createdAt: true,
        paidAt: true,
        shippedAt: true,
        trackingNumber: true,
        carrier: true,
        trackingLink: true,
        deliveryType: true,
        _count: { select: { orderItems: true } },
      },
    }),
  ]);

  return {
    stats: {
      totalOrders,
      ordersInProgress,
      totalSpent: Math.round(totalSpent * 100) / 100,
      wishlistCount,
      cartItemCount,
      unreadNotifications: unreadNotificationsCount,
    },
    notifications: {
      unreadCount: unreadNotificationsCount,
      recent: recentNotifications,
    },
    recentOrders: recentOrders.map((o) => ({
      id: o.id,
      displayId: o.displayId,
      orderNumber: o.orderNumber,
      status: o.status,
      total: o.total,
      itemCount: o._count.orderItems,
      createdAt: o.createdAt,
      paidAt: o.paidAt,
      shippedAt: o.shippedAt,
      trackingNumber: o.trackingNumber,
      carrier: o.carrier,
      trackingLink: o.trackingLink,
      deliveryType: o.deliveryType,
    })),
  };
};

export const DashboardService = {
  getDashboardOverview,
  getUserDashboard,
};