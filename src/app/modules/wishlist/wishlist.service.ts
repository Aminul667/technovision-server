import httpStatus from "http-status";
import { Prisma, Status } from "../../../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import AppError from "../../errorHelper/AppError";

// Product card fields surfaced for each wishlist entry
const productCardSelect = {
  id: true,
  title: true,
  slug: true,
  thumbnail: true,
  startingFromPrice: true,
  startingFromDiscountedPrice: true,
  startingFromOfferType: true,
  startingFromOfferValue: true,
  averageRating: true,
  status: true,
  isDeleted: true,
  category: { select: { id: true, name: true } },
  brand: { select: { id: true, name: true } },
} satisfies Prisma.ProductSelect;

const addToWishlistInDB = async (userId: string, productId: string) => {
  // Only allow wishlisting products that are visible to shoppers
  const product = await prisma.product.findFirst({
    where: { id: productId, isDeleted: false, status: Status.ACTIVE },
    select: { id: true },
  });

  if (!product) {
    throw new AppError(httpStatus.NOT_FOUND, "Product not found or unavailable");
  }

  // Idempotent: re-adding an existing item is a no-op (unique userId+productId)
  const item = await prisma.wishlistItem.upsert({
    where: { userId_productId: { userId, productId } },
    create: { userId, productId },
    update: {},
    include: { product: { select: productCardSelect } },
  });

  return item;
};

const getWishlistFromDB = async (userId: string) => {
  const items = await prisma.wishlistItem.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: { product: { select: productCardSelect } },
  });

  return {
    items: items.map((item) => ({
      id: item.id,
      addedAt: item.createdAt,
      product: item.product,
    })),
    totalItems: items.length,
  };
};

const removeFromWishlistInDB = async (userId: string, productId: string) => {
  const item = await prisma.wishlistItem.findUnique({
    where: { userId_productId: { userId, productId } },
  });

  if (!item) {
    throw new AppError(httpStatus.NOT_FOUND, "Item not found in wishlist");
  }

  await prisma.wishlistItem.delete({ where: { id: item.id } });

  return null;
};

// Lightweight: just the product IDs this user has wishlisted.
// Frontend builds a Set from this to toggle hearts across a product grid
// without one status request per card.
const getWishlistProductIdsFromDB = async (userId: string) => {
  const items = await prisma.wishlistItem.findMany({
    where: { userId },
    select: { productId: true },
  });

  return items.map((item) => item.productId);
};

const clearWishlistFromDB = async (userId: string) => {
  await prisma.wishlistItem.deleteMany({ where: { userId } });

  return null;
};

export const WishlistService = {
  addToWishlistInDB,
  getWishlistFromDB,
  getWishlistProductIdsFromDB,
  removeFromWishlistInDB,
  clearWishlistFromDB,
};