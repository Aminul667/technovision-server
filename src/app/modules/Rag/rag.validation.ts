import { z } from "zod";

// The client sends the conversation each turn. Limits keep a single request's
// token cost bounded no matter what is posted.
const chatValidationSchema = z.object({
  body: z.object({
    messages: z
      .array(
        z.object({
          role: z.enum(["user", "assistant"]),
          content: z.string().trim().min(1).max(2000),
        }),
      )
      .min(1)
      .max(20)
      .refine((messages) => messages.at(-1)?.role === "user", {
        message: "The last message must be from the user",
      }),
  }),
});

const reindexValidationSchema = z.object({
  body: z
    .object({
      force: z.boolean().optional(),
    })
    .optional()
    .default({}),
});

export const RagValidation = {
  chatValidationSchema,
  reindexValidationSchema,
};
