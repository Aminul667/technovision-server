import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import { PromoService } from "./promo.service";
import sendResponse from "../../../shared/sendResponse";
import httpStatus from "http-status";

const addPromo = catchAsync(async (req: Request, res: Response) => {
  const payload = req.body;
  const result = await PromoService.addPromoIntoDB(payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "A promo has been created successfully!",
    data: result,
  });
});

const getAllPromos = catchAsync(async (req: Request, res: Response) => {
  const result = await PromoService.getAllPromosFromDB();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "All promos have been retrieved successfully!",
    data: result,
  });
});

const getPromoStats = catchAsync(async (_req: Request, res: Response) => {
  const result = await PromoService.getPromoStatsFromDB();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Promo stats retrieved successfully!",
    data: result,
  });
});

const getFeaturedPromos = catchAsync(async (req: Request, res: Response) => {
  const result = await PromoService.getFeaturedPromosFromDB();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Featured promos have been retrieved successfully!",
    data: result,
  });
});

const getSinglePromoById = catchAsync(async (req: Request, res: Response) => {
  const promoId = req.params.promoId as string;
  const result = await PromoService.getSinglePromoByIdFromDB(promoId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Promo has been retrieved successfully!",
    data: result,
  });
});

const updatePromoById = catchAsync(async (req: Request, res: Response) => {
  const promoId = req.params.promoId as string;
  const payload = req.body;
  const result = await PromoService.updatePromoByIdIntoDB(promoId, payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Promo has been updated successfully!",
    data: result,
  });
});

const featurePromoById = catchAsync(async (req: Request, res: Response) => {
  const promoId = req.params.promoId as string;
  const payload = req.body;
  const result = await PromoService.featurePromoByIdIntoDB(promoId, payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Promo featured slot has been updated successfully!",
    data: result,
  });
});

const changeStatusPromoById = catchAsync(
  async (req: Request, res: Response) => {
    const promoId = req.params.promoId as string;
    const status = req.body.status;
    const result = await PromoService.changeStatusPromoByIdFromDB(
      promoId,
      status,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Promo status has been changed successfully!",
      data: result,
    });
  },
);

const deletePromoById = catchAsync(async (req: Request, res: Response) => {
  const promoId = req.params.promoId as string;
  const result = await PromoService.deletePromoByIdFromDB(promoId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "The promo has been deleted successfully!",
    data: result,
  });
});

export const PromoController = {
  getPromoStats,
  addPromo,
  getAllPromos,
  getFeaturedPromos,
  getSinglePromoById,
  updatePromoById,
  featurePromoById,
  changeStatusPromoById,
  deletePromoById,
};
