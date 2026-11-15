import z from "zod";

const colorValidationSchema = z.object({
  body: z.object({
    name: z.string().min(1, { message: "A color name is required." }),
    code: z.string().regex(/^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})$/, {
      message: "A color code must be a valid hex value, e.g. #FF0000.",
    }),
  }),
});

const updateColorValidationSchema = z.object({
  body: colorValidationSchema.shape.body.partial(),
});

export const ColorValidation = {
  colorValidationSchema,
  updateColorValidationSchema,
};