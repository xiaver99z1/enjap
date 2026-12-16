import {
  cropSquareImageFile,
  type ProcessedSquareImageResult,
} from "@/lib/image/crop-square";
import { AVATAR_LIMITS, isSafeAvatarImage } from "@/lib/validation/profile";

export type ProcessedAvatarResult = ProcessedSquareImageResult;

/**
 * Validates, 1:1 center-crops, and resizes a selected File for user avatars.
 */
export async function processAvatarFile(
  file: File,
): Promise<ProcessedSquareImageResult> {
  return await cropSquareImageFile(file, {
    pxSteps: AVATAR_LIMITS.FALLBACK_PX_STEPS,
    maxRawBytes: AVATAR_LIMITS.MAX_RAW_FILE_BYTES,
    isWithinLimit: isSafeAvatarImage,
    oversizedErrorMessage:
      "Image could not be reduced enough for an avatar. Try a simpler image.",
  });
}
