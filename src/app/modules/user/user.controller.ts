import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import httpStatus from "http-status";
import { UserService } from "./user.service";
import { IQueryParams } from "../../interfaces/query.interface";
import { UserAccountStatus } from "./user.constant";

const getCustomerStatsForAdmin = catchAsync(
  async (_req: Request, res: Response) => {
    const result = await UserService.getCustomerStatsForAdmin();

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Customer stats retrieved successfully!",
      data: result,
    });
  },
);

const getAllCustomersForAdmin = catchAsync(
  async (req: Request, res: Response) => {
    const result = await UserService.getAllCustomersForAdmin(
      req.query as IQueryParams,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Customers retrieved successfully!",
      data: result.data,
      meta: result.meta,
    });
  },
);

const getCustomerByIdForAdmin = catchAsync(
  async (req: Request, res: Response) => {
    const userId = req.params.userId as string;
    const result = await UserService.getCustomerByIdForAdmin(userId);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Customer retrieved successfully!",
      data: result,
    });
  },
);

const getCustomerOrderHistoryForAdmin = catchAsync(
  async (req: Request, res: Response) => {
    const userId = req.params.userId as string;
    const result = await UserService.getCustomerOrderHistoryForAdmin(
      userId,
      req.query as IQueryParams,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Customer order history retrieved successfully!",
      data: result.data,
      meta: result.meta,
    });
  },
);

const updateCustomerStatusByAdmin = catchAsync(
  async (req: Request, res: Response) => {
    const actorId = req.user!.id;
    const userId = req.params.userId as string;
    const { status } = req.body as { status: UserAccountStatus };

    const result = await UserService.updateCustomerStatusByAdmin(
      actorId,
      req.user!.role,
      userId,
      status,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: `User status updated to ${status}`,
      data: result,
    });
  },
);

export const UserController = {
  getCustomerStatsForAdmin,
  getAllCustomersForAdmin,
  getCustomerByIdForAdmin,
  getCustomerOrderHistoryForAdmin,
  updateCustomerStatusByAdmin,
};