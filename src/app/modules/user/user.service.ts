import httpStatus from "http-status";
import { prisma } from "../../../lib/prisma";
import ApiError from "../../error/ApiErrors";
import {
  Order,
  Prisma,
  User,
} from "../../../../generated/prisma/client";
import { IQueryParams } from "../../interfaces/query.interface";
import { QueryBuilder } from "../../utils/QueryBuilder";
import { normalizeOrderNumberSearch } from "../../../helpers/orderNumber";
import {
  ALLOWED_USER_STATUSES,
  UserAccountStatus,
  userFilterableFields,
  userListRelationFields,
  userOrderFilterableFields,
  userOrderNumericSearchableFields,
  userOrderSearchableFields,
  userSearchableFields,
} from "./user.constant";

const userSelectForAdmin = {
  id: true,
  name: true,
  email: true,
  emailVerified: true,
  image: true,
  phone: true,
  role: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

// Headline numbers for the admin customers page. Customers only (role USER) —
// admins are managed on the Team page. A missing status counts as ACTIVE,
// matching the auth middleware.
const getCustomerStatsForAdmin = async () => {
  const customers = { role: "USER" };
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [total, joinedLast30Days, active, suspended, banned, verified] =
    await Promise.all([
      prisma.user.count({ where: customers }),
      prisma.user.count({
        where: { ...customers, createdAt: { gte: thirtyDaysAgo } },
      }),
      prisma.user.count({
        where: {
          ...customers,
          OR: [{ status: "ACTIVE" }, { status: null }],
        },
      }),
      prisma.user.count({ where: { ...customers, status: "SUSPENDED" } }),
      prisma.user.count({ where: { ...customers, status: "BANNED" } }),
      prisma.user.count({ where: { ...customers, emailVerified: true } }),
    ]);

  return { total, joinedLast30Days, active, suspended, banned, verified };
};

const getAllCustomersForAdmin = async (query: IQueryParams) => {
  const { from, to, ...restQuery } = query;

  const rangeFilter: Prisma.UserWhereInput = {};
  if (from || to) {
    rangeFilter.createdAt = {
      ...(from && { gte: new Date(from) }),
      ...(to && { lte: new Date(to) }),
    };
  }

  const queryBuilder = new QueryBuilder<
    User,
    Prisma.UserWhereInput,
    Prisma.UserInclude
  >(prisma.user, restQuery, {
    searchableFields: userSearchableFields,
    filterableFields: userFilterableFields,
    listRelationFields: userListRelationFields,
  });

  queryBuilder.search().filter().where(rangeFilter).paginate().sort();

  // Replace include with an admin-safe select so account/session relations
  // (which can carry tokens) are never serialized to the response.
  const builtQuery = queryBuilder.getQuery();
  const userSelect: Prisma.UserSelect = {
    ...userSelectForAdmin,
    _count: { select: { orders: true } },
  };
  builtQuery.select = userSelect as unknown as Record<
    string,
    boolean | Record<string, unknown>
  >;
  delete builtQuery.include;

  return queryBuilder.execute();
};

const getCustomerByIdForAdmin = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      ...userSelectForAdmin,
      _count: { select: { orders: true, ratings: true } },
    },
  });

  if (!user) {
    throw new ApiError(httpStatus.NOT_FOUND, "User not found");
  }

  const [paidAggregate, allOrdersAggregate, recentOrders] = await Promise.all([
    // Every paid order, whatever its status now — refunds are subtracted
    // below (same definition as the dashboards, see helpers/revenue.ts).
    prisma.order.aggregate({
      where: { userId, paidAt: { not: null } },
      _sum: { total: true, refundedAmount: true },
      _count: { _all: true },
    }),
    prisma.order.aggregate({
      where: { userId },
      _count: { _all: true },
    }),
    prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        displayId: true,
        orderNumber: true,
        status: true,
        total: true,
        createdAt: true,
        paidAt: true,
        _count: { select: { orderItems: true } },
      },
    }),
  ]);

  return {
    ...user,
    summary: {
      lifetimeRevenue:
        Math.round(
          Math.max(
            0,
            (paidAggregate._sum.total ?? 0) -
              (paidAggregate._sum.refundedAmount ?? 0),
          ) * 100,
        ) / 100,
      paidOrderCount: paidAggregate._count._all,
      totalOrderCount: allOrdersAggregate._count._all,
    },
    recentOrders,
  };
};

const getCustomerOrderHistoryForAdmin = async (
  userId: string,
  query: IQueryParams,
) => {
  const exists = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  if (!exists) {
    throw new ApiError(httpStatus.NOT_FOUND, "User not found");
  }

  const { from, to, minTotal, maxTotal, ...restQuery } = query;
  if (typeof restQuery.searchTerm === "string") {
    restQuery.searchTerm = normalizeOrderNumberSearch(restQuery.searchTerm);
  }

  const baseFilter: Prisma.OrderWhereInput = { userId };

  if (minTotal || maxTotal) {
    baseFilter.total = {
      ...(minTotal && { gte: Number(minTotal) }),
      ...(maxTotal && { lte: Number(maxTotal) }),
    };
  }
  if (from || to) {
    baseFilter.createdAt = {
      ...(from && { gte: new Date(from) }),
      ...(to && { lte: new Date(to) }),
    };
  }

  const queryBuilder = new QueryBuilder<
    Order,
    Prisma.OrderWhereInput,
    Prisma.OrderInclude
  >(prisma.order, restQuery, {
    searchableFields: userOrderSearchableFields,
    numericSearchableFields: userOrderNumericSearchableFields,
    filterableFields: userOrderFilterableFields,
  });

  return queryBuilder
    .search()
    .filter()
    .where(baseFilter)
    .include({
      _count: { select: { orderItems: true } },
    })
    .paginate()
    .sort()
    .execute();
};

const updateCustomerStatusByAdmin = async (
  actorId: string,
  actorRole: string,
  userId: string,
  status: UserAccountStatus,
) => {
  if (!ALLOWED_USER_STATUSES.includes(status)) {
    throw new ApiError(httpStatus.BAD_REQUEST, "Invalid status value");
  }

  if (actorId === userId) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "You cannot change your own status.",
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, status: true, role: true },
  });
  if (!user) {
    throw new ApiError(httpStatus.NOT_FOUND, "User not found");
  }

  // Otherwise an admin could ban the super admin and lock them out.
  if (user.role === "SUPER_ADMIN") {
    throw new ApiError(
      httpStatus.FORBIDDEN,
      "A super admin's status can't be changed.",
    );
  }

  // Banning/suspending an admin is a super-admin action; admins can only
  // change the status of customers.
  if (user.role === "ADMIN" && actorRole !== "SUPER_ADMIN") {
    throw new ApiError(
      httpStatus.FORBIDDEN,
      "Only a super admin can change an admin's status.",
    );
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({
      where: { id: userId },
      data: { status },
      select: userSelectForAdmin,
    });

    // Force logout when restricting access — existing sessions stay valid
    // until they expire otherwise, defeating the ban/suspend action.
    if (status !== "ACTIVE") {
      await tx.session.deleteMany({ where: { userId } });
    }

    return updated;
  });
};

export const UserService = {
  getCustomerStatsForAdmin,
  getAllCustomersForAdmin,
  getCustomerByIdForAdmin,
  getCustomerOrderHistoryForAdmin,
  updateCustomerStatusByAdmin,
};