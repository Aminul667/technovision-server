import httpStatus from "http-status";
import { prisma } from "../../../lib/prisma";
import ApiError from "../../error/ApiErrors";
import { TConfirmUploadFile, TUploadRequestFile } from "./media.interface";
import {
  createPresignedUploadUrl,
  deleteR2Object,
  getPublicUrl,
  headR2Object,
  listR2Objects,
} from "../../../config/r2.config";
import {
  ALLOWED_MEDIA_TYPES,
  altFromFileName,
  buildMediaKey,
  MAX_MEDIA_FILE_SIZE,
  MEDIA_KEY_PREFIX,
} from "../../../config/file.utils";

const UPLOAD_URL_TTL_SECONDS = 300;

// Objects older than this with no Media row are treated as abandoned uploads.
// Must be comfortably longer than the upload URL TTL plus the confirm step.
const ORPHAN_MIN_AGE_MS = 24 * 60 * 60 * 1000;

/** Best-effort cleanup; leftovers are caught by the daily orphan sweep. */
const discardObjects = async (keys: string[]) => {
  await Promise.allSettled(keys.map((key) => deleteR2Object(key)));
};

/** Step 1: one presigned PUT URL per file. Nothing is written to the DB yet. */
const createUploadUrls = async (files: TUploadRequestFile[]) => {
  return Promise.all(
    files.map(async (file) => {
      const key = buildMediaKey(file.fileName, file.contentType);
      const uploadUrl = await createPresignedUploadUrl(
        key,
        file.contentType,
        file.size,
        UPLOAD_URL_TTL_SECONDS,
      );

      return {
        key,
        uploadUrl,
        publicUrl: getPublicUrl(key),
        contentType: file.contentType,
        size: file.size,
        expiresIn: UPLOAD_URL_TTL_SECONDS,
      };
    }),
  );
};

/**
 * Step 2: the browser has PUT the files to R2. Every object is verified before
 * anything is recorded, and the batch is all-or-nothing: if any file is
 * missing or invalid, or the DB insert fails, every object in the batch is
 * removed from R2 so no unrecorded file is left behind.
 * The URL is built here from the key, never taken from the client.
 */
const confirmUploadsIntoDB = async (files: TConfirmUploadFile[]) => {
  const unique = [...new Map(files.map((f) => [f.key, f])).values()];
  const keys = unique.map((f) => f.key);

  // A key that is already recorded belongs to an existing Media row; never
  // touch (or delete) that object from this request.
  const existing = await prisma.media.findMany({
    where: { key: { in: keys } },
    select: { key: true },
  });
  if (existing.length > 0) {
    throw new ApiError(httpStatus.CONFLICT, "These files are already saved.");
  }

  const checks = await Promise.allSettled(
    unique.map(async (file) => {
      const head = await headR2Object(file.key);
      if (!head) return { ok: false as const, reason: "missing" };

      const contentType = (head.contentType.split(";")[0] ?? "").trim();
      if (head.size > MAX_MEDIA_FILE_SIZE || !ALLOWED_MEDIA_TYPES[contentType]) {
        return { ok: false as const, reason: "invalid" };
      }

      const alt = altFromFileName(
        file.fileName || (file.key.split("/").pop() ?? ""),
      );

      return {
        ok: true as const,
        row: {
          key: file.key,
          url: getPublicUrl(file.key),
          provider: "R2" as const,
          alt: alt || null,
          contentType,
          size: head.size,
        },
      };
    }),
  );

  const rows = [];
  let failure: string | null = null;
  for (const check of checks) {
    if (check.status === "rejected") {
      failure = "Failed to verify uploaded files. Please try again.";
    } else if (!check.value.ok) {
      failure ??=
        check.value.reason === "missing"
          ? "One or more files were not uploaded. Please try again."
          : "Uploaded file is not an allowed image or exceeds 5MB.";
    } else {
      rows.push(check.value.row);
    }
  }

  if (failure) {
    await discardObjects(keys);
    throw new ApiError(httpStatus.BAD_REQUEST, failure);
  }

  try {
    return await prisma.media.createManyAndReturn({ data: rows });
  } catch (error) {
    // A concurrent confirm (double click, retry) may have saved some of these
    // keys in the meantime; only discard objects that have no row.
    const saved = await prisma.media
      .findMany({ where: { key: { in: keys } }, select: { key: true } })
      .then((r) => new Set(r.map((m) => m.key)))
      .catch(() => null);
    if (saved) await discardObjects(keys.filter((k) => !saved.has(k)));
    throw error;
  }
};

