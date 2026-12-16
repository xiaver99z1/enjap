import { z } from "zod";

export const PRODUCT_IMAGE_LIMITS = {
  OUTPUT_PX: 600,
  FALLBACK_PX_STEPS: [600, 480, 360] as const,
  MAX_RAW_FILE_BYTES: 10 * 1024 * 1024,
  MAX_DATA_URL_CHARS: 240_000,
} as const;

const SAFE_PRODUCT_IMAGE_DATA_URL_RE =
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/i;

/**
 * Validates that a product upload payload is a compressed raster image data URL within limits.
 */
export function isSafeProductImageDataUrl(raw: string): boolean {
  const value = raw.trim();
  if (!value || value.length > PRODUCT_IMAGE_LIMITS.MAX_DATA_URL_CHARS) {
    return false;
  }
  return SAFE_PRODUCT_IMAGE_DATA_URL_RE.test(value);
}

export const productImageDataUrlSchema = z
  .string()
  .trim()
  .refine(
    isSafeProductImageDataUrl,
    "Product photo must be a compressed PNG, JPG, or WebP image.",
  );

export const optionalStockQtySchema = z
  .number()
  .int("Stock quantity must be a whole number.")
  .nonnegative("Stock quantity cannot be negative.")
  .max(1_000_000, "Stock quantity is too large.")
  .nullable()
  .optional();
