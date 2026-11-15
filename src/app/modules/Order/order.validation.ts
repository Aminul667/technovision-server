import z from "zod";

// Outward + inward code, space optional (e.g. "SW1A 1AA", "m11ae")
const UK_POSTCODE_REGEX = /^[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}$/;

// Forms submit "" for fields the user left blank. Treat blank as "not
// provided" so optional fields don't fail their format checks.
const blankToUndefined = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? undefined : v;

const optionalText = (label: string) =>
  z.preprocess(
    blankToUndefined,
    z
      .string({ message: `${label} must be text.` })
      .trim()
      .max(255, { message: `${label} must be 255 characters or fewer.` })
      .optional(),
  );

const BILLING_FIELD_LABELS: Record<string, string> = {
  billingStreet: "Billing street address",
  billingCity: "Billing city",
  billingPostalCode: "Billing postal code",
};

const createOrderSchema = z.object({
  body: z
    .object({
      shippingStreet: z
        .string({ message: "Street address is required." })
        .trim()
        .min(1, { message: "Street address is required." })
        .max(255, { message: "Street address must be 255 characters or fewer." }),
      shippingCity: z
        .string({ message: "City is required." })
        .trim()
        .min(1, { message: "City is required." })
        .max(100, { message: "City must be 100 characters or fewer." }),
      // UK-based store — we only ship within the UK. Accepts the display
      // names frontends send ("United Kingdom") and normalizes to "UK" so
      // stored orders and the Stripe UK→GB mapping stay consistent.
      shippingCountry: z
        .string()
        .trim()
        .toUpperCase()
        .refine(
          (val) =>
            ["UK", "GB", "UNITED KINGDOM", "GREAT BRITAIN"].includes(val),
          { message: "We currently only ship within the UK." },
        )
        .transform(() => "UK")
        .default("UK"),
      shippingPostalCode: z
        .string({ message: "Postal code is required." })
        .trim()
        .toUpperCase()
        .min(1, { message: "Postal code is required." })
        .regex(UK_POSTCODE_REGEX, {
          message: "Please enter a valid UK postcode (e.g. SW1A 1AA).",
        }),
      // Required: used for courier delivery updates and passed to Stripe.
      // A blank field is treated as missing.
      contactNumber: z.preprocess(
        blankToUndefined,
        z
          .string({
            error: (iss) =>
              iss.input === undefined
                ? "Contact number is required."
                : "Contact number must be text.",
          })
          .trim()
          .regex(/^\+?[\d\s()-]{7,20}$/, {
            message:
              "Please enter a valid phone number, e.g. +447123456789 or 07123456789.",
          }),
      ),

      billingSameAsShipping: z
        .boolean({ message: "Please confirm whether billing matches shipping." })
        .default(true),
      // Billing may differ (e.g. a cardholder abroad) — not restricted to UK
      billingStreet: optionalText("Billing street address"),
      billingCity: optionalText("Billing city"),
      billingCountry: optionalText("Billing country"),
      billingPostalCode: optionalText("Billing postal code"),
    })
    .superRefine((val, ctx) => {
      if (val.billingSameAsShipping) return;
      for (const [field, label] of Object.entries(BILLING_FIELD_LABELS)) {
        if (!val[field as keyof typeof val]) {
          ctx.addIssue({
            code: "custom",
            path: [field],
            message: `${label} is required when billing differs from shipping.`,
          });
        }
      }
    }),
});

