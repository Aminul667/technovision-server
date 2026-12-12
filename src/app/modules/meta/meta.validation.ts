import z from "zod";

const contactFormSchema = z.object({
  body: z.object({
    name: z
      .string()
      .trim()
      .min(1, { message: "Your name is required." })
      .max(100, { message: "Name must be 100 characters or fewer." }),
    email: z
      .string()
      .trim()
      .min(1, { message: "Your email is required." })
      .email({ message: "A valid email address is required." })
      .max(254, { message: "Email must be 254 characters or fewer." }),
    subject: z
      .string()
      .trim()
      .min(1, { message: "A subject is required." })
      .max(200, { message: "Subject must be 200 characters or fewer." }),
    message: z
      .string()
      .trim()
      .min(1, { message: "A message is required." })
      .max(5000, { message: "Message must be 5000 characters or fewer." }),
  }),
});

export const MetaValidation = {
  contactFormSchema,
};