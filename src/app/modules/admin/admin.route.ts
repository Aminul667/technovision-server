import express from "express";
import { AdminController } from "./admin.controller";
import auth, { UserRole } from "../../middleware/auth";
import validateRequest from "../../middleware/validateRequest";
import { AdminValidation } from "./admin.validation";

const router = express.Router();

router.post(
  "/categories",
  auth(UserRole.ADMIN),
  validateRequest(AdminValidation.categoryValidationSchema),
  AdminController.addCategory
);

router.post("/products", auth(UserRole.ADMIN), AdminController.addProduct);

export const AdminRoutes = router;
