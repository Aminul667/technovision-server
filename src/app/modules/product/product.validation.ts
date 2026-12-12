import z from "zod";

const productValidationSchema = z.object({
  body: z.object({
    title: z.string().min(1, { message: "A product title is required." }),
    description: z
      .string()
      .min(1, { message: "A product description is required." }),
    startingFromPrice: z
      .number({ message: "Price must be a number." })
      .min(0, { message: "Price cannot be negative." }),
    categoryId: z
      .string()
      .min(1, { message: "A product category is required." }),
    brandId: z.string().min(1, { message: "A product brand is required." }),
    thumbnail: z.string().url({ message: "Thumbnail must be a valid URL." }).optional(),
    averageRating: z
      .number({ message: "Average rating must be a number." })
      .min(0, { message: "Average rating cannot be negative." }),
    tags: z.array(z.string()).default([]),
  }),
});

export const ProductValidation = {
  productValidationSchema,
};
