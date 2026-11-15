import { Prisma, ProductVariant } from "../../../../generated/prisma/client";
import { recalculateProductDiscountedPrice } from "../../../helpers/offerUtils";
import { zodToPrisma } from "../../../helpers/zPrismaUtils";
import { prisma } from "../../../lib/prisma";
import { IQueryParams } from "../../interfaces/query.interface";
import { QueryBuilder } from "../../utils/QueryBuilder";
import ApiError from "../../error/ApiErrors";
import { TUpdateVariant, TVariant } from "./variant.interface";
import {
  variantFilterableFields,
  variantNumericSearchableFields,
  variantSearchableFields,
} from "./variant.constant";
import httpStatus from "http-status";
import { mapVariantWithOffer, variantWithOfferInclude } from "./variant.utils";
import { RagIndexing } from "../Rag/rag.indexing";

const addVariantIntoDB = async (payload: TVariant) => {
  const existingProduct = await prisma.product.findUnique({
    where: { id: payload.productId },
    select: {
      id: true,
    },
  });

  if (!existingProduct) {
    throw new ApiError(httpStatus.NOT_FOUND, "Sorry the product doesn't exist");
  }

  const duplicateSku = await prisma.productVariant.findFirst({
    where: { sku: payload.sku, isDeleted: false },
    select: { id: true },
  });

  if (duplicateSku) {
    throw new ApiError(
      httpStatus.CONFLICT,
      "A variant with this SKU already exists",
    );
  }

  const data = zodToPrisma(payload);
  const result = await prisma.productVariant.create({
    data: {
      ...data,
      others: data.others
        ? (data.others as Prisma.InputJsonValue)
        : Prisma.DbNull,
    },
  });

  // New specs (RAM, storage, colour...) change the product's assistant text
  await RagIndexing.reindexProductSafe(result.productId);

  return result;
};

const getAllVariantsFromDB = async (query: IQueryParams, isAdmin = false) => {
  const queryBuilder = new QueryBuilder<
    ProductVariant,
    Prisma.ProductVariantWhereInput,
    Prisma.ProductVariantInclude
  >(prisma.productVariant, query, {
    searchableFields: variantSearchableFields,
    numericSearchableFields: variantNumericSearchableFields,
    filterableFields: variantFilterableFields,
  });

  const result = await queryBuilder
    .search()
    .filter()
    .where({ isDeleted: false, ...(!isAdmin && { isActive: true }) })
    .include(variantWithOfferInclude)
    .paginate()
    .sort()
    .fields()
    .execute();

  const data = result.data.map((variant: any) => mapVariantWithOffer(variant));

  return { ...result, data };
};

const getAllVariantsByProductIdFromDB = async (
  productId: string,
  isAdmin = false,
) => {
  const existingProduct = await prisma.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
    },
  });

  if (!existingProduct) {
    throw new ApiError(httpStatus.NOT_FOUND, "Sorry the product doesn't exist");
  }

  const variants = await prisma.productVariant.findMany({
    where: { productId, isDeleted: false, ...(!isAdmin && { isActive: true }) },
    orderBy: { createdAt: "desc" },
    include: variantWithOfferInclude,
  });

  return variants.map(mapVariantWithOffer);
};

const getSingleVariantByIdFromDB = async (variantId: string) => {
  const result = await prisma.productVariant.findUnique({
    where: { id: variantId },
    include: variantWithOfferInclude,
  });

  if (!result) {
    throw new ApiError(httpStatus.NOT_FOUND, "The variant doesn't exist!");
  }

  return mapVariantWithOffer(result);
};

const updateVariantByIdIntoDB = async (
  variantId: string,
  payload: TUpdateVariant,
) => {
  const existingVariant = await prisma.productVariant.findUnique({
    where: { id: variantId },
    select: {
      id: true,
    },
  });

  if (!existingVariant) {
    throw new ApiError(httpStatus.NOT_FOUND, "Variant doesn't exist!");
  }

  if (payload.sku) {
    const duplicateSku = await prisma.productVariant.findFirst({
      where: { sku: payload.sku, isDeleted: false, id: { not: variantId } },
      select: { id: true },
    });

    if (duplicateSku) {
      throw new ApiError(
        httpStatus.CONFLICT,
        "A variant with this SKU already exists",
      );
    }
  }

  const { others, ...rest } = payload;
  const defined = Object.fromEntries(
    Object.entries(rest).filter(([, v]) => v !== undefined),
  );
  const result = await prisma.productVariant.update({
    where: {
      id: variantId,
    },
    data: {
      ...defined,
      ...(others !== undefined && {
        others: others
          ? (others as Prisma.InputJsonValue)
          : Prisma.DbNull,
      }),
    },
  });

  // A price change can shift the product's stored lowest discounted price
  await recalculateProductDiscountedPrice([result.productId]);
  await RagIndexing.reindexProductSafe(result.productId);

  return result;
};

const changeActiveStatusVariantByIdFromDB = async (
  variantId: string,
  activeStatus: boolean,
) => {
  const result = await prisma.productVariant.update({
    where: { id: variantId },
    data: { isActive: activeStatus },
  });

  // Only active variants count toward the product's lowest discounted price
  await recalculateProductDiscountedPrice([result.productId]);
  await RagIndexing.reindexProductSafe(result.productId);

  return result;
};

const softDeleteVariantByIdFromDB = async (variantId: string) => {
  const result = await prisma.productVariant.update({
    where: { id: variantId },
    data: { isDeleted: true },
  });

  // The deleted variant may have held the offer producing the product's minimum
  await recalculateProductDiscountedPrice([result.productId]);
  await RagIndexing.reindexProductSafe(result.productId);

  return result;
};

const deleteVariantByIdFromDB = async (variantId: string) => {
  const result = await prisma.productVariant.delete({
    where: { id: variantId },
  });

  // The deleted variant may have held the offer producing the product's minimum
  await recalculateProductDiscountedPrice([result.productId]);
  await RagIndexing.reindexProductSafe(result.productId);

  return result;
};

export const VariantService = {
  addVariantIntoDB,
  getAllVariantsFromDB,
  getAllVariantsByProductIdFromDB,
  getSingleVariantByIdFromDB,
  updateVariantByIdIntoDB,
  changeActiveStatusVariantByIdFromDB,
  deleteVariantByIdFromDB,
  softDeleteVariantByIdFromDB,
};
