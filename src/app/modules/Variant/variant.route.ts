import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import validateRequest from "../../middlewares/validateRequest";
import { VariantValidation } from "./variant.validation";
import { VariantController } from "./variant.controller";

const router = express.Router();

router.get("/", VariantController.getAllVariants);
router.get(
  "/admin",
  auth(UserRole.ADMIN),
  VariantController.getAllVariantsForAdmin,
);
router.get(
  "/admin/:productId/product",
  auth(UserRole.ADMIN),
  VariantController.getVariantByProductIdForAdmin,
);
router.get("/:productId/product", VariantController.getVariantByProductId);
router.get("/:variantId", VariantController.getSingleVariantById);

router.post(
  "/",
  auth(UserRole.ADMIN),
  validateRequest(VariantValidation.createVariantValidationSchema),
  VariantController.addVariant,
);

router.patch(
  "/:variantId/status",
  auth(UserRole.ADMIN),
  validateRequest(VariantValidation.activeStatusValidationSchema),
  VariantController.changeActiveStatusVariantById,
);

router.put(
  "/:variantId",
  auth(UserRole.ADMIN),
  validateRequest(VariantValidation.updateVariantValidationSchema),
  VariantController.updateVariantById,
);

router.delete(
  "/:variantId/soft",
  auth(UserRole.ADMIN),
  VariantController.softDeleteVariantById,
);

router.delete(
  "/:variantId",
  auth(UserRole.ADMIN),
  VariantController.deleteVariantById,
);

export const VariantRoutes = router;
