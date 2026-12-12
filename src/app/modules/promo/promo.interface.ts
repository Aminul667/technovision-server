import z from "zod";
import { PromoValidation } from "./promo.validation";

export type TPromo = z.infer<
  typeof PromoValidation.createPromoValidationSchema
>["body"];

export type TUpdatePromo = z.infer<
  typeof PromoValidation.updatePromoValidationSchema
>["body"];

export type TFeaturePromo = z.infer<
  typeof PromoValidation.featurePromoValidationSchema
>["body"];
