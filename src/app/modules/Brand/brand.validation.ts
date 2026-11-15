import z from "zod";

const brandValidationSchema = z.object({
  body: z.object({
    name: z.string().min(1, { message: "A brand name is required." }),
    image: z.string().optional(),
  }),
});

const reorderBrandsValidationSchema = z.object({
  body: z.object({
    orderedIds: z
      .array(z.string().uuid({ message: "Each ID must be a valid UUID." }))
      .min(1, { message: "At least one brand ID is required." }),
  }),
});

export const BrandValidation = {
  brandValidationSchema,
  reorderBrandsValidationSchema,
};
