import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import { OfferService } from "./offer.service";
import sendResponse from "../../../shared/sendResponse";
import httpStatus from "http-status";

const addOffer = catchAsync(async (req: Request, res: Response) => {
  const payload = req.body;
  const result = await OfferService.addOfferIntoDB(payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "An offer has been created successfully!",
    data: result,
  });
});

const getAllOffers = catchAsync(async (req: Request, res: Response) => {
  const result = await OfferService.getAllOffersFromDB();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "All offers have been retrieved successfully!",
    data: result,
  });
});

const getOfferStats = catchAsync(async (_req: Request, res: Response) => {
  const result = await OfferService.getOfferStatsFromDB();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Offer stats retrieved successfully!",
    data: result,
  });
});

const getSingleOfferById = catchAsync(async (req: Request, res: Response) => {
  const offerId = req.params.offerId as string;
  const result = await OfferService.getSingleOfferByIdFromDB(offerId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Offer has been retrieved successfully!",
    data: result,
  });
});

const updateOfferById = catchAsync(async (req: Request, res: Response) => {
  const offerId = req.params.offerId as string;
  const payload = req.body;
  const result = await OfferService.updateOfferByIdIntoDB(offerId, payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Offer has been updated successfully!",
    data: result,
  });
});

const changeActiveStatusOfferById = catchAsync(
  async (req: Request, res: Response) => {
    const offerId = req.params.offerId as string;
    const activeStatus = req.body.activeStatus;
    const result = await OfferService.changeActiveStatusOfferByIdFromDB(
      offerId,
      activeStatus,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Offer status has been changed successfully!",
      data: result,
    });
  },
);

const deleteOfferById = catchAsync(async (req: Request, res: Response) => {
  const offerId = req.params.offerId as string;
  const result = await OfferService.deleteOfferByIdFromDB(offerId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "The offer has been deleted successfully!",
    data: result,
  });
});

const assignOffer = catchAsync(async (req: Request, res: Response) => {
  const offerId = req.params.offerId as string;
  const payload = req.body;
  const result = await OfferService.assignOfferToVariants(offerId, payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Offer has been assigned to variants successfully!",
    data: result,
  });
});

const unassignOffer = catchAsync(async (req: Request, res: Response) => {
  const offerId = req.params.offerId as string;
  const payload = req.body;
  const result = await OfferService.unassignOfferFromVariants(offerId, payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Offer has been unassigned from variants successfully!",
    data: result,
  });
});

export const OfferController = {
  getOfferStats,
  addOffer,
  getAllOffers,
  getSingleOfferById,
  updateOfferById,
  changeActiveStatusOfferById,
  deleteOfferById,
  assignOffer,
  unassignOffer,
};