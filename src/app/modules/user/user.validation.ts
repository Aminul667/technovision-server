import z from "zod";
import { ALLOWED_USER_STATUSES } from "./user.constants";

const updateUserStatusSchema = z.object({
  body: z.object({
    status: z.enum(ALLOWED_USER_STATUSES, {
      message: `Status must be one of: ${ALLOWED_USER_STATUSES.join(", ")}.`,
    }),
    reason: z
      .string()
      .trim()
      .max(500, { message: "Reason must be 500 characters or fewer." })
      .optional(),
  }),
});

export const UserValidation = {
  updateUserStatusSchema,
};