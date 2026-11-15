import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import httpStatus from "http-status";
import { MetaService } from "./meta.service";

const getFilterOptions = catchAsync(async (req: Request, res: Response) => {
  const result = await MetaService.getFilterOptionsFromDB();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Filter options have been retrieved successfully!",
    data: result,
  });
});

const sendContactMessage = catchAsync(async (req: Request, res: Response) => {
  await MetaService.sendContactMessage(req.body);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Your message has been sent successfully!",
    data: null,
  });
});

export const MetaController = {
  getFilterOptions,
  sendContactMessage,
};
