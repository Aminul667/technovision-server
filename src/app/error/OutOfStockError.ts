// Control-flow signal, not an HTTP error: thrown inside the payment-success
// webhook transaction when a variant sells out between checkout and payment.
// It must be caught locally in handlePaymentSuccess (→ refund + REFUNDED),
// never left to the global error handler — escaping to the webhook layer
// would 500 and make Stripe retry an unfixable condition forever.
class OutOfStockError extends Error {
  constructor(public readonly sku: string) {
    super(`Out of stock: ${sku}`);
    Error.captureStackTrace(this, this.constructor);
  }
}

export default OutOfStockError;