const getAllMediaFromDB = async () => {
  const result = await prisma.media.findMany({
    orderBy: { createdAt: "desc" },
  });

  return result;
};

/**
 * Where a media URL is still used by live (not soft-deleted) records.
 * Order items are historical snapshots and intentionally not counted.
 */
const findMediaUsage = async (url: string) => {
  const [products, variants, brands, categories, promos] = await Promise.all([
    prisma.product.count({ where: { thumbnail: url, isDeleted: false } }),
    prisma.productVariant.count({
      where: { images: { has: url }, isDeleted: false },
    }),
    prisma.brand.count({ where: { image: url, isDeleted: false } }),
    prisma.category.count({ where: { image: url, isDeleted: false } }),
    prisma.promoBanner.count({ where: { icon: url } }),
  ]);

  return [
    [products, "product thumbnail"],
    [variants, "product variant"],
    [brands, "brand"],
    [categories, "category"],
    [promos, "promo banner"],
  ]
    .filter(([count]) => (count as number) > 0)
    .map(([count, label]) => `${count} ${label}${count === 1 ? "" : "s"}`);
};

const deleteMediaByIdFromDB = async (mediaId: string) => {
  const media = await prisma.media.findUnique({ where: { id: mediaId } });

  if (!media) {
    throw new ApiError(httpStatus.NOT_FOUND, "Media not found");
  }

  // Deleting an image that is still displayed somewhere would leave broken
  // images behind, so refuse until it is replaced there.
  const usage = await findMediaUsage(media.url);
  if (usage.length > 0) {
    throw new ApiError(
      httpStatus.CONFLICT,
      `This image is still used by ${usage.join(", ")}. Replace it there first.`,
    );
  }

  // File first, then row. If the file delete fails, the row stays and the
  // admin can retry. If the row delete fails after the file is gone, a retry
  // still works: deleting a missing R2 object is a no-op.
  // CLOUDINARY rows are leftovers from before the move to R2; Cloudinary is no
  // longer integrated, so only their database record is removed.
  if (media.provider === "R2") {
    await deleteR2Object(media.key);
  }

  await prisma.media.delete({ where: { id: mediaId } });

  return media;
};

/**
 * Daily safety net (cron): delete R2 objects under the media prefix that have
 * no Media row and are older than ORPHAN_MIN_AGE_MS: uploads whose confirm
 * step never happened (tab closed, network error). Recent objects are skipped
 * so an upload that is still being confirmed is never touched.
 */
const deleteOrphanedUploads = async () => {
  const objects = await listR2Objects(MEDIA_KEY_PREFIX);
  const cutoff = Date.now() - ORPHAN_MIN_AGE_MS;

  const candidates = objects.filter(
    (o) => o.lastModified && o.lastModified.getTime() < cutoff,
  );
  if (candidates.length === 0) {
    return { scanned: objects.length, deleted: 0 };
  }

  const known = new Set<string>();
  const BATCH = 500;
  for (let i = 0; i < candidates.length; i += BATCH) {
    const rows = await prisma.media.findMany({
      where: { key: { in: candidates.slice(i, i + BATCH).map((o) => o.key) } },
      select: { key: true },
    });
    rows.forEach((r) => known.add(r.key));
  }

  const orphans = candidates.filter((o) => !known.has(o.key)).map((o) => o.key);
  for (const key of orphans) {
    await deleteR2Object(key);
  }

  return { scanned: objects.length, deleted: orphans.length };
};

export const MediaService = {
  createUploadUrls,
  confirmUploadsIntoDB,
  getAllMediaFromDB,
  deleteMediaByIdFromDB,
  deleteOrphanedUploads,
};
