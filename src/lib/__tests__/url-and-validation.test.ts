import { describe, expect, it } from "vitest";
import { normalizeAppBaseUrl } from "../url";
import {
  FIELD_LIMITS,
  emailSchema,
  evaluatePasswordRequirements,
  fullNameSchema,
  passwordSchema,
  setupTokenSchema,
} from "../validation/auth";
import { userGovernanceFormSchema } from "../validation/users";

describe("normalizeAppBaseUrl", () => {
  it("adds https:// to bare production hostnames like enjap.vercel.app", () => {
    expect(normalizeAppBaseUrl("enjap.vercel.app")).toBe("https://enjap.vercel.app");
    expect(normalizeAppBaseUrl("https://enjap.vercel.app/")).toBe(
      "https://enjap.vercel.app",
    );
  });

  it("adds http:// to localhost and falls back to http://localhost:3000 when empty", () => {
    expect(normalizeAppBaseUrl("localhost:3000")).toBe("http://localhost:3000");
    expect(normalizeAppBaseUrl(undefined)).toBe("http://localhost:3000");
    expect(normalizeAppBaseUrl("   ")).toBe("http://localhost:3000");
  });
});

describe("Auth & Setup Field Validation Schemas", () => {
  it("enforces password complexity and 8..128 bounds", () => {
    expect(passwordSchema.safeParse("Ab1!xyz").success).toBe(false); // 7 chars
    expect(passwordSchema.safeParse("lowercase1!").success).toBe(false); // no uppercase
    expect(passwordSchema.safeParse("UPPERCASE1!").success).toBe(false); // no lowercase
    expect(passwordSchema.safeParse("NoNumber!!").success).toBe(false); // no digit
    expect(passwordSchema.safeParse("NoSpecial123").success).toBe(false); // no special

    const tooLong = `Aa1!${"x".repeat(FIELD_LIMITS.PASSWORD_MAX - 3)}`;
    expect(tooLong.length).toBe(129);
    expect(passwordSchema.safeParse(tooLong).success).toBe(false);

    expect(passwordSchema.safeParse("StrongP@ss1").success).toBe(true);

    const maxValid = `Aa1!${"x".repeat(FIELD_LIMITS.PASSWORD_MAX - 4)}`;
    expect(maxValid.length).toBe(128);
    expect(passwordSchema.safeParse(maxValid).success).toBe(true);
  });

  it("reports live password checklist requirements accurately", () => {
    const partial = evaluatePasswordRequirements("abc");
    expect(partial.find((r) => r.id === "lowercase")?.met).toBe(true);
    expect(partial.find((r) => r.id === "uppercase")?.met).toBe(false);

    const full = evaluatePasswordRequirements("ValidPass1!");
    expect(full.every((r) => r.met)).toBe(true);
  });

  it("enforces full name (2..100), email (<= 254), and setup token (32..256)", () => {
    expect(fullNameSchema.safeParse("A").success).toBe(false);
    expect(fullNameSchema.safeParse("A".repeat(101)).success).toBe(false);
    expect(fullNameSchema.parse("  Jane Doe  ")).toBe("Jane Doe");

    expect(emailSchema.parse("  User@Example.COM ")).toBe("user@example.com");
    expect(emailSchema.safeParse(`${"a".repeat(245)}@example.com`).success).toBe(false);

    expect(setupTokenSchema.safeParse("short-token").success).toBe(false);
    expect(setupTokenSchema.safeParse("x".repeat(257)).success).toBe(false);
    expect(setupTokenSchema.safeParse("x".repeat(32)).success).toBe(true);
  });

  it("requires a pharmacist license ID when marking pharmacistLicenseVerified true", () => {
    expect(
      userGovernanceFormSchema.safeParse({
        role: "pharmacist",
        accountStatus: "active",
        ageVerified: false,
        pharmacistLicenseId: "",
        pharmacistLicenseVerified: true,
      }).success,
    ).toBe(false);

    expect(
      userGovernanceFormSchema.safeParse({
        role: "pharmacist",
        accountStatus: "active",
        ageVerified: false,
        pharmacistLicenseId: "PRC-12345",
        pharmacistLicenseVerified: true,
      }).success,
    ).toBe(true);
  });
});
