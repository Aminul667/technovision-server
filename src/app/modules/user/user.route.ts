import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import validateRequest from "../../middlewares/validateRequest";
import { UserController } from "./user.controller";
import { UserValidation } from "./user.validation";

const router = express.Router();

router.get(
  "/admin",
  auth(UserRole.ADMIN),
  UserController.getAllCustomersForAdmin,
);

// Must come before /admin/:userId, or "stats" is read as a user id.
router.get(
  "/admin/stats",
  auth(UserRole.ADMIN),
  UserController.getCustomerStatsForAdmin,
);

router.get(
  "/admin/:userId",
  auth(UserRole.ADMIN),
  UserController.getCustomerByIdForAdmin,
);

router.get(
  "/admin/:userId/orders",
  auth(UserRole.ADMIN),
  UserController.getCustomerOrderHistoryForAdmin,
);

router.patch(
  "/admin/:userId/status",
  auth(UserRole.ADMIN),
  validateRequest(UserValidation.updateUserStatusSchema),
  UserController.updateCustomerStatusByAdmin,
);

export const UserRoutes = router;