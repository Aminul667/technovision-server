import z from "zod";
import { CategoryType } from "../../../../generated/prisma/enums";
import { zFromPrismaEnum } from "../../../helpers/zPrismaUtils";

const categoryValidationSchema = z.object({
  body: z.object({
    name: z.string().min(1, { message: "A category name is required." }),
    categoryType: zFromPrismaEnum(CategoryType, "Category type"),
    image: z.string().optional(),
  }),
});

const reorderCategoriesValidationSchema = z.object({
  body: z.object({
    orderedIds: z
      .array(z.string().uuid({ message: "Each ID must be a valid UUID." }))
      .min(1, { message: "At least one category ID is required." }),
  }),
});

export const CategoryValidation = {
  categoryValidationSchema,
  reorderCategoriesValidationSchema,
};
