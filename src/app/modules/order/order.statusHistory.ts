import { OrderStatus, Prisma } from "../../../../generated/prisma/client";
import { prisma } from "../../../lib/prisma";

// Who made a status change. `id` is the user id for ADMIN/CUSTOMER and
// absent for SYSTEM (Stripe webhooks, scheduled jobs).
export type StatusActor =
  | { type: "ADMIN" | "CUSTOMER"; id: string; name: string }
  | { type: "SYSTEM"; name: string };

export type StatusHistoryEntry = {
  from: OrderStatus | null; // null = order created
  to: OrderStatus;
  at: string; // ISO timestamp
  by: StatusActor;
};

export const SYSTEM_ACTORS = {
  payment: { type: "SYSTEM", name: "Stripe payment" },
  paymentFailed: { type: "SYSTEM", name: "Stripe payment failed" },
  outOfStock: { type: "SYSTEM", name: "Out-of-stock auto-refund" },
  autoComplete: { type: "SYSTEM", name: "Auto-complete after delivery" },
} as const satisfies Record<string, StatusActor>;

export const statusEntry = (
  from: OrderStatus | null,
  to: OrderStatus,
  by: StatusActor,
): StatusHistoryEntry => ({ from, to, at: new Date().toISOString(), by });

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Appends one entry to Order.statusHistory. A single atomic SQL append (no
 * read-modify-write), so concurrent writers can't drop each other's entries.
 * Pass the transaction client when the status change happens inside one, so
 * the entry commits or rolls back with it.
 */
export const recordStatusChange = (
  db: Db,
  orderId: string,
  from: OrderStatus | null,
  to: OrderStatus,
  by: StatusActor,
) => {
  if (from === to) return Promise.resolve(0);
  const entry = JSON.stringify([statusEntry(from, to, by)]);
  return db.$executeRaw`
    UPDATE "orders"
    SET "statusHistory" = COALESCE("statusHistory", '[]'::jsonb) || ${entry}::jsonb
    WHERE "id" = ${orderId}`;
};
