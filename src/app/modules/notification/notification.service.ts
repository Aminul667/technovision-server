import { Prisma } from "../../../../generated/prisma/client";
import { prisma } from "../../../lib/prisma";

type TNotificationQuery = {
  page?: string;
  limit?: string;
  isRead?: string;
};

const getNotificationsFromDB = async (
  userId: string,
  query: TNotificationQuery,
) => {
  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 20;
  const skip = (page - 1) * limit;

  const where: Prisma.NotificationWhereInput = { userId };

  if (query.isRead === "true") where.isRead = true;
  if (query.isRead === "false") where.isRead = false;

  const [notifications, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId, isRead: false } }),
  ]);

  return {
    notifications,
    unreadCount,
    meta: { page, limit, total },
  };
};

const markAsReadInDB = async (userId: string, notificationId: string) => {
  return prisma.notification.updateMany({
    where: { id: notificationId, userId },
    data: { isRead: true },
  });
};

const markAllAsReadInDB = async (userId: string) => {
  return prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true },
  });
};

export const NotificationService = {
  getNotificationsFromDB,
  markAsReadInDB,
  markAllAsReadInDB,
};