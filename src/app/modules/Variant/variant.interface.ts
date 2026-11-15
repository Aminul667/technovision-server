import z from "zod";
import { VariantValidation } from "./variant.validation";

export type TVariant = z.infer<
  typeof VariantValidation.createVariantValidationSchema
>["body"];

export type TUpdateVariant = z.infer<
  typeof VariantValidation.updateVariantValidationSchema
>["body"];