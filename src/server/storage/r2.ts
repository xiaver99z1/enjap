import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import crypto from "node:crypto";

interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicBaseUrl: string;
}

function getR2Config(): R2Config {
  const accountId = process.env.R2_ACCOUNT_ID?.trim();
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucketName = process.env.R2_BUCKET_NAME?.trim();
  const publicBaseUrlRaw = process.env.R2_PUBLIC_URL?.trim();

  if (
    !accountId ||
    !accessKeyId ||
    !secretAccessKey ||
    !bucketName ||
    !publicBaseUrlRaw
  ) {
    throw new Error(
      "Cloudflare R2 storage is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, and R2_PUBLIC_URL.",
    );
  }

  let publicUrl: URL;
  try {
    publicUrl = new URL(publicBaseUrlRaw);
  } catch {
    throw new Error("R2_PUBLIC_URL must be a valid URL.");
  }

  if (publicUrl.protocol !== "https:" && publicUrl.protocol !== "http:") {
    throw new Error("R2_PUBLIC_URL must use https:// or http://.");
  }

  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    publicBaseUrl: publicUrl.origin + publicUrl.pathname.replace(/\/+$/, ""),
  };
}

function createR2Client(config: R2Config): S3Client {
  return new S3Client({
    region: "auto",
    endpoint: `https://${config.accountId}.r2.cloudflarestorage.com`,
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
    url: `${config.publicBaseUrl}/${key}`,
  };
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
