import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import { ProductController } from "./product.controller";
import validateRequest from "../../middlewares/validateRequest";
import { ProductValidation } from "./product.validation";

const router = express.Router();

router.get("/", ProductController.getAllProducts);
router.get(
  "/admin",
  auth(UserRole.ADMIN),
  ProductController.getAllProductsForAdmin,
);
// Must come before /admin/:productId, or "stats" is read as a product id.
router.get(
  "/admin/stats",
  auth(UserRole.ADMIN),
  ProductController.getProductStatsForAdmin,
);
router.get(
  "/admin/:productId",
  auth(UserRole.ADMIN),
  ProductController.getProductByIdForAdmin,
);
router.get("/:productId", ProductController.getProductById);

router.post(
  "/",
  auth(UserRole.ADMIN),
  validateRequest(ProductValidation.productValidationSchema),
  ProductController.addProduct,
);

router.put(
  "/:productId",
  auth(UserRole.ADMIN),
  validateRequest(ProductValidation.productValidationSchema),
  ProductController.updateProductById,
);

router.patch(
  "/:productId/toggle-status",
  auth(UserRole.ADMIN),
  ProductController.toggleProductStatus,
);

router.patch(
  "/:productId/toggle-new-arrival",
  auth(UserRole.ADMIN),
  ProductController.toggleNewArrival,
);

router.patch(
  "/:productId/toggle-best-selling",
  auth(UserRole.ADMIN),
  ProductController.toggleBestSelling,
);

router.delete(
  "/:productId/soft-delete",
  auth(UserRole.ADMIN),
  ProductController.softDeleteProductById,
);

router.delete(
  "/:productId",
  auth(UserRole.ADMIN),
  ProductController.deleteProductById,
);

export const ProductRoutes = router;
