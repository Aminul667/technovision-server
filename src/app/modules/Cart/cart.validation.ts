import z from "zod";

const addToCartSchema = z.object({
  body: z.object({
    variantId: z.string().min(1, { message: "Variant ID is required." }),
    quantity: z
      .number({ message: "Quantity must be a number." })
      .int({ message: "Quantity must be a whole number." })
      .min(1, { message: "Quantity must be at least 1." })
      .default(1),
  }),
});

const updateCartItemSchema = z.object({
  body: z.object({
    quantity: z
      .number({ message: "Quantity must be a number." })
      .int({ message: "Quantity must be a whole number." })
      .min(1, { message: "Quantity must be at least 1." }),
  }),
});

export const CartValidation = {
  addToCartSchema,
  updateCartItemSchema,
};