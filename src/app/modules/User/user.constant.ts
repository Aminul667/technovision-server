export const userSearchableFields = ["name", "email", "phone"];

export const userFilterableFields = ["role", "status", "emailVerified"];

export const userListRelationFields: string[] = [];

// Order-history search surface when viewing a single customer's orders.
export const userOrderSearchableFields = [
  "orderNumber",
  "id",
  "shippingCity",
  "shippingPostalCode",
  "contactNumber",
];

export const userOrderNumericSearchableFields = ["displayId"];

export const userOrderFilterableFields = ["status"];

export const ALLOWED_USER_STATUSES = ["ACTIVE", "SUSPENDED", "BANNED"] as const;
export type UserAccountStatus = (typeof ALLOWED_USER_STATUSES)[number];
// Roles can't be changed through the API: admins join via invitation
// (AdminInvitation module) and the super admin via `pnpm seed:super-admin`.