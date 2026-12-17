import { z } from "zod";
import {
  emailSchema,
  fullNameSchema,
  passwordSchema,
  phoneNumberSchema,
} from "@/lib/validation/auth";

export const ASSIGNABLE_ROLES = [
  "customer",
  "rider",
  "pharmacist",
  "inventory_manager",
  "support",
  "admin",
] as const;

export const STAFF_CREATE_ROLES = [
  "rider",
  "admin",
  "support",
  "inventory_manager",
] as const;

export const ACCOUNT_STATUSES = [
  "active",
  "suspended",
  "pending_verification",
] as const;

export const USER_GOVERNANCE_LIMITS = {
  USER_ID_MAX: 128,
  LICENSE_ID_MIN: 3,
  LICENSE_ID_MAX: 120,
} as const;

export const createStaffFormSchema = z.object({
  name: fullNameSchema,
  email: emailSchema,
  phoneNumber: z
    .string()
    .trim()
    .refine(
      (val) => val.length === 0 || phoneNumberSchema.safeParse(val).success,
      "Enter a valid mobile number (e.g., 09171234567 or +639171234567).",
    ),
  password: passwordSchema,
  role: z.enum(STAFF_CREATE_ROLES),
});

export const createStaffUserSchema = z.object({
  name: fullNameSchema,
  email: emailSchema,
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
  password: passwordSchema,
  role: z.enum(STAFF_CREATE_ROLES),
});

export const updateUserGovernanceSchema = z
  .object({
    userId: z.string().trim().min(1).max(USER_GOVERNANCE_LIMITS.USER_ID_MAX),
    role: z.enum(ASSIGNABLE_ROLES).optional(),
    accountStatus: z.enum(ACCOUNT_STATUSES).optional(),
    ageVerified: z.boolean().optional(),
    pharmacistLicenseId: z
      .string()
      .trim()
      .max(USER_GOVERNANCE_LIMITS.LICENSE_ID_MAX)
      .refine(
        (val) => val.length === 0 || val.length >= USER_GOVERNANCE_LIMITS.LICENSE_ID_MIN,
        `License ID must be at least ${USER_GOVERNANCE_LIMITS.LICENSE_ID_MIN} characters when provided.`,
      )
      .nullable()
      .optional(),
    pharmacistLicenseVerified: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.role !== undefined ||
      value.accountStatus !== undefined ||
      value.ageVerified !== undefined ||
      value.pharmacistLicenseId !== undefined ||
      value.pharmacistLicenseVerified !== undefined,
    { message: "At least one governance field must be provided." },
  );

export const userRoleStatusFormSchema = z.object({
  role: z.enum(ASSIGNABLE_ROLES),
  accountStatus: z.enum(ACCOUNT_STATUSES),
});

export const userGovernanceFormSchema = z
  .object({
    role: z.enum(ASSIGNABLE_ROLES),
    accountStatus: z.enum(ACCOUNT_STATUSES),
    ageVerified: z.boolean(),
    pharmacistLicenseId: z
      .string()
      .trim()
      .max(USER_GOVERNANCE_LIMITS.LICENSE_ID_MAX)
      .refine(
        (val) =>
          val.length === 0 || val.length >= USER_GOVERNANCE_LIMITS.LICENSE_ID_MIN,
        `License ID must be at least ${USER_GOVERNANCE_LIMITS.LICENSE_ID_MIN} characters when provided.`,
      ),
    pharmacistLicenseVerified: z.boolean(),
  })
  .refine(
    (value) =>
      !value.pharmacistLicenseVerified || value.pharmacistLicenseId.length > 0,
    {
      message: "Enter a pharmacist license ID before verifying the license.",
      path: ["pharmacistLicenseId"],
    },
  );
