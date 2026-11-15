import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import validateRequest from "../../middlewares/validateRequest";
import { WishlistController } from "./wishlist.controller";
import { WishlistValidation } from "./wishlist.validation";

const router = express.Router();

router.get("/", auth(UserRole.USER), WishlistController.getWishlist);

router.get(
  "/ids",
  auth(UserRole.USER),
  WishlistController.getWishlistProductIds,
);

router.post(
  "/",
  auth(UserRole.USER),
  validateRequest(WishlistValidation.addToWishlistSchema),
  WishlistController.addToWishlist,
);

router.delete(
  "/:productId",
  auth(UserRole.USER),
  WishlistController.removeFromWishlist,
);

router.delete("/", auth(UserRole.USER), WishlistController.clearWishlist);

export const WishlistRoutes = router;