import httpStatus from "http-status";
import { Prisma, Product, Status } from "../../../../generated/prisma/client";
import ApiError from "../../error/ApiErrors";
import { generateSlug } from "../../../helpers/utils";
import { zodToPrisma } from "../../../helpers/zPrismaUtils";
import { prisma } from "../../../lib/prisma";
import { IQueryParams } from "../../interfaces/query.interface";
import { QueryBuilder } from "../../utils/QueryBuilder";
import {
  productFilterableFields,
  productListRelationFields,
  productNumericSearchableFields,
  productSearchableFields,
} from "./product.constant";
import { TProduct } from "./product.interface";
import { mapVariantWithOffer } from "../Variant/variant.utils";
import { RagIndexing } from "../Rag/rag.indexing";

const addProductIntoDB = async (payload: TProduct) => {
  const slug = generateSlug(payload.title);

  const duplicate = await prisma.product.findFirst({
    where: { slug, isDeleted: false },
    select: { id: true },
  });

  if (duplicate) {
    throw new ApiError(
      httpStatus.CONFLICT,
      "A product with this title already exists",
    );
  }

  const result = await prisma.product.create({
    data: { ...zodToPrisma(payload), slug },
  });

  await RagIndexing.reindexProductSafe(result.id);

  return result;
};

const getAllProductsFromDB = async (query: IQueryParams, isAdmin = false) => {
  const { minPrice, maxPrice, ...restQuery } = query;

  const priceFilter: Prisma.ProductWhereInput = {};
  if (minPrice || maxPrice) {
    priceFilter.startingFromPrice = {
      ...(minPrice && { gte: Number(minPrice) }),
      ...(maxPrice && { lte: Number(maxPrice) }),
    };
  }

  const queryBuilder = new QueryBuilder<
    Product,
    Prisma.ProductWhereInput,
    Prisma.ProductInclude
  >(prisma.product, restQuery, {
    searchableFields: productSearchableFields,
    numericSearchableFields: productNumericSearchableFields,
    filterableFields: productFilterableFields,
    listRelationFields: productListRelationFields,
  });

  const result = await queryBuilder
    .search()
    .filter()
    .where({
      isDeleted: false,
      ...(!isAdmin && { status: Status.ACTIVE }),
      ...priceFilter,
    })
    .include({
      _count: {
        select: {
          variants: {
            where: { isDeleted: false, ...(!isAdmin && { isActive: true }) },
          },
        },
      },
      category: {
        select: {
          id: true,
          name: true,
          image: true,
          categoryType: true,
        },
      },
      brand: {
        select: {
          id: true,
          name: true,
          image: true,
        },
      },
      ...(isAdmin && {
        variants: {
          where: { isDeleted: false },
          select: {
            id: true,
            displayId: true,
            sku: true,
            model: true,
            colorName: true,
            colorCode: true,
            condition: true,
            stock: true,
            price: true,
            isActive: true,
          },
        },
      }),
    })
    .paginate()
    .sort()
    .fields()
    .execute();

  const data = (
    result.data as (Product & { _count: { variants: number } })[]
  ).map(({ _count, ...product }) => ({
    ...product,
    variantCount: _count.variants,
  }));

  return { ...result, data };
};

// Headline numbers for the admin products page. Everything is computed from
// current data — there is no history table, so no "vs last period" deltas
// except products added in the last 30 days (from createdAt).
const getProductStatsForAdmin = async () => {
  const notDeleted = { isDeleted: false };
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [total, active, inactive, addedLast30Days, inventory] =
    await Promise.all([
      prisma.product.count({ where: notDeleted }),
      prisma.product.count({ where: { ...notDeleted, status: Status.ACTIVE } }),
      prisma.product.count({
        where: { ...notDeleted, status: Status.INACTIVE },
      }),
      prisma.product.count({
        where: { ...notDeleted, createdAt: { gte: thirtyDaysAgo } },
      }),
      // price × stock has to be summed in SQL (Prisma can't aggregate an
      // expression). Only non-deleted variants of non-deleted products.
      prisma.$queryRaw<{ value: number | null; units: bigint | null }[]>`
        SELECT
          COALESCE(SUM(v."price" * v."stock"), 0)::float AS "value",
          COALESCE(SUM(v."stock"), 0)::bigint AS "units"
        FROM "product_variants" v
        JOIN "products" p ON p."id" = v."productId"
        WHERE v."isDeleted" = false AND p."isDeleted" = false
      `,
    ]);

  return {
    total,
    active,
    inactive,
    addedLast30Days,
    inventoryValue: Number(inventory[0]?.value ?? 0),
    unitsInStock: Number(inventory[0]?.units ?? 0),
  };
};

