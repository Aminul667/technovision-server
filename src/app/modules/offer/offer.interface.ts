import z from "zod";
import { OfferValidation } from "./offer.validation";

export type TOffer = z.infer<
  typeof OfferValidation.createOfferValidationSchema
>["body"];

export type TUpdateOffer = z.infer<
  typeof OfferValidation.updateOfferValidationSchema
>["body"];

export type TAssignOffer = z.infer<
  typeof OfferValidation.assignOfferValidationSchema
>["body"];

export type TUnassignOffer = z.infer<
  typeof OfferValidation.unassignOfferValidationSchema
>["body"];
