import express from "express";
import { optionalAuth, UserRole } from "../../middlewares/auth";
import { CartController } from "./cart.controller";
import validateRequest from "../../middlewares/validateRequest";
import { CartValidation } from "./cart.validation";

const router = express.Router();

// Guests can use the cart (identified by the x-guest-cart-id header); a
// logged-in session must still be a USER, exactly as before. Checkout
// (order routes) still requires login.
router.get("/", optionalAuth(UserRole.USER), CartController.getCart);

router.post(
  "/items",
  optionalAuth(UserRole.USER),
  validateRequest(CartValidation.addToCartSchema),
  CartController.addToCart,
);

router.patch(
  "/items/:cartItemId",
  optionalAuth(UserRole.USER),
  validateRequest(CartValidation.updateCartItemSchema),
  CartController.updateCartItem,
);

router.delete(
  "/items/:cartItemId",
  optionalAuth(UserRole.USER),
  CartController.removeCartItem,
);

router.delete("/", optionalAuth(UserRole.USER), CartController.clearCart);

export const CartRoutes = router;
