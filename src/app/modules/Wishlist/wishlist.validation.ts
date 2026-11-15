import z from "zod";

const addToWishlistSchema = z.object({
  body: z.object({
    productId: z.string().min(1, { message: "Product ID is required." }),
  }),
});

export const WishlistValidation = {
  addToWishlistSchema,
};