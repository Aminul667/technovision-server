import z from "zod";
import { CategoryValidation } from "./category.validation";

export type TCategory = z.infer<
  typeof CategoryValidation.categoryValidationSchema
>["body"];

export type TReorderCategories = z.infer<
  typeof CategoryValidation.reorderCategoriesValidationSchema
>["body"];
