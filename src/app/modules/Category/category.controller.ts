import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import httpStatus from "http-status";
import sendResponse from "../../../shared/sendResponse";
import { CategoryService } from "./category.service";

const addCategory = catchAsync(async (req: Request, res: Response) => {
  const payload = req.body;
  const result = await CategoryService.addCategoryIntoDB(payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "A new category has been added successfully!",
    data: result,
  });
});

const getAllCategories = catchAsync(async (req: Request, res: Response) => {
  const result = await CategoryService.getAllCategoriesFromDB();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "All categories have been retrieved successfully!",
    data: result,
  });
});

const getCategoryById = catchAsync(async (req: Request, res: Response) => {
  const categoryId = req.params.categoryId as string;
  const result = await CategoryService.getCategoryByIdFromDB(categoryId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Category has been retrieved successfully!",
    data: result,
  });
});

const updateCategoryById = catchAsync(async (req: Request, res: Response) => {
  const categoryId = req.params.categoryId as string;
  const payload = req.body;
  const result = await CategoryService.updateCategoryByIdIntoDB(
    categoryId,
    payload
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Category has been updated successfully!",
    data: result,
  });
});

const deleteCategoryById = catchAsync(async (req: Request, res: Response) => {
  const categoryId = req.params.categoryId as string;
  const result = await CategoryService.deleteCategoryByIdFromDB(categoryId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Category has been deleted successfully!",
    data: result,
  });
});

const softDeleteCategoryById = catchAsync(
  async (req: Request, res: Response) => {
    const categoryId = req.params.categoryId as string;
    const result =
      await CategoryService.softDeleteCategoryByIdFromDB(categoryId);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Category has been soft deleted successfully!",
      data: result,
    });
  }
);

const reorderCategories = catchAsync(async (req: Request, res: Response) => {
  const payload = req.body;
  const result = await CategoryService.reorderCategoriesIntoDB(payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Categories have been reordered successfully!",
    data: result,
  });
});

export const CategoryController = {
  addCategory,
  getAllCategories,
  reorderCategories,
  getCategoryById,
  deleteCategoryById,
  softDeleteCategoryById,
  updateCategoryById,
};
