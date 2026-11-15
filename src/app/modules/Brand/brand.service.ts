import { zodToPrisma } from "../../../helpers/zPrismaUtils";
import { prisma } from "../../../lib/prisma";
import ApiError from "../../error/ApiErrors";
import { TBrand, TReorderBrands } from "./brand.interface";
import httpStatus from "http-status";

const addBrandIntoDB = async (payload: TBrand) => {
  const result = await prisma.brand.create({
    data: zodToPrisma(payload),
  });

  return result;
};

const getAllBrandsFromDB = async () => {
  const result = await prisma.brand.findMany({
    where: { isDeleted: false },
    orderBy: [{ position: "asc" }, { createdAt: "desc" }],
  });
  return result;
};

const getBrandByIdFromDB = async (brandId: string) => {
  const result = await prisma.brand.findUnique({
    where: { id: brandId, isDeleted: false },
  });

  if (!result) {
    throw new ApiError(
      httpStatus.NOT_FOUND,
      "Brand not found with the provided ID",
    );
  }

  return result;
};

const updateBrandByIdIntoDB = async (brandId: string, payload: TBrand) => {
  const result = await prisma.brand.update({
    where: {
      id: brandId,
    },
    data: zodToPrisma(payload),
  });

  return result;
};

const deleteBrandByIdFromDB = async (brandId: string) => {
  const result = await prisma.brand.delete({
    where: { id: brandId },
  });

  return result;
};

const softDeleteBrandByIdFromDB = async (brandId: string) => {
  const result = await prisma.$transaction(async (tx) => {
    // Soft delete all variants of products under this brand
    await tx.productVariant.updateMany({
      where: { product: { brandId } },
      data: { isDeleted: true },
    });

    // Soft delete all products under this brand
    await tx.product.updateMany({
      where: { brandId },
      data: { isDeleted: true },
    });

    // Soft delete the brand itself
    const brand = await tx.brand.update({
      where: { id: brandId },
      data: { isDeleted: true },
    });

    return brand;
  });

  return result;
};

const reorderBrandsIntoDB = async (payload: TReorderBrands) => {
  const { orderedIds } = payload;

  const existingCount = await prisma.brand.count({
    where: { id: { in: orderedIds }, isDeleted: false },
  });

  if (existingCount !== orderedIds.length) {
    throw new ApiError(
      httpStatus.NOT_FOUND,
      "One or more brand IDs were not found",
    );
  }

  const result = await prisma.$transaction(
    orderedIds.map((id, index) =>
      prisma.brand.update({
        where: { id },
        data: { position: index + 1 },
      }),
    ),
  );

  return result;
};

export const BrandService = {
  addBrandIntoDB,
  getAllBrandsFromDB,
  reorderBrandsIntoDB,
  getBrandByIdFromDB,
  updateBrandByIdIntoDB,
  deleteBrandByIdFromDB,
  softDeleteBrandByIdFromDB,
};
