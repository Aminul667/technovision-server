import express from "express";
import { MetaController } from "./meta.controller";
import validateRequest from "../../middlewares/validateRequest";
import { MetaValidation } from "./meta.validation";
import { createRateLimiter } from "../../middlewares/rateLimiter";

const router = express.Router();

router.get("/filter-options", MetaController.getFilterOptions);

// Unauthenticated and sends real email — strict limit to keep it from
// becoming a spam relay.
router.post(
  "/contact",
  createRateLimiter(15 * 60 * 1000, 5, "Too many messages sent, please try again later."),
  validateRequest(MetaValidation.contactFormSchema),
  MetaController.sendContactMessage,
);

export const MetaRoutes = router;
