// What an invoice billed, frozen at issue time (stored as Invoice.snapshot).
// Bump `version` if the shape changes so old invoices can still be rendered.
export type InvoiceSnapshot = {
  version: 1;
  currency: "GBP";
  company: {
    name: string;
    addressLines: string[];
    email: string;
    phone: string;
    website: string;
    registrationNo: string;
    vatNo: string;
  };
  billedTo: {
    name: string;
    email: string;
    street: string;
    city: string;
    postalCode: string;
    country: string;
  };
  shippedTo: {
    name: string;
    street: string;
    city: string;
    postalCode: string;
    country: string;
    phone: string | null;
  };
  order: {
    id: string;
    displayId: number;
    orderedAt: string;
    paidAt: string | null;
  };
  payment: { brand: string; last4: string } | null;
  items: {
    name: string;
    details: string; // "Midnight · 16 GB RAM · Good · SKU ABC"
    quantity: number;
    unitPrice: number;
    discount: number; // per unit
    amount: number; // line total after discount
  }[];
  totals: {
    subtotal: number; // before offer discounts
    discount: number; // offer discounts
    total: number; // amount charged
  };
};

// Live data shown alongside the frozen snapshot. These change after the
// invoice is issued (refunds, shipping) and are read from the order each time.
export type InvoiceLiveData = {
  // Customer-facing order number (e.g. TV261111N21). Read live so invoices
  // issued before order numbers existed show it too.
  orderNumber: string;
  status: string;
  refundedAmount: number;
  refunds: { amount: number; createdAt: Date; reason: string | null }[];
  deliveryType: string | null;
  carrier: string | null;
  trackingNumber: string | null;
  // Device serials an admin recorded (often after the invoice was issued).
  serials: { key: string; value: string }[];
};

export type InvoiceView = {
  number: string;
  issuedAt: Date;
  snapshot: InvoiceSnapshot;
  live: InvoiceLiveData;
};
