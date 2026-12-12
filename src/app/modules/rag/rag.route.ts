import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import { createRateLimiter } from "../../middlewares/rateLimiter";
import validateRequest from "../../middlewares/validateRequest";
import { RagController } from "./rag.controller";
import { RagValidation } from "./rag.validation";

const router = express.Router();

// Each chat message costs OpenAI tokens, so it is limited per IP on top of the
// global limiter. In-memory, so the limit is per server instance.
const chatLimiter = createRateLimiter(
  60 * 1000,
  10,
  "You're sending messages too quickly. Please wait a moment and try again.",
);

// Public: the storefront shopping assistant.
router.post(
  "/chat",
  chatLimiter,
  validateRequest(RagValidation.chatValidationSchema),
  RagController.chat,
);

// Public: "You may also like" on the product page. Pure SQL, no AI call.
router.get("/similar/:productId", RagController.getSimilarProducts);

router.get("/stats", auth(UserRole.ADMIN), RagController.getStats);

// Body: { force?: boolean } — force re-embeds every product.
router.post(
  "/reindex",
  auth(UserRole.ADMIN),
  validateRequest(RagValidation.reindexValidationSchema),
  RagController.reindexProducts,
);

export const RagRoutes = router;
