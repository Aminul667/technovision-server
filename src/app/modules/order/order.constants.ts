export const orderSearchableFields = [
  "orderNumber",
  "id",
  "user.name",
  "user.email",
  "shippingCity",
  "shippingPostalCode",
  "contactNumber",
];

export const orderNumericSearchableFields = ["displayId"];

export const orderFilterableFields = [
  "status",
  "userId",
  "shippingCity",
  "shippingCountry",
];

export const orderListRelationFields: string[] = [];

// Payment-history view — broader search surface than the order listing so
// admins can look up a charge by Stripe IDs or by what was purchased.
export const paymentSearchableFields = [
  "orderNumber",
  "id",
  "paymentIntentId",
  "stripeSessionId",
  "user.name",
  "user.email",
  "orderItems.productName",
  "orderItems.sku",
  "orderItems.variantId",
];

export const paymentNumericSearchableFields = ["displayId"];

export const paymentFilterableFields = [
  "status",
  "userId",
  "paymentIntentId",
  "stripeSessionId",
];

export const paymentListRelationFields: string[] = ["orderItems"];

// User-facing payment history — scoped to the caller. Deliberately omits
// `userId` and the Stripe identifiers as filter/search keys so a customer
// can neither query another account nor probe internal payment references.
export const userPaymentSearchableFields = [
  "orderNumber",
  "id",
  "orderItems.productName",
  "orderItems.sku",
];

export const userPaymentNumericSearchableFields = ["displayId"];

export const userPaymentFilterableFields = ["status"];

export const userPaymentListRelationFields: string[] = ["orderItems"];
// Prices are VAT-inclusive. Orders show "Includes VAT (20%) £x" under the
// subtotal, where x is simply 20% of the subtotal — a customer-facing note
// that VAT is already in the price. Nothing is deducted. Change the rate here.
export const VAT_RATE = 0.2;

/** VAT shown for an amount: amount × 20%, e.g. £5,000 → £1,000. */
export const vatIncludedIn = (amount: number) =>
  Math.round(Math.round(amount * 100) * VAT_RATE) / 100;
