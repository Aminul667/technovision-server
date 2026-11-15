import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import validateRequest from "../../middlewares/validateRequest";
import { OfferValidation } from "./offer.validation";
import { OfferController } from "./offer.controller";

const router = express.Router();

router.get("/", OfferController.getAllOffers);

// Must come before /:offerId, or "stats" is read as an offer id.
router.get("/stats", auth(UserRole.ADMIN), OfferController.getOfferStats);

router.get("/:offerId", OfferController.getSingleOfferById);

router.post(
  "/",
  auth(UserRole.ADMIN),
  validateRequest(OfferValidation.createOfferValidationSchema),
  OfferController.addOffer,
);

router.post(
  "/:offerId/assign",
  auth(UserRole.ADMIN),
  validateRequest(OfferValidation.assignOfferValidationSchema),
  OfferController.assignOffer,
);

router.post(
  "/:offerId/unassign",
  auth(UserRole.ADMIN),
  validateRequest(OfferValidation.unassignOfferValidationSchema),
  OfferController.unassignOffer,
);

router.put(
  "/:offerId",
  auth(UserRole.ADMIN),
  validateRequest(OfferValidation.updateOfferValidationSchema),
  OfferController.updateOfferById,
);

router.patch(
  "/:offerId/status",
  auth(UserRole.ADMIN),
  validateRequest(OfferValidation.activeStatusValidationSchema),
  OfferController.changeActiveStatusOfferById,
);

router.delete(
  "/:offerId",
  auth(UserRole.ADMIN),
  OfferController.deleteOfferById,
);

export const OfferRoutes = router;