import z from "zod";
import { ProductValidation } from "./product.validation";

export type TProduct = z.infer<
  typeof ProductValidation.productValidationSchema
>["body"];
