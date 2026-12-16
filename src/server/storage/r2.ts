import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import crypto from "node:crypto";

interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
}

function getR2Config(): R2Config {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = process.env.R2_BUCKET_NAME?.trim();

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    throw new Error(
      "Cloudflare R2 storage is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, and R2_BUCKET_NAME.",
    );
  }

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
  };
}

function createR2Client(config: R2Config): S3Client {
  return new S3Client({
    region: "auto",
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
    forcePathStyle: true,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
}

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/i;

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

const VALID_PRODUCT_MEDIA_KEY_RE = /^products\/[a-z0-9-]+\.(png|jpg|webp)$/i;

/**
 * Resolves the browser-facing URL for a product photo backed by Cloudflare R2.
 */
export function buildProductMediaPath(key: string): string {
  return `/api/media/${key}`;
}

export function isValidProductMediaKey(key: string): boolean {
  return VALID_PRODUCT_MEDIA_KEY_RE.test(key);
}

/**
 * Decodes a validated raster image data URL and uploads it to Cloudflare R2.
 */
export async function uploadProductImageToR2(
  dataUrl: string,
  productSlug: string,
): Promise<{ key: string; url: string }> {
  const match = DATA_URL_RE.exec(dataUrl.trim());
  const rawMime = match?.[1];
  const base64Body = match?.[2];
  if (!rawMime || !base64Body) {
    throw new Error("Product image must be a base64-encoded PNG, JPEG, or WebP.");
  }

  const contentType = rawMime.toLowerCase();
  const ext = MIME_TO_EXT[contentType];
  if (!ext) {
    throw new Error("Unsupported product image format.");
  }

  const config = getR2Config();
  const client = createR2Client(config);

  const safeSlug = productSlug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const key = `products/${safeSlug || "item"}-${crypto.randomUUID()}.${ext}`;
  const body = Buffer.from(base64Body, "base64");

  await client.send(
    new PutObjectCommand({
      Bucket: config.bucketName,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: "public, max-age=31536000, immutable",
    }),
  );

  return {
    key,
    url: buildProductMediaPath(key),
  };
}

/**
 * Reads a stored product image stream directly from Cloudflare R2.
 */
export async function getProductImageFromR2(key: string): Promise<{
  bytes: Uint8Array;
  contentType: string;
} | null> {
  if (!isValidProductMediaKey(key)) {
    return null;
  }

  const config = getR2Config();
  const client = createR2Client(config);

  try {
    const response = await client.send(
      new GetObjectCommand({
        Bucket: config.bucketName,
        Key: key,
      }),
    );

    if (!response.Body) {
      return null;
    }

    const bytes = await response.Body.transformToByteArray();
    const contentType = response.ContentType || "image/webp";
    return { bytes, contentType };
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      (("name" in err && err.name === "NoSuchKey") ||
        ("$metadata" in err &&
          typeof err.$metadata === "object" &&
          err.$metadata !== null &&
          "httpStatusCode" in err.$metadata &&
          err.$metadata.httpStatusCode === 404))
    ) {
      return null;
    }
    throw err;
  }
}

/**
 * Deletes a previously stored product image object from Cloudflare R2.
 */
export async function deleteProductImageFromR2(
  key: string | null | undefined,
): Promise<void> {
  const trimmedKey = key?.trim();
  if (!trimmedKey) {
    return;
  }

  const config = getR2Config();
  const client = createR2Client(config);

  await client.send(
    new DeleteObjectCommand({
      Bucket: config.bucketName,
      Key: trimmedKey,
    }),
  );
}
