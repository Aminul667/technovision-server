import z from "zod";
import { ColorValidation } from "./color.validation";

export type TColor = z.infer<
  typeof ColorValidation.colorValidationSchema
>["body"];

export type TUpdateColor = z.infer<
  typeof ColorValidation.updateColorValidationSchema
>["body"];