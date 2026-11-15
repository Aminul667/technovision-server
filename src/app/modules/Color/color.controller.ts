import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import httpStatus from "http-status";
import { IQueryParams } from "../../interfaces/query.interface";
import { ColorService } from "./color.service";

const addColor = catchAsync(async (req: Request, res: Response) => {
  const payload = req.body;
  const result = await ColorService.addColorIntoDB(payload);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "A new color has been added successfully!",
    data: result,
  });
});

const getAllColors = catchAsync(async (req: Request, res: Response) => {
  const result = await ColorService.getAllColorsFromDB(
    req.query as IQueryParams
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "All colors have been retrieved successfully!",
    meta: result.meta,
    data: result.data,
  });
});

const getColorById = catchAsync(async (req: Request, res: Response) => {
  const colorId = req.params.colorId as string;
  const result = await ColorService.getColorByIdFromDB(colorId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "color has been retrieved successfully!",
    data: result,
  });
});

const updateColorById = catchAsync(async (req: Request, res: Response) => {
  const colorId = req.params.colorId as string;
  const payload = req.body;
  const result = await ColorService.updateColorByIdIntoDB(colorId, payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "color has been updated successfully!",
    data: result,
  });
});

const deleteColorById = catchAsync(async (req: Request, res: Response) => {
  const colorId = req.params.colorId as string;
  const result = await ColorService.deleteColorByIdFromDB(colorId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "color has been deleted successfully!",
    data: result,
  });
});

export const ColorController = {
  addColor,
  getAllColors,
  getColorById,
  updateColorById,
  deleteColorById,
};
