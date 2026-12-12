import {
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import httpStatus from "http-status";
import config from "./env";
import AppError from "../errorHelper/AppError";

// R2 speaks the S3 API, so the AWS SDK is pointed at Cloudflare's endpoint.
// Nothing here talks to AWS.
let client: S3Client | null = null;

const getR2Config = () => {
  const { account_id, access_key_id, secret_access_key, bucket_name, public_url } =
    config.r2;

  if (!account_id || !access_key_id || !secret_access_key || !bucket_name || !public_url) {
    throw new AppError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "File storage is not configured",
    );
  }

  return { account_id, access_key_id, secret_access_key, bucket_name, public_url };
};

const getClient = () => {
  if (!client) {
    const { account_id, access_key_id, secret_access_key } = getR2Config();
    client = new S3Client({
      region: "auto",
      // https://<account>.r2.cloudflarestorage.com/<bucket>/<key>
      forcePathStyle: true,
      endpoint: `https://${account_id}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: access_key_id,
        secretAccessKey: secret_access_key,
      },
      // Newer SDKs add CRC32 checksums to every request by default; for
      // presigned browser PUTs that checksum can't match, so only send one
      // when an operation strictly requires it.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }
  return client;
};

export const getPublicUrl = (key: string) => `${getR2Config().public_url}/${key}`;

/**
 * Presigned PUT URL for a single object. Content-Type and Content-Length are
 * part of the signature, so the browser must upload exactly the type and size
 * it declared or R2 rejects the request.
 */
export const createPresignedUploadUrl = async (
  key: string,
  contentType: string,
  size: number,
  expiresIn = 300,
) => {
  const { bucket_name } = getR2Config();

  return getSignedUrl(
    getClient(),
    new PutObjectCommand({
      Bucket: bucket_name,
      Key: key,
      ContentType: contentType,
      ContentLength: size,
    }),
    {
      expiresIn,
      signableHeaders: new Set(["content-type", "content-length"]),
    },
  );
};

/** Returns the stored object's metadata, or null when it does not exist. */
export const headR2Object = async (key: string) => {
  const { bucket_name } = getR2Config();

  try {
    const res = await getClient().send(
      new HeadObjectCommand({ Bucket: bucket_name, Key: key }),
    );
    return { size: res.ContentLength ?? 0, contentType: res.ContentType ?? "" };
  } catch (error) {
    if (
      error instanceof S3ServiceException &&
      (error.name === "NotFound" || error.$metadata?.httpStatusCode === 404)
    ) {
      return null;
    }
    throw new AppError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "Failed to verify uploaded file",
    );
  }
};

/** Every object under `prefix` (paginated), with its upload time. */
export const listR2Objects = async (prefix: string) => {
  const { bucket_name } = getR2Config();
  const objects: { key: string; lastModified: Date | undefined }[] = [];
  let token: string | undefined;

  do {
    const res = await getClient().send(
      new ListObjectsV2Command({
        Bucket: bucket_name,
        Prefix: prefix,
        ContinuationToken: token,
      }),
    );
    for (const obj of res.Contents ?? []) {
      if (obj.Key) objects.push({ key: obj.Key, lastModified: obj.LastModified });
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);

  return objects;
};

/** Deleting a key that does not exist is a no-op in R2, not an error. */
export const deleteR2Object = async (key: string) => {
  const { bucket_name } = getR2Config();

  try {
    await getClient().send(
      new DeleteObjectCommand({ Bucket: bucket_name, Key: key }),
    );
  } catch {
    throw new AppError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "Failed to delete file from storage",
    );
  }
};
