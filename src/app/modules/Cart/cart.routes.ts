import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import { CartController } from "./cart.controller";
import validateRequest from "../../middlewares/validateRequest";
import { CartValidation } from "./cart.validation";

const router = express.Router();

router.get("/", auth(UserRole.USER), CartController.getCart);

router.post(
  "/items",
  auth(UserRole.USER),
  validateRequest(CartValidation.addToCartSchema),
  CartController.addToCart,
);

router.patch(
  "/items/:cartItemId",
  auth(UserRole.USER),
  validateRequest(CartValidation.updateCartItemSchema),
  CartController.updateCartItem,
);

router.delete(
  "/items/:cartItemId",
  auth(UserRole.USER),
  CartController.removeCartItem,
);

router.delete("/", auth(UserRole.USER), CartController.clearCart);

export const CartRoutes = router;