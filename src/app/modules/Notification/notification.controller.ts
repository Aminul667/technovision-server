import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import httpStatus from "http-status";
import { NotificationService } from "./notification.service";

const getNotifications = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const result = await NotificationService.getNotificationsFromDB(
    userId,
    req.query as { page?: string; limit?: string; isRead?: string },
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Notifications retrieved successfully!",
    data: { notifications: result.notifications, unreadCount: result.unreadCount },
    meta: result.meta,
  });
});

const markAsRead = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const notificationId = req.params.notificationId as string;
  await NotificationService.markAsReadInDB(userId, notificationId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Notification marked as read!",
    data: null,
  });
});

const markAllAsRead = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user!.id;
  await NotificationService.markAllAsReadInDB(userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "All notifications marked as read!",
    data: null,
  });
});

export const NotificationController = {
  getNotifications,
  markAsRead,
  markAllAsRead,
};