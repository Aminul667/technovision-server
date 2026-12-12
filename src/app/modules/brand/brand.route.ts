import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import validateRequest from "../../middlewares/validateRequest";
import { BrandValidation } from "./brand.validation";
import { BrandController } from "./brand.controller";
import { createRateLimiter } from "../../middlewares/rateLimiter";

const router = express.Router();

// One shared bucket for all brand writes — loose enough for bulk admin
// edits and drag-reordering. Public GETs stay on the global limit only.
const brandWriteLimiter = createRateLimiter(
  15 * 60 * 1000,
  60,
  "Too many brand changes, please try again later."
);

router.get("/", BrandController.getAllBrands);
router.get("/:brandId", BrandController.getBrandById);

router.post(
  "/",
  auth(UserRole.ADMIN),
  brandWriteLimiter,
  validateRequest(BrandValidation.brandValidationSchema),
  BrandController.addBrand
);

router.patch(
  "/reorder",
  auth(UserRole.ADMIN),
  brandWriteLimiter,
  validateRequest(BrandValidation.reorderBrandsValidationSchema),
  BrandController.reorderBrands
);

router.put(
  "/:brandId",
  auth(UserRole.ADMIN),
  brandWriteLimiter,
  validateRequest(BrandValidation.brandValidationSchema),
  BrandController.updateBrandById
);

router.delete(
  "/soft-delete/:brandId",
  auth(UserRole.ADMIN),
  brandWriteLimiter,
  BrandController.softDeleteBrandById
);

router.delete(
  "/:brandId",
  auth(UserRole.ADMIN),
  brandWriteLimiter,
  BrandController.deleteBrandById
);

export const BrandRoutes = router;
