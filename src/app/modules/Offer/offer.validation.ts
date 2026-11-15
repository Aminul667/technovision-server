import z from "zod";

const createOfferValidationSchema = z.object({
  body: z.object({
    name: z.string().min(1, { message: "Offer name is required." }),
    type: z.enum(["PERCENTAGE", "FIXED_AMOUNT"], {
      message: "Offer type must be PERCENTAGE or FIXED_AMOUNT.",
    }),
    value: z.number({ message: "Offer value must be a number." }).min(0, { message: "Offer value cannot be negative." }),
  }),
});

const updateOfferValidationSchema = z.object({
  body: z.object({
    name: z.string().min(1, { message: "Offer name is required." }),
    type: z.enum(["PERCENTAGE", "FIXED_AMOUNT"], {
      message: "Offer type must be PERCENTAGE or FIXED_AMOUNT.",
    }),
    value: z.number({ message: "Offer value must be a number." }).min(0, { message: "Offer value cannot be negative." }),
  }),
});

const assignOfferValidationSchema = z.object({
  body: z.object({
    variantIds: z
      .array(z.string().min(1, { message: "Variant ID cannot be empty." }))
      .min(1, { message: "At least one variant ID is required." }),
    startsAt: z.string().datetime({ message: "A valid start date is required." }),
    endsAt: z.string().datetime({ message: "A valid end date is required." }).optional(),
  }),
});

const unassignOfferValidationSchema = z.object({
  body: z.object({
    variantIds: z
      .array(z.string().min(1, { message: "Variant ID cannot be empty." }))
      .min(1, { message: "At least one variant ID is required." }),
  }),
});

const activeStatusValidationSchema = z.object({
  body: z.object({
    activeStatus: z.boolean({ message: "Active status is required." }),
  }),
});

export const OfferValidation = {
  createOfferValidationSchema,
  updateOfferValidationSchema,
  assignOfferValidationSchema,
  unassignOfferValidationSchema,
  activeStatusValidationSchema,
};
