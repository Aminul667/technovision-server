import z from "zod";
import {
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
} from "./adminInvitation.constants";

const createInvitationSchema = z.object({
  body: z.object({
    // Trim/lower-case first, then validate the cleaned value.
    email: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.email("Enter a valid email address")),
    name: z.string().trim().max(100, "Name must be 100 characters or fewer").optional(),
  }),
});

const acceptInvitationSchema = z.object({
  body: z.object({
    token: z.string().min(1, "Invitation token is missing. Please use the link from your email."),
    name: z
      .string()
      .trim()
      .min(1, "Name is required")
      .max(100, "Name must be 100 characters or fewer"),
    password: z
      .string()
      .min(
        ADMIN_PASSWORD_MIN_LENGTH,
        `Password must be at least ${ADMIN_PASSWORD_MIN_LENGTH} characters`,
      )
      .max(
        ADMIN_PASSWORD_MAX_LENGTH,
        `Password must be ${ADMIN_PASSWORD_MAX_LENGTH} characters or fewer`,
      ),
  }),
});

export const AdminInvitationValidation = {
  createInvitationSchema,
  acceptInvitationSchema,
};
