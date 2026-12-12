import { Prisma } from "../../../generated/prisma/client";
import { prisma } from "../lib/prisma";

// One definition of revenue for every screen (dashboards, orders, payments,
// customer profiles):
//
//   revenue = amount charged − amount refunded, over every PAID order
//
// "Paid" means paidAt is set, whatever the status now is — so partial
// refunds are subtracted, fully refunded orders count £0, and an order that
// was cancelled after payment still counts whatever money hasn't been
// returned yet.

const round2 = (n: number) => Math.round(n * 100) / 100;

const PAID_ORDER: Prisma.OrderWhereInput = { paidAt: { not: null } };

/** Money kept from one order: charged − refunded (never below zero). */
export const keptAmount = (order: { total: number; refundedAmount: number }) =>
  Math.max(0, order.total - order.refundedAmount);

/** Net revenue over the paid orders matching `where` (e.g. a paidAt window). */
export const sumNetRevenue = async (where: Prisma.OrderWhereInput = {}) => {
  const result = await prisma.order.aggregate({
    where: { AND: [PAID_ORDER, where] },
    _sum: { total: true, refundedAmount: true },
  });
  return round2(
    Math.max(0, (result._sum.total ?? 0) - (result._sum.refundedAmount ?? 0)),
  );
};

/**
 * Average money kept per order. Fully refunded orders are left out of the
 * count so they don't drag the average down to a meaningless figure.
 */
export const averageKept = (
  orders: { total: number; refundedAmount: number }[],
) => {
  const kept = orders.map(keptAmount).filter((v) => v > 0);
  return kept.length
    ? round2(kept.reduce((sum, v) => sum + v, 0) / kept.length)
    : 0;
};
