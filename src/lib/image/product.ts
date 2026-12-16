import {
  cropSquareImageFile,
  type ProcessedSquareImageResult,
} from "@/lib/image/crop-square";
import {
  isSafeProductImageDataUrl,
  PRODUCT_IMAGE_LIMITS,
} from "@/lib/validation/product";

export type ProcessedProductImageResult = ProcessedSquareImageResult;

/**
 * Validates, center-crops 1:1, and compresses a product photo for mobile Foodpanda-style cards.
 */
export async function processProductImageFile(
  file: File,
): Promise<ProcessedSquareImageResult> {
  return await cropSquareImageFile(file, {
    pxSteps: PRODUCT_IMAGE_LIMITS.FALLBACK_PX_STEPS,
    maxRawBytes: PRODUCT_IMAGE_LIMITS.MAX_RAW_FILE_BYTES,
    isWithinLimit: isSafeProductImageDataUrl,
    oversizedErrorMessage:
      "Product photo could not be compressed small enough. Try another image.",
  });
}
