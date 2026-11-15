import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import httpStatus from "http-status";
import { MediaService } from "./media.service";

const createUploadUrls = catchAsync(async (req: Request, res: Response) => {
  const result = await MediaService.createUploadUrls(req.body.files);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Upload URLs created successfully!",
    data: result,
  });
});

const confirmUploads = catchAsync(async (req: Request, res: Response) => {
  const result = await MediaService.confirmUploadsIntoDB(req.body.files);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Images uploaded successfully!",
    data: result,
  });
});

const getAllMedia = catchAsync(async (req: Request, res: Response) => {
  const result = await MediaService.getAllMediaFromDB();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "All media retrieved successfully!",
    data: result,
  });
});

const deleteMediaById = catchAsync(async (req: Request, res: Response) => {
  const mediaId = req.params.mediaId as string;
  const result = await MediaService.deleteMediaByIdFromDB(mediaId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Media deleted successfully!",
    data: result,
  });
});

export const MediaController = {
  createUploadUrls,
  confirmUploads,
  getAllMedia,
  deleteMediaById,
};
