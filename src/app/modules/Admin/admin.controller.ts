import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import httpStatus from "http-status";
import { AdminService } from "./admin.service";
import sendResponse from "../../../shared/sendResponse";

const addCategory = catchAsync(async (req: Request, res: Response) => {
  const payload = req.body;
  const result = await AdminService.addCatagoryIntoDB(payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "A new category has been added successfully!",
    data: result,
  });
});

const addProduct = catchAsync(async (req: Request, res: Response) => {
  const payload = req.body;
  const result = AdminService.addProductIntoDB();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "A new product has been added successfully!",
    data: result,
  });
});

export const AdminController = {
  addCategory,
  addProduct,
};
