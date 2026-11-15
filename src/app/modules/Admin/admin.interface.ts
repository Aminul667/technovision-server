import z from "zod";
import { AdminValidation } from "./admin.validation";

export type TCategory = z.infer<
  typeof AdminValidation.categoryValidationSchema
>["body"];
