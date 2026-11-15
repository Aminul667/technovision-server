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

export const AdminValidation = {
  categoryValidationSchema,
};
