import z from "zod";

const promoBodySchema = z
  .object({
    title: z.string().min(1, { message: "Promo title is required." }),
    type: z.enum(["PERCENT", "FIXED"], {
      message: "Promo type must be PERCENT or FIXED.",
    }),
    value: z.number({ message: "Promo value must be a number." }).min(0, { message: "Promo value cannot be negative." }),
    icon: z.string().min(1, { message: "Promo icon is required." }),
    actionUrl: z.string().min(1, { message: "Action URL cannot be empty." }).optional(),
    startsAt: z
      .string()
      .datetime({ message: "A valid start date is required." })
      .optional(),
    endsAt: z
      .string()
      .datetime({ message: "A valid end date is required." })
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === "PERCENT" && data.value > 100) {
      ctx.addIssue({
        code: "custom",
        path: ["value"],
        message: "Percent value cannot exceed 100.",
      });
    }
  });

const createPromoValidationSchema = z.object({
  body: promoBodySchema,
});

const updatePromoValidationSchema = z.object({
  body: promoBodySchema,
});

const featurePromoValidationSchema = z.object({
  body: z.object({
    isFeatured: z.boolean({ message: "Featured status is required." }),
  }),
});

const statusValidationSchema = z.object({
  body: z.object({
    status: z.enum(["ACTIVE", "INACTIVE"], {
      message: "Status must be ACTIVE or INACTIVE.",
    }),
  }),
});

export const PromoValidation = {
  createPromoValidationSchema,
  updatePromoValidationSchema,
  featurePromoValidationSchema,
  statusValidationSchema,
};
