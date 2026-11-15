import { randomUUID } from "crypto";

export const MEDIA_KEY_PREFIX = "technovision/images/";

export const MAX_MEDIA_FILE_SIZE = 5 * 1024 * 1024; // 5MB
export const MAX_MEDIA_FILES_PER_UPLOAD = 5;

// Content-Type -> file extension. Anything not listed is rejected.
export const ALLOWED_MEDIA_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

const slugifyBaseName = (fileName: string) =>
  fileName
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

/**
 * Object key for a new upload. The server always picks the key (never the
 * browser) and derives the extension from the validated content type.
 */
export const buildMediaKey = (fileName: string, contentType: string) => {
  const ext = ALLOWED_MEDIA_TYPES[contentType];
  const base = slugifyBaseName(fileName) || "file";
  return `${MEDIA_KEY_PREFIX}${randomUUID()}-${base}.${ext}`;
};

/** "summer_sale-banner.png" -> "summer sale banner" */
export const altFromFileName = (fileName: string) =>
  fileName.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
