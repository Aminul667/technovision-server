import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import httpStatus from "http-status";
import { BrandService } from "./brand.service";

const addBrand = catchAsync(async (req: Request, res: Response) => {
  const payload = req.body;
  const result = await BrandService.addBrandIntoDB(payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "A new brand has been added successfully!",
    data: result,
  });
});

const getAllBrands = catchAsync(async (req: Request, res: Response) => {
  const result = await BrandService.getAllBrandsFromDB();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "All brands have been retrieved successfully!",
    data: result,
  });
});

const getBrandById = catchAsync(async (req: Request, res: Response) => {
  const brandId = req.params.brandId as string;
  const result = await BrandService.getBrandByIdFromDB(brandId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Brand has been retrieved successfully!",
    data: result,
  });
});

const updateBrandById = catchAsync(async (req: Request, res: Response) => {
  const brandId = req.params.brandId as string;
  const payload = req.body;
  const result = await BrandService.updateBrandByIdIntoDB(brandId, payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Brand has been updated successfully!",
    data: result,
  });
});

const deleteBrandById = catchAsync(async (req: Request, res: Response) => {
  const brandId = req.params.brandId as string;
  const result = await BrandService.deleteBrandByIdFromDB(brandId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Brand has been deleted successfully!",
    data: result,
  });
});

const softDeleteBrandById = catchAsync(
  async (req: Request, res: Response) => {
    const brandId = req.params.brandId as string;
    const result = await BrandService.softDeleteBrandByIdFromDB(brandId);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Brand has been soft deleted successfully!",
      data: result,
    });
  }
);

const reorderBrands = catchAsync(async (req: Request, res: Response) => {
  const payload = req.body;
  const result = await BrandService.reorderBrandsIntoDB(payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Brands have been reordered successfully!",
    data: result,
  });
});

export const BrandController = {
  addBrand,
  getAllBrands,
  reorderBrands,
  getBrandById,
  updateBrandById,
  deleteBrandById,
  softDeleteBrandById,
};
