import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import validateRequest from "../../middlewares/validateRequest";
import { CategoryValidation } from "./category.validation";
import { CategoryController } from "./category.controller";

const router = express.Router();

router.get("/", CategoryController.getAllCategories);
router.get("/:categoryId", CategoryController.getCategoryById);

router.post(
  "/",
  auth(UserRole.ADMIN),
  validateRequest(CategoryValidation.categoryValidationSchema),
  CategoryController.addCategory
);

router.patch(
  "/reorder",
  auth(UserRole.ADMIN),
  validateRequest(CategoryValidation.reorderCategoriesValidationSchema),
  CategoryController.reorderCategories
);

router.put(
  "/:categoryId",
  auth(UserRole.ADMIN),
  validateRequest(CategoryValidation.categoryValidationSchema),
  CategoryController.updateCategoryById
);

router.delete(
  "/soft-delete/:categoryId",
  auth(UserRole.ADMIN),
  CategoryController.softDeleteCategoryById
);

router.delete(
  "/:categoryId",
  auth(UserRole.ADMIN),
  CategoryController.deleteCategoryById
);

export const CategoryRoutes = router;
