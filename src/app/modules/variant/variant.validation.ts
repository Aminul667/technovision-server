import z from "zod";
import { ProductCondition } from "../../../../generated/prisma/enums";
import { zFromPrismaEnum } from "../../../helpers/zPrismaUtils";

const createVariantValidationSchema = z.object({
  body: z.object({
    productId: z
      .string()
      .min(1, { message: "A product ID is required." }),
    sku: z.string().min(1, { message: "A variant SKU is required." }),
    model: z.string().min(1, { message: "A variant model is required." }),
    colorName: z.string().optional(),
    colorCode: z.string().optional(),
    price: z.number({ message: "A variant price is required." }).min(0, { message: "Price cannot be negative." }),
    stock: z.number({ message: "Stock must be a number." }).int({ message: "Stock must be a whole number." }).min(0, { message: "Stock cannot be negative." }),
    ram: z.string().optional(),
    storage: z.string().optional(),
    processor: z.string().optional(),
    cpuCore: z.string().optional(),
    gpuCore: z.string().optional(),
    screenSize: z.string().optional(),
    condition: zFromPrismaEnum(ProductCondition, "Condition"),
    others: z.record(z.string(), z.unknown()).optional(),
    images: z
      .array(z.string().url({ message: "Each image must be a valid URL." }))
      .min(1, { message: "At least one image is required." }),
  }),
});

const activeStatusValidationSchema = z.object({
  body: z.object({
    activeStatus: z.boolean({ message: "Active status is required." })
  })
})

const updateVariantValidationSchema = z.object({
  body: z.object({
    sku: z.string().min(1, { message: "A variant SKU is required." }).optional(),
    model: z.string().min(1, { message: "A variant model is required." }).optional(),
    colorName: z.string().optional(),
    colorCode: z.string().optional(),
    price: z.number({ message: "A variant price is required." }).min(0, { message: "Price cannot be negative." }).optional(),
    stock: z.number({ message: "Stock must be a number." }).int({ message: "Stock must be a whole number." }).min(0, { message: "Stock cannot be negative." }).optional(),
    ram: z.string().optional(),
    storage: z.string().optional(),
    processor: z.string().optional(),
    cpuCore: z.string().optional(),
    gpuCore: z.string().optional(),
    screenSize: z.string().optional(),
    condition: zFromPrismaEnum(ProductCondition, "Condition").optional(),
    others: z.record(z.string(), z.unknown()).optional(),
    images: z
      .array(z.string().url({ message: "Each image must be a valid URL." }))
      .min(1, { message: "At least one image is required." })
      .optional(),
  }),
});

export const VariantValidation = {
  createVariantValidationSchema,
  activeStatusValidationSchema,
  updateVariantValidationSchema,
};
