import z from "zod";
import {
  ALLOWED_MEDIA_TYPES,
  MAX_MEDIA_FILE_SIZE,
  MAX_MEDIA_FILES_PER_UPLOAD,
  MEDIA_KEY_PREFIX,
} from "../../../config/file.utils";

const allowedTypes = Object.keys(ALLOWED_MEDIA_TYPES);

const filesArray = <T extends z.ZodType>(item: T) =>
  z
    .array(item)
    .min(1, { message: "At least one image is required." })
    .max(MAX_MEDIA_FILES_PER_UPLOAD, {
      message: `Maximum ${MAX_MEDIA_FILES_PER_UPLOAD} images can be uploaded at a time.`,
    });

const keyPattern = new RegExp(`^${MEDIA_KEY_PREFIX}[a-z0-9-]+\\.[a-z0-9]+$`);

// Step 1: browser declares what it wants to upload; server returns presigned URLs.
const createUploadUrlsValidationSchema = z.object({
  body: z.object({
    files: filesArray(
      z.object({
        fileName: z
          .string()
          .trim()
          .min(1, { message: "File name is required." })
          .max(255, { message: "File name must be 255 characters or fewer." }),
        contentType: z.string().refine((type) => allowedTypes.includes(type), {
          message: "Only JPEG, PNG, WebP, GIF and AVIF images are allowed.",
        }),
        size: z
          .number()
          .int({ message: "File size must be a whole number of bytes." })
          .positive({ message: "File cannot be empty." })
          .max(MAX_MEDIA_FILE_SIZE, { message: "Each file must be under 5MB." }),
      }),
    ),
  }),
});

// Step 2: after uploading to R2, browser confirms the keys it was given.
const confirmUploadsValidationSchema = z.object({
  body: z.object({
    files: filesArray(
      z.object({
        key: z.string().regex(keyPattern, { message: "Invalid file key." }),
        fileName: z
          .string()
          .trim()
          .max(255, { message: "File name must be 255 characters or fewer." })
          .optional(),
      }),
    ),
  }),
});

export const MediaValidation = {
  createUploadUrlsValidationSchema,
  confirmUploadsValidationSchema,
};