const updateOrderStatusSchema = z.object({
  body: z
    .object({
      status: z.enum(
        ["PENDING", "PAID", "SHIPPED", "COMPLETED", "CANCELLED", "REFUNDED"],
        {
          message:
            "Status must be one of: PENDING, PAID, SHIPPED, COMPLETED, CANCELLED, REFUNDED.",
        },
      ),
      trackingNumber: optionalText("Tracking number"),
      carrier: optionalText("Carrier"),
      trackingLink: z.preprocess(
        blankToUndefined,
        z
          .url({ message: "Tracking link must be a valid URL (https://...)." })
          .trim()
          .optional(),
      ),
      deliveryType: optionalText("Delivery type"),
    })
    .superRefine((val, ctx) => {
      if (val.status !== "SHIPPED") return;
      if (!val.trackingNumber) {
        ctx.addIssue({
          code: "custom",
          path: ["trackingNumber"],
          message: "Tracking number is required when marking an order as shipped.",
        });
      }
      if (!val.carrier) {
        ctx.addIssue({
          code: "custom",
          path: ["carrier"],
          message: "Carrier is required when marking an order as shipped.",
        });
      }
    }),
});

// PATCH semantics: omit a field to leave it unchanged; send null (or a blank
// note / empty list) to clear it.
const updateOrderDetailsSchema = z.object({
  body: z
    .object({
      customerNote: z.preprocess(
        (v) => (typeof v === "string" && v.trim() === "" ? null : v),
        z
          .string({ message: "Note must be text." })
          .trim()
          .max(2000, { message: "Note must be 2000 characters or fewer." })
          .nullable()
          .optional(),
      ),
      serials: z
        .array(
          z.object({
            key: z
              .string({ message: "Serial label is required." })
              .trim()
              .min(1, { message: "Serial label is required." })
              .max(100, { message: "Serial label must be 100 characters or fewer." }),
            value: z
              .string({ message: "Serial value is required." })
              .trim()
              .min(1, { message: "Serial value is required." })
              .max(255, { message: "Serial value must be 255 characters or fewer." }),
          }),
          { message: "Serials must be a list of label/value pairs." },
        )
        .max(30, { message: "You can add up to 30 serial entries." })
        .nullable()
        .optional(),
    })
    .superRefine((val, ctx) => {
      if (val.customerNote === undefined && val.serials === undefined) {
        ctx.addIssue({
          code: "custom",
          path: [],
          message: "Nothing to update. Send a note, serials, or both.",
        });
      }
      // Duplicate labels would be ambiguous ("which IMEI?").
      const seen = new Set<string>();
      val.serials?.forEach((item, i) => {
        const k = item.key.toLowerCase();
        if (seen.has(k)) {
          ctx.addIssue({
            code: "custom",
            path: ["serials", i, "key"],
            message: `"${item.key}" is listed more than once.`,
          });
        }
        seen.add(k);
      });
    }),
});

const refundOrderSchema = z.object({
  body: z.object({
    // Omitted = refund the full remaining balance
    amount: z
      .number({ message: "Refund amount must be a number." })
      .positive({ message: "Refund amount must be greater than zero." })
      .optional(),
    reason: z.preprocess(
      blankToUndefined,
      z
        .string({ message: "Refund reason must be text." })
        .trim()
        .max(1000, { message: "Refund reason must be 1000 characters or fewer." })
        .optional(),
    ),
    // Only the items listed here are returned to stock
    restock: z
      .array(
        z.object({
          orderItemId: z
            .string({ message: "Order item is required for restocking." })
            .min(1, { message: "Order item is required for restocking." }),
          quantity: z
            .number({ message: "Restock quantity must be a number." })
            .int({ message: "Restock quantity must be a whole number." })
            .min(1, { message: "Restock quantity must be at least 1." }),
        }),
        { message: "Restock items must be a list." },
      )
      .optional(),
  }),
});

const addOrderNoteSchema = z.object({
  body: z.object({
    body: z
      .string({ message: "Note is required." })
      .trim()
      .min(1, { message: "Note is required." })
      .max(2000, { message: "Note must be 2000 characters or fewer." }),
  }),
});

export const OrderValidation = {
  createOrderSchema,
  updateOrderStatusSchema,
  updateOrderDetailsSchema,
  refundOrderSchema,
  addOrderNoteSchema,
};