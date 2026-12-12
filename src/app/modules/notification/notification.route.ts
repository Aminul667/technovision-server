import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import { NotificationController } from "./notification.controller";

const router = express.Router();

router.get(
  "/",
  auth(UserRole.USER, UserRole.ADMIN),
  NotificationController.getNotifications,
);

router.patch(
  "/:notificationId/read",
  auth(UserRole.USER, UserRole.ADMIN),
  NotificationController.markAsRead,
);

router.patch(
  "/read-all",
  auth(UserRole.USER, UserRole.ADMIN),
  NotificationController.markAllAsRead,
);

export const NotificationRoutes = router;