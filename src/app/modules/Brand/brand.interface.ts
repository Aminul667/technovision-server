import z from "zod";
import { BrandValidation } from "./brand.validation";

export type TBrand = z.infer<
  typeof BrandValidation.brandValidationSchema
>["body"];

export type TReorderBrands = z.infer<
  typeof BrandValidation.reorderBrandsValidationSchema
>["body"];
