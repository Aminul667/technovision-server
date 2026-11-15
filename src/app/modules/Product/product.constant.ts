import { Prisma } from "../../../../generated/prisma/client";

export const productSearchableFields = [
  "title",
  "slug",
  "variants.sku",
  "variants.model",
  "variants.ram",
  "variants.storage",
  "variants.processor",
  "variants.screenSize",
  "category.name",
  "brand.name",
];

export const productNumericSearchableFields = [
  "displayId",
  "variants.displayId",
];

export const productFilterableFields = [
  "categoryId",
  "brandId",
  "isNewArrival",
  "isBestSelling",
  "variants.ram",
  "variants.storage",
  "variants.processor",
  "variants.screenSize",
  "variants.colorName",
  "brand.name",
  "category.name",
];

export const productListRelationFields = ["variants"];

export const productIncludeConfig: Partial<
  Record<
    keyof Prisma.ProductInclude,
    Prisma.ProductInclude[keyof Prisma.ProductInclude]
  >
> = {
//   _count: {
//     select: {
//       variants: true,
//     },
//   },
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
};
