import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import validateRequest from "../../middlewares/validateRequest";
import { PromoValidation } from "./promo.validation";
import { PromoController } from "./promo.controller";

const router = express.Router();

router.get("/", auth(UserRole.ADMIN), PromoController.getAllPromos);
router.get("/featured", PromoController.getFeaturedPromos);
// Must come before /:promoId, or "stats" is read as a promo id.
router.get("/stats", auth(UserRole.ADMIN), PromoController.getPromoStats);
router.get("/:promoId", PromoController.getSinglePromoById);

router.post(
  "/",
  auth(UserRole.ADMIN),
  validateRequest(PromoValidation.createPromoValidationSchema),
  PromoController.addPromo,
);

router.put(
  "/:promoId",
  auth(UserRole.ADMIN),
  validateRequest(PromoValidation.updatePromoValidationSchema),
  PromoController.updatePromoById,
);

router.patch(
  "/:promoId/feature",
  auth(UserRole.ADMIN),
  validateRequest(PromoValidation.featurePromoValidationSchema),
  PromoController.featurePromoById,
);

router.patch(
  "/:promoId/status",
  auth(UserRole.ADMIN),
  validateRequest(PromoValidation.statusValidationSchema),
  PromoController.changeStatusPromoById,
);

router.delete(
  "/:promoId",
  auth(UserRole.ADMIN),
  PromoController.deletePromoById,
);

export const PromoRoutes = router;
