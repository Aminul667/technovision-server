// Who a cart belongs to. Both fields are unique on Cart, so an owner can be
// used directly as a Prisma where-clause.
export type TCartOwner = { userId: string } | { guestId: string };
