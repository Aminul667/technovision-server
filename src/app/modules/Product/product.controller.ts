import { Request, Response } from "express";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import httpStatus from "http-status";
import { ProductService } from "./product.service";
import { IQueryParams } from "../../interfaces/query.interface";

const addProduct = catchAsync(async (req: Request, res: Response) => {
  const payload = req.body;
  const result = await ProductService.addProductIntoDB(payload);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "A product has been added successfully!",
    data: result,
  });
});

const getAllProducts = catchAsync(async (req: Request, res: Response) => {
  const query = req.query;
  const result = await ProductService.getAllProductsFromDB(
    query as IQueryParams,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "All products have been retrieved successfully!",
    data: result.data,
    meta: result.meta,
  });
});

const getProductStatsForAdmin = catchAsync(
  async (_req: Request, res: Response) => {
    const result = await ProductService.getProductStatsForAdmin();

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Product stats retrieved successfully!",
      data: result,
    });
  },
);

const getAllProductsForAdmin = catchAsync(
  async (req: Request, res: Response) => {
    const query = req.query;
    const result = await ProductService.getAllProductsFromDB(
      query as IQueryParams,
      true,
    );

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "All products have been retrieved successfully!",
      data: result.data,
      meta: result.meta,
    });
  },
);

const getProductByIdForAdmin = catchAsync(async (req: Request, res: Response) => {
  const productId = req.params.productId as string;
  const result = await ProductService.getProductByIdFromDBForAdmin(productId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Product has been retrieved successfully!",
    data: result,
  });
});

const getProductById = catchAsync(
  async (req: Request, res: Response) => {
    const productId = req.params.productId as string;
    const result = await ProductService.getProductByIdFromDB(productId);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Product has been retrieved successfully!",
      data: result,
    });
  },
);

const updateProductById = catchAsync(async (req: Request, res: Response) => {
  const productId = req.params.productId as string;
  const payload = req.body;
  const result = await ProductService.updateProductByIdIntoDB(
    productId,
    payload,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Product has been updated successfully!",
    data: result,
  });
});

const softDeleteProductById = catchAsync(
  async (req: Request, res: Response) => {
    const productId = req.params.productId as string;
    const result = await ProductService.softDeleteProductByIdFromDB(productId);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Product has been deleted successfully!",
      data: result,
    });
  },
);

const deleteProductById = catchAsync(async (req: Request, res: Response) => {
  const productId = req.params.productId as string;
  const result = await ProductService.deleteProductByIdFromDB(productId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Product has been deleted successfully!",
    data: result,
  });
});

const toggleProductStatus = catchAsync(async (req: Request, res: Response) => {
  const productId = req.params.productId as string;
  const result = await ProductService.toggleProductStatusInDB(productId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Product status has been toggled successfully!",
    data: result,
  });
});

const toggleNewArrival = catchAsync(async (req: Request, res: Response) => {
  const productId = req.params.productId as string;
  const result = await ProductService.toggleNewArrivalInDB(productId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: `Product has been ${result.isNewArrival ? "marked as" : "removed from"} new arrivals successfully!`,
    data: result,
  });
});

const toggleBestSelling = catchAsync(async (req: Request, res: Response) => {
  const productId = req.params.productId as string;
  const result = await ProductService.toggleBestSellingInDB(productId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: `Product has been ${result.isBestSelling ? "marked as" : "removed from"} best selling successfully!`,
    data: result,
  });
});

export const ProductController = {
  getProductStatsForAdmin,
  addProduct,
  getAllProducts,
  getAllProductsForAdmin,
  getProductByIdForAdmin,
  updateProductById,
  softDeleteProductById,
  deleteProductById,
  toggleProductStatus,
  toggleNewArrival,
  toggleBestSelling,
  getProductById,
};