const getProductByIdFromDBForAdmin = async (productId: string) => {
  const result = await prisma.product.findUnique({
    where: { id: productId },
    include: {
      category: true,
      brand: true,
    },
  });

  return result;
};

const getProductByIdFromDB = async (productId: string) => {
  const result = await prisma.product.findUnique({
    where: { id: productId, status: Status.ACTIVE, isDeleted: false },
    include: {
      category: {
        select: {
          id: true,
          name: true,
        },
      },
      brand: {
        select: {
          id: true,
          name: true,
        },
      },
      variants: {
        where: { isDeleted: false, isActive: true },
        select: {
          id: true,
          displayId: true,
          productId: true,
          model: true,
          colorName: true,
          colorCode: true,
          price: true,
          stock: true,
          ram: true,
          storage: true,
          processor: true,
          cpuCore: true,
          gpuCore: true,
          condition: true,
          others: true,
          screenSize: true,
          images: true,
          offerAssignment: {
            select: {
              startsAt: true,
              endsAt: true,
              offer: {
                select: {
                  id: true,
                  name: true,
                  type: true,
                  value: true,
                  isActive: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!result) return result;

  return {
    ...result,
    variants: result.variants.map(mapVariantWithOffer),
  };
};

const updateProductByIdIntoDB = async (
  productId: string,
  payload: TProduct,
) => {
  const slug = generateSlug(payload.title);

  const duplicate = await prisma.product.findFirst({
    where: { slug, isDeleted: false, id: { not: productId } },
    select: { id: true },
  });

  if (duplicate) {
    throw new ApiError(
      httpStatus.CONFLICT,
      "A product with this title already exists",
    );
  }

  const result = await prisma.product.update({
    where: {
      id: productId,
    },
    data: { ...zodToPrisma(payload), slug },
  });

  await RagIndexing.reindexProductSafe(result.id);

  return result;
};

const softDeleteProductByIdFromDB = async (productId: string) => {
  const result = await prisma.$transaction(async (tx) => {
    await tx.productVariant.updateMany({
      where: { productId },
      data: { isDeleted: true },
    });

    return tx.product.update({
      where: { id: productId },
      data: { isDeleted: true },
    });
  });

  // Removes the product's embedding (search also filters isDeleted live).
  await RagIndexing.reindexProductSafe(productId);

  return result;
};

const deleteProductByIdFromDB = async (productId: string) => {
  const result = await prisma.product.delete({
    where: { id: productId },
  });

  return result;
};

const toggleProductStatusInDB = async (productId: string) => {
  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productId },
    select: { status: true, _count: { select: { variants: true } } },
  });

  if (product.status === Status.INACTIVE && product._count.variants === 0) {
    throw new ApiError(
      httpStatus.BAD_REQUEST,
      "Cannot activate a product without any variants",
    );
  }

  const result = await prisma.product.update({
    where: { id: productId },
    data: {
      status:
        product.status === Status.ACTIVE ? Status.INACTIVE : Status.ACTIVE,
    },
  });

  return result;
};

const toggleNewArrivalInDB = async (productId: string) => {
  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productId },
    select: { isNewArrival: true },
  });

  const result = await prisma.product.update({
    where: { id: productId },
    data: { isNewArrival: !product.isNewArrival },
  });

  return result;
};

const toggleBestSellingInDB = async (productId: string) => {
  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productId },
    select: { isBestSelling: true },
  });

  const result = await prisma.product.update({
    where: { id: productId },
    data: { isBestSelling: !product.isBestSelling },
  });

  return result;
};

export const ProductService = {
  getProductStatsForAdmin,
  addProductIntoDB,
  getAllProductsFromDB,
  getProductByIdFromDBForAdmin,
  updateProductByIdIntoDB,
  softDeleteProductByIdFromDB,
  deleteProductByIdFromDB,
  toggleProductStatusInDB,
  toggleNewArrivalInDB,
  toggleBestSellingInDB,
  getProductByIdFromDB,
};
