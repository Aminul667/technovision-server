import { zodToPrisma } from "../../../helpers/zPrismaUtils";
import { prisma } from "../../../lib/prisma";
import ApiError from "../../error/ApiErrors";
import { TCategory, TReorderCategories } from "./category.interface";
import httpStatus from "http-status";

const addCategoryIntoDB = async (payload: TCategory) => {
  const result = await prisma.category.create({
    data: zodToPrisma(payload),
  });

  return result;
};

const getAllCategoriesFromDB = async () => {
  const result = await prisma.category.findMany(
    {where: {isDeleted: false},
    orderBy: [{ position: "asc" }, { createdAt: "desc" }]
  }
  );
  return result;
};

const getCategoryByIdFromDB = async (categoryId: string) => {
  const result = await prisma.category.findUnique({
    where: { id: categoryId, isDeleted: false },
  });

  if(!result) {
    throw new ApiError(httpStatus.NOT_FOUND, "Category not found with the provided ID");
  }

  return result;
};

const updateCategoryByIdIntoDB = async (
  categoryId: string,
  payload: TCategory
) => {
  const result = await prisma.category.update({
    where: {
      id: categoryId,
    },
    data: zodToPrisma(payload),
  });

  return result;
};

const deleteCategoryByIdFromDB = async (categoryId: string) => {
  const result = await prisma.category.delete({
    where: { id: categoryId },
  });

  return result;
};

const softDeleteCategoryByIdFromDB = async (categoryId: string) => {
  const result = await prisma.$transaction(async (tx) => {
    // Soft delete all variants of products under this category
    await tx.productVariant.updateMany({
      where: { product: { categoryId } },
      data: { isDeleted: true },
    });

    // Soft delete all products under this category
    await tx.product.updateMany({
      where: { categoryId },
      data: { isDeleted: true },
    });

    // Soft delete the category itself
    const category = await tx.category.update({
      where: { id: categoryId },
      data: { isDeleted: true },
    });

    return category;
  });

  return result;
};

const reorderCategoriesIntoDB = async (payload: TReorderCategories) => {
  const { orderedIds } = payload;

  const existingCount = await prisma.category.count({
    where: { id: { in: orderedIds }, isDeleted: false },
  });

  if (existingCount !== orderedIds.length) {
    throw new ApiError(
      httpStatus.NOT_FOUND,
      "One or more category IDs were not found",
    );
  }

  const result = await prisma.$transaction(
    orderedIds.map((id, index) =>
      prisma.category.update({
        where: { id },
        data: { position: index + 1 },
      }),
    ),
  );

  return result;
};

export const CategoryService = {
  addCategoryIntoDB,
  getAllCategoriesFromDB,
  reorderCategoriesIntoDB,
  getCategoryByIdFromDB,
  deleteCategoryByIdFromDB,
  softDeleteCategoryByIdFromDB,
  updateCategoryByIdIntoDB,
};
