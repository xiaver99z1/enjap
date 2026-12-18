import { z } from "zod";
import {
  fullNameSchema,
  passwordSchema,
  phoneNumberSchema,
  signInPasswordSchema,
} from "@/lib/validation/auth";

export const AVATAR_LIMITS = {
  OUTPUT_PX: 256,
  FALLBACK_PX_STEPS: [256, 192, 128] as const,
  MAX_RAW_FILE_BYTES: 10 * 1024 * 1024,
  MAX_DATA_URL_CHARS: 140_000,
} as const;

export const ALLOWED_AVATAR_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;

const SAFE_AVATAR_DATA_URL_RE =
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/i;

/**
 * Validates that a profile avatar value is an encoded raster image data URL within size limits.
 */
export function isSafeAvatarImage(raw: string): boolean {
  const value = raw.trim();
  if (!value || value.length > AVATAR_LIMITS.MAX_DATA_URL_CHARS) {
    return false;
  }
  return SAFE_AVATAR_DATA_URL_RE.test(value);
}

export const avatarImageSchema = z
  .string()
  .trim()
  .refine(
    isSafeAvatarImage,
    "Avatar must be a valid cropped PNG, JPG, or WebP image within size limits.",
  )
  .nullable();

const profilePasswordFieldsShape = {
  name: fullNameSchema,
  image: avatarImageSchema,
  newPassword: z.string(),
  confirmNewPassword: z.string(),
};

function validateOptionalPasswordChange(
  data: { newPassword: string; confirmNewPassword: string },
  ctx: z.RefinementCtx,
): void {
  if (data.newPassword.length > 0) {
    const pwResult = passwordSchema.safeParse(data.newPassword);
    if (!pwResult.success) {
      for (const issue of pwResult.error.issues) {
        ctx.addIssue({
          code: "custom",
          path: ["newPassword"],
          message: issue.message,
        });
      }
    }
    if (data.newPassword !== data.confirmNewPassword) {
      ctx.addIssue({
        code: "custom",
        path: ["confirmNewPassword"],
        message: "New passwords do not match.",
      });
    }
  } else if (data.confirmNewPassword.length > 0) {
    ctx.addIssue({
      code: "custom",
      path: ["newPassword"],
      message: "Enter a new password first.",
    });
  }
}

export const profileDraftSchema = z
  .object(profilePasswordFieldsShape)
  .superRefine(validateOptionalPasswordChange);

export const profileUpdateSchema = z
  .object({
    ...profilePasswordFieldsShape,
    currentPassword: signInPasswordSchema.optional(),
  })
  .superRefine(validateOptionalPasswordChange);

export const deliveryInfoSchema = z.object({
  phoneNumber: z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => (val ?? "").trim())
    .refine(
      (val) => val.length === 0 || phoneNumberSchema.safeParse(val).success,
      "Enter a valid mobile number (e.g., 09171234567 or +639171234567).",
    )
    .transform((val) =>
      val.length === 0 ? null : phoneNumberSchema.parse(val),
    ),
  deliveryAddress: z
    .string()
    .trim()
    .max(300, "Delivery address must be at most 300 characters.")
    .nullable(),
  deliveryNotes: z
    .string()
    .trim()
    .max(300, "Delivery notes must be at most 300 characters.")
    .nullable(),
  latitude: z.number().finite().min(-90).max(90).nullable(),
  longitude: z.number().finite().min(-180).max(180).nullable(),
});

export type ProfileDraftInput = z.infer<typeof profileDraftSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type DeliveryInfoInput = z.infer<typeof deliveryInfoSchema>;
