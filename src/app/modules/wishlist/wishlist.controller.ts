import { Request, Response } from "express";
import httpStatus from "http-status";
import catchAsync from "../../../shared/catchAsync";
import sendResponse from "../../../shared/sendResponse";
import { WishlistService } from "./wishlist.service";

const addToWishlist = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { productId } = req.body;
  const result = await WishlistService.addToWishlistInDB(userId, productId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Product added to wishlist successfully!",
    data: result,
  });
});

const getWishlist = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const result = await WishlistService.getWishlistFromDB(userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Wishlist retrieved successfully!",
    data: result,
  });
});

const getWishlistProductIds = catchAsync(
  async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const result = await WishlistService.getWishlistProductIdsFromDB(userId);

    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Wishlist product IDs retrieved successfully!",
      data: result,
    });
  },
);

const removeFromWishlist = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const productId = req.params.productId as string;
  const result = await WishlistService.removeFromWishlistInDB(
    userId,
    productId,
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Product removed from wishlist successfully!",
    data: result,
  });
});

const clearWishlist = catchAsync(async (req: Request, res: Response) => {
  const userId = req.user!.id;
  const result = await WishlistService.clearWishlistFromDB(userId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Wishlist cleared successfully!",
    data: result,
  });
});

export const WishlistController = {
  addToWishlist,
  getWishlist,
  getWishlistProductIds,
  removeFromWishlist,
  clearWishlist,
};