import express from "express";
import auth, { UserRole } from "../../middlewares/auth";
import { createRateLimiter } from "../../middlewares/rateLimiter";
import validateRequest from "../../middlewares/validateRequest";
import { AdminInvitationController } from "./adminInvitation.controller";
import { AdminInvitationValidation } from "./adminInvitation.validation";

const router = express.Router();

// Soft throttle on the public endpoints. Tokens are 256-bit random values, so
// guessing isn't the real risk; this mainly caps password-hashing work. The
// limit is per IP and the Next.js server makes these calls on the invitee's
// behalf (so they share its IP), hence it isn't tighter.
const invitationLimiter = createRateLimiter(
  15 * 60 * 1000,
  60,
  "Too many attempts. Please try again later.",
);

// ---- Public: used by the /accept-invite page ----
router.get(
  "/verify",
  invitationLimiter,
  AdminInvitationController.verifyInvitation,
);

router.post(
  "/accept",
  invitationLimiter,
  validateRequest(AdminInvitationValidation.acceptInvitationSchema),
  AdminInvitationController.acceptInvitation,
);

// ---- Super admin only ----
router.get(
  "/",
  auth(UserRole.SUPER_ADMIN),
  AdminInvitationController.getInvitations,
);

router.post(
  "/",
  auth(UserRole.SUPER_ADMIN),
  validateRequest(AdminInvitationValidation.createInvitationSchema),
  AdminInvitationController.createInvitation,
);

router.post(
  "/:id/resend",
  auth(UserRole.SUPER_ADMIN),
  AdminInvitationController.resendInvitation,
);

router.delete(
  "/:id",
  auth(UserRole.SUPER_ADMIN),
  AdminInvitationController.revokeInvitation,
);

export const AdminInvitationRoutes = router;
