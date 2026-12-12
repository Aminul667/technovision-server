import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import { VariantService } from "./variant.service";
import sendResponse from "../../../shared/sendResponse";
import httpStatus from "http-status";
import { IQueryParams } from "../../interfaces/query.interface";

const addVariant = catchAsync(async (req: Request, res: Response) => {
  const payload = req.body;
  const result = await VariantService.addVariantIntoDB(payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "A product variant has been added successfully!",
    data: result,
  });
});

const getAllVariants = catchAsync(async (req: Request, res: Response) => {
  const result = await VariantService.getAllVariantsFromDB(
    req.query as IQueryParams,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "All variants have been retrieved successfully!",
    meta: result.meta,
    data: result.data,
  });
});

const getAllVariantsForAdmin = catchAsync(
  async (req: Request, res: Response) => {
    const result = await VariantService.getAllVariantsFromDB(req.query as IQueryParams, true);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "All variants have been retrieved successfully!",
      meta: result.meta,
      data: result.data,
    });
  },
);

const getVariantByProductId = catchAsync(
  async (req: Request, res: Response) => {
    const productId = req.params.productId as string;
    const result =
      await VariantService.getAllVariantsByProductIdFromDB(productId);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Variants have been retrieved successfully!",
      data: result,
    });
  },
);

const getVariantByProductIdForAdmin = catchAsync(
  async (req: Request, res: Response) => {
    const productId = req.params.productId as string;
    const result = await VariantService.getAllVariantsByProductIdFromDB(
      productId,
      true,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Variants have been retrieved successfully!",
      data: result,
    });
  },
);

const getSingleVariantById = catchAsync(async (req: Request, res: Response) => {
  const variantId = req.params.variantId as string;
  const result = await VariantService.getSingleVariantByIdFromDB(variantId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Variant has been retrieved successfully!",
    data: result,
  });
});

const updateVariantById = catchAsync(async (req: Request, res: Response) => {
  const variantId = req.params.variantId as string;
  const payload = req.body;
  const result = await VariantService.updateVariantByIdIntoDB(
    variantId,
    payload,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Variant has been updated successfully!",
    data: result,
  });
});

const changeActiveStatusVariantById = catchAsync(
  async (req: Request, res: Response) => {
    const variantId = req.params.variantId as string;
    const activeStatus = req.body.activeStatus;
    const result = await VariantService.changeActiveStatusVariantByIdFromDB(
      variantId,
      activeStatus,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Variant status has been changed successfully!",
      data: result,
    });
  },
);

const softDeleteVariantById = catchAsync(
  async (req: Request, res: Response) => {
    const variantId = req.params.variantId as string;
    const result = await VariantService.softDeleteVariantByIdFromDB(variantId);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "The Variant has been deleted successfully!",
      data: result,
    });
  },
);

const deleteVariantById = catchAsync(
  async (req: Request, res: Response) => {
    const variantId = req.params.variantId as string;
    const result = await VariantService.deleteVariantByIdFromDB(variantId);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "The Variant has been deleted successfully!",
      data: result,
    });
  },
);

export const VariantController = {
  addVariant,
  getAllVariants,
  getAllVariantsForAdmin,
  getVariantByProductId,
  getVariantByProductIdForAdmin,
  getSingleVariantById,
  updateVariantById,
  changeActiveStatusVariantById,
  softDeleteVariantById,
  deleteVariantById,
};
