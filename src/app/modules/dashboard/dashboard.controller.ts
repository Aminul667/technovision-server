import { Request, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { DashboardService } from "./dashboard.service";

const getOverview = catchAsync(async (req: Request, res: Response) => {
  const adminUserId = req.user!.id;
  const { from, to } = req.query as { from?: string; to?: string };
  const result = await DashboardService.getDashboardOverview(adminUserId, {
    from,
    to,
  });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Dashboard overview retrieved successfully!",
    data: result,
  });
});

const getMyOverview = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const result = await DashboardService.getUserDashboard(userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "User dashboard retrieved successfully!",
    data: result,
  });
});

export const DashboardController = {
  getOverview,
  getMyOverview,
};
