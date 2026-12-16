import { z } from "zod";

/**
 * Canonical input field limits shared between TanStack Form (client) and server RPCs.
 * - Email max 254 chars: RFC 5321/5322 path limit.
 * - Password 8..128 chars: OWASP ASVS / NIST SP 800-63B & Better Auth scrypt range.
 */
export const FIELD_LIMITS = {
  NAME_MIN: 2,
  NAME_MAX: 100,
  EMAIL_MAX: 254,
  PASSWORD_MIN: 8,
  PASSWORD_MAX: 128,
  SETUP_TOKEN_MIN: 32,
  SETUP_TOKEN_MAX: 256,
} as const;

/**
 * Normalizes PH local (09XXXXXXXXX / 639XXXXXXXXX) and E.164 mobile numbers cleanly.
 */
export function normalizePhoneNumber(raw: string): string {
  const cleaned = raw.trim().replace(/[\s().-]/g, "");
  if (/^09\d{9}$/.test(cleaned)) {
    return `+63${cleaned.slice(1)}`;
  }
  if (/^639\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  return cleaned;
}

export const phoneNumberSchema = z
  .string()
  .trim()
  .transform(normalizePhoneNumber)
  .refine(
    (val) => /^\+[1-9]\d{7,14}$/.test(val),
    "Enter a valid mobile number (e.g., 09171234567 or +639171234567).",
  );

export const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit OTP code.");

export const fullNameSchema = z
  .string()
  .trim()
  .min(
    FIELD_LIMITS.NAME_MIN,
    `Full name must be at least ${FIELD_LIMITS.NAME_MIN} characters.`,
  )
  .max(
    FIELD_LIMITS.NAME_MAX,
    `Full name must be at most ${FIELD_LIMITS.NAME_MAX} characters.`,
  )
  .regex(
    /^[\p{L}\s'.-]+$/u,
    "Full name can only contain letters, spaces, hyphens, apostrophes, and periods (no numbers).",
  );

export const fullNameLiveSchema = z
  .string()
  .trim()
  .max(
    FIELD_LIMITS.NAME_MAX,
    `Full name must be at most ${FIELD_LIMITS.NAME_MAX} characters.`,
  )
  .refine(
    (val) => val.length === 0 || /^[\p{L}\s'.-]+$/u.test(val),
    "Full name can only contain letters, spaces, hyphens, apostrophes, and periods (no numbers).",
  );

export const emailMaxSchema = z
  .string()
  .trim()
  .max(
    FIELD_LIMITS.EMAIL_MAX,
    `Email must be at most ${FIELD_LIMITS.EMAIL_MAX} characters.`,
  );

export const passwordMaxSchema = z
  .string()
  .max(
    FIELD_LIMITS.PASSWORD_MAX,
    `Password must be at most ${FIELD_LIMITS.PASSWORD_MAX} characters.`,
  );

export const setupTokenMaxSchema = z
  .string()
  .trim()
  .max(
    FIELD_LIMITS.SETUP_TOKEN_MAX,
    `Setup token must be at most ${FIELD_LIMITS.SETUP_TOKEN_MAX} characters.`,
  );

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Email is required.")
  .max(
    FIELD_LIMITS.EMAIL_MAX,
    `Email must be at most ${FIELD_LIMITS.EMAIL_MAX} characters.`,
  )
  .pipe(z.string().email("Enter a valid email address."));

export const passwordSchema = z
  .string()
  .min(
    FIELD_LIMITS.PASSWORD_MIN,
    `Password must be at least ${FIELD_LIMITS.PASSWORD_MIN} characters.`,
  )
  .max(
    FIELD_LIMITS.PASSWORD_MAX,
    `Password must be at most ${FIELD_LIMITS.PASSWORD_MAX} characters.`,
  )
  .regex(/[A-Z]/, "Password must include at least one uppercase letter.")
  .regex(/[a-z]/, "Password must include at least one lowercase letter.")
  .regex(/[0-9]/, "Password must include at least one number.")
  .regex(
    /[^A-Za-z0-9]/,
    "Password must include at least one special character.",
  );

export const signInPasswordSchema = z
  .string()
  .min(1, "Password is required.")
  .max(
    FIELD_LIMITS.PASSWORD_MAX,
    `Password must be at most ${FIELD_LIMITS.PASSWORD_MAX} characters.`,
  );

export const setupTokenSchema = z
  .string()
  .trim()
  .min(
    FIELD_LIMITS.SETUP_TOKEN_MIN,
    `Setup token must be at least ${FIELD_LIMITS.SETUP_TOKEN_MIN} characters.`,
  )
  .max(
    FIELD_LIMITS.SETUP_TOKEN_MAX,
    `Setup token must be at most ${FIELD_LIMITS.SETUP_TOKEN_MAX} characters.`,
  );

export const signInFormSchema = z.object({
  email: emailSchema,
  password: signInPasswordSchema,
});

export const forgotPasswordFormSchema = z.object({
  email: emailSchema,
});

export const resetPasswordFormSchema = z
  .object({
    newPassword: passwordSchema,
    confirmNewPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    path: ["confirmNewPassword"],
    message: "Passwords do not match.",
  });

export function getPasswordFieldForAuthPath(
  path: string | undefined,
): "password" | "newPassword" | null {
  switch (path) {
    case "/sign-up/email":
      return "password";
    case "/reset-password":
    case "/change-password":
      return "newPassword";
    default:
      return null;
  }
}

export function validateServerPasswordComplexity(
  path: string | undefined,
  method: string | undefined,
  body: unknown,
): string | null {
  if (method && method.toUpperCase() !== "POST") {
    return null;
  }
  const fieldName = getPasswordFieldForAuthPath(path);
  if (!fieldName) {
    return null;
  }
  const candidate =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)[fieldName]
      : undefined;
  const parsed = passwordSchema.safeParse(candidate);
  if (parsed.success) {
    return null;
  }
  return (
    parsed.error.issues[0]?.message ??
    "Password does not meet complexity requirements."
  );
}

export const signUpFormSchema = z.object({
  name: fullNameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const bootstrapSuperadminSchema = z.object({
  name: fullNameSchema,
  email: emailSchema,
  password: passwordSchema,
  setupToken: setupTokenSchema,
});

export interface PasswordRequirementStatus {
  id: string;
  label: string;
  met: boolean;
}

export function evaluatePasswordRequirements(
  value: string,
): PasswordRequirementStatus[] {
  return [
    {
      id: "length",
      label: `${FIELD_LIMITS.PASSWORD_MIN}–${FIELD_LIMITS.PASSWORD_MAX} characters`,
      met:
        value.length >= FIELD_LIMITS.PASSWORD_MIN &&
        value.length <= FIELD_LIMITS.PASSWORD_MAX,
    },
    {
      id: "uppercase",
      label: "One uppercase letter (A–Z)",
      met: /[A-Z]/.test(value),
    },
    {
      id: "lowercase",
      label: "One lowercase letter (a–z)",
      met: /[a-z]/.test(value),
    },
    {
      id: "number",
      label: "One number (0–9)",
      met: /[0-9]/.test(value),
    },
    {
      id: "special",
      label: "One special character (!@#$...)",
      met: /[^A-Za-z0-9]/.test(value),
    },
  ];
}

export function extractFieldError(errors: ReadonlyArray<unknown>): string | null {
  for (const entry of errors) {
    if (typeof entry === "string" && entry.length > 0) {
      return entry;
    }
    if (
      entry &&
      typeof entry === "object" &&
      "message" in entry &&
      typeof entry.message === "string" &&
      entry.message.length > 0
    ) {
      return entry.message;
    }
  }
  return null;
}
