import { describe, expect, it } from "vitest";
import { normalizeAppBaseUrl } from "../url";
import {
  FIELD_LIMITS,
  emailSchema,
  evaluatePasswordRequirements,
  forgotPasswordFormSchema,
  fullNameLiveSchema,
  fullNameSchema,
  otpCodeSchema,
  passwordSchema,
  phoneNumberSchema,
  resetPasswordFormSchema,
  setupTokenSchema,
  validateServerPasswordComplexity,
} from "../validation/auth";
import {
  DEFAULT_SITE_BRANDING,
  isSafeAssetSource,
  updateSiteBrandingSchema,
} from "../validation/branding";
import {
  isSafeProductImageDataUrl,
  optionalStockQtySchema,
} from "../validation/product";
import {
  buildGoogleMapsEmbedUrl,
  buildGoogleMapsSearchUrl,
  haversineDistanceKm,
  storeCreateSchema,
  storeUpdateSchema,
} from "../validation/stores";
import { deliveryInfoSchema } from "../validation/profile";
import {
  createStaffUserSchema,
  userGovernanceFormSchema,
} from "../validation/users";
import {
  AVATAR_LIMITS,
  isSafeAvatarImage,
  profileDraftSchema,
  profileUpdateSchema,
} from "../validation/profile";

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

  it("enforces full name (2..100, no numbers), email (<= 254), and setup token (32..256)", () => {
    expect(fullNameSchema.safeParse("A").success).toBe(false);
    expect(fullNameSchema.safeParse("A".repeat(101)).success).toBe(false);
    expect(fullNameSchema.safeParse("John 1asdasds").success).toBe(false);
    expect(fullNameSchema.safeParse("Jane@Doe").success).toBe(false);
    expect(fullNameLiveSchema.safeParse("John 1").success).toBe(false);
    expect(fullNameLiveSchema.safeParse("J").success).toBe(true);
    expect(fullNameSchema.parse("  Jane Doe  ")).toBe("Jane Doe");
    expect(fullNameSchema.parse("Dr. José O'Connor-Rizal")).toBe(
      "Dr. José O'Connor-Rizal",
    );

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

  it("validates site branding URLs and rejects unsafe schemes, SVG data URLs, or all-disabled slides", () => {
    expect(updateSiteBrandingSchema.safeParse(DEFAULT_SITE_BRANDING).success).toBe(true);
    expect(
      updateSiteBrandingSchema.safeParse({
        ...DEFAULT_SITE_BRANDING,
        promoSlides: DEFAULT_SITE_BRANDING.promoSlides.map((s) => ({
          ...s,
          enabled: false,
        })),
      }).success,
    ).toBe(false);
    expect(isSafeAssetSource("https://cdn.example.com/logo.png", "logo")).toBe(true);
    expect(isSafeAssetSource("data:image/png;base64,AAAA", "logo")).toBe(true);
    expect(isSafeAssetSource("javascript:alert(1)", "logo")).toBe(false);
    expect(isSafeAssetSource("data:image/svg+xml;base64,AAAA", "logo")).toBe(false);
    expect(isSafeAssetSource("//evil.example.com/x.png", "favicon")).toBe(false);
  });

  it("validates cropped profile avatars and password-confirmed profile updates", () => {
    expect(isSafeAvatarImage("data:image/webp;base64,AAAA")).toBe(true);
    expect(isSafeAvatarImage("data:image/png;base64,AAAA")).toBe(true);
    expect(isSafeAvatarImage("data:image/svg+xml;base64,AAAA")).toBe(false);
    expect(isSafeAvatarImage("https://example.com/avatar.png")).toBe(false);
    expect(
      isSafeAvatarImage(
        `data:image/webp;base64,${"A".repeat(AVATAR_LIMITS.MAX_DATA_URL_CHARS)}`,
      ),
    ).toBe(false);

    expect(
      profileDraftSchema.safeParse({
        name: "Jane Doe",
        image: null,
        newPassword: "",
        confirmNewPassword: "",
      }).success,
    ).toBe(true);

    expect(
      profileDraftSchema.safeParse({
        name: "Jane Doe 2",
        image: null,
        newPassword: "",
        confirmNewPassword: "",
      }).success,
    ).toBe(false);

    expect(
      profileUpdateSchema.safeParse({
        name: "Jane Doe",
        image: "data:image/webp;base64,AAAA",
        newPassword: "NewStrong1!Pass",
        confirmNewPassword: "Mismatch1!Pass",
        currentPassword: "OldStrong1!Pass",
      }).success,
    ).toBe(false);

    expect(
      profileUpdateSchema.safeParse({
        name: "Jane Doe",
        image: "data:image/webp;base64,AAAA",
        newPassword: "NewStrong1!Pass",
        confirmNewPassword: "NewStrong1!Pass",
        currentPassword: "OldStrong1!Pass",
      }).success,
    ).toBe(true);
  });

  it("validates forgot password email and matching reset password rules", () => {
    expect(forgotPasswordFormSchema.safeParse({ email: "bad-email" }).success).toBe(
      false,
    );
    expect(
      forgotPasswordFormSchema.parse({ email: "  Admin@Enjap.com " }),
    ).toEqual({ email: "admin@enjap.com" });

    expect(
      resetPasswordFormSchema.safeParse({
        newPassword: "NewStrong1!Pass",
        confirmNewPassword: "Different1!Pass",
      }).success,
    ).toBe(false);

    expect(
      resetPasswordFormSchema.safeParse({
        newPassword: "NewStrong1!Pass",
        confirmNewPassword: "NewStrong1!Pass",
      }).success,
    ).toBe(true);
  });

  it("enforces server-side password complexity on auth mutation endpoints", () => {
    expect(
      validateServerPasswordComplexity("/sign-up/email", "POST", {
        email: "user@example.com",
        password: "weakpassword",
      }),
    ).toBeTruthy();

    expect(
      validateServerPasswordComplexity("/reset-password", "POST", {
        token: "tok",
        newPassword: "NoSpecialChar123",
      }),
    ).toBeTruthy();

    expect(
      validateServerPasswordComplexity("/change-password", "POST", {
        currentPassword: "OldStrong1!Pass",
        newPassword: "StrongNew1!Pass",
      }),
    ).toBeNull();

    expect(
      validateServerPasswordComplexity("/sign-in/email", "POST", {
        email: "user@example.com",
        password: "any-existing-password",
      }),
    ).toBeNull();
  });

  it("validates store Google Maps URLs, optional product stock, and R2 image payloads", () => {
    expect(
      buildGoogleMapsSearchUrl("123 Mabini St, Manila", 14.5831, 120.9794),
    ).toBe("https://www.google.com/maps/search/?api=1&query=14.5831%2C120.9794");
    expect(buildGoogleMapsEmbedUrl("123 Mabini St, Manila", null, null)).toBe(
      "https://maps.google.com/maps?q=123%20Mabini%20St%2C%20Manila&z=15&output=embed",
    );

    expect(
      storeCreateSchema.safeParse({
        name: "Aling Nena Carenderia",
        address: "123 Mabini St, Manila",
        googleMapsUrl: "javascript:alert(1)",
      }).success,
    ).toBe(false);

    expect(
      storeCreateSchema.safeParse({
        name: "Aling Nena Carenderia",
        address: "123 Mabini St, Manila",
        latitude: 14.5831,
        longitude: 120.9794,
      }).success,
    ).toBe(true);

    expect(
      storeUpdateSchema.safeParse({
        storeId: "11111111-1111-4111-8111-111111111111",
        isActive: false,
      }).success,
    ).toBe(true);

    expect(
      storeUpdateSchema.safeParse({
        storeId: "11111111-1111-4111-8111-111111111111",
      }).success,
    ).toBe(false);

    expect(optionalStockQtySchema.safeParse(null).success).toBe(true);
    expect(optionalStockQtySchema.safeParse(undefined).success).toBe(true);
    expect(optionalStockQtySchema.safeParse(15).success).toBe(true);
    expect(optionalStockQtySchema.safeParse(-1).success).toBe(false);

    expect(isSafeProductImageDataUrl("data:image/webp;base64,AAAA")).toBe(true);
    expect(isSafeProductImageDataUrl("data:image/svg+xml;base64,AAAA")).toBe(
      false,
    );
  });

  it("normalizes PH mobile numbers, validates OTP/delivery info, and calculates store distance", () => {
    expect(phoneNumberSchema.parse("0917 123 4567")).toBe("+639171234567");
    expect(phoneNumberSchema.parse("+639171234567")).toBe("+639171234567");
    expect(phoneNumberSchema.safeParse("123").success).toBe(false);

    expect(otpCodeSchema.safeParse("123456").success).toBe(true);
    expect(otpCodeSchema.safeParse("12ab").success).toBe(false);

    expect(
      deliveryInfoSchema.safeParse({
        deliveryAddress: "123 Rizal Ave, Manila",
        deliveryNotes: "Yellow gate",
        latitude: 14.5995,
        longitude: 120.9842,
      }).success,
    ).toBe(true);

    // Distance from point to itself is 0, Manila to QC (~8-12 km)
    expect(haversineDistanceKm(14.5995, 120.9842, 14.5995, 120.9842)).toBe(0);
    const distKm = haversineDistanceKm(14.5995, 120.9842, 14.676, 121.0437);
    expect(distKm).toBeGreaterThan(8);
    expect(distKm).toBeLessThan(15);
  });

  it("allows blank/null optional mobile numbers across client and server passes in createStaffUserSchema", () => {
    const clientParsed = createStaffUserSchema.parse({
      name: "Juan Rider",
      email: "rider@enjap.ph",
      phoneNumber: "",
      password: "Password123!",
      role: "rider",
    });
    expect(clientParsed.phoneNumber).toBeNull();

    // Server second-pass validation receives `null` from client submit
    const serverParsed = createStaffUserSchema.parse(clientParsed);
    expect(serverParsed.phoneNumber).toBeNull();

    const withMobile = createStaffUserSchema.parse({
      name: "Maria Rider",
      email: "maria@enjap.ph",
      phoneNumber: "09171234567",
      password: "Password123!",
      role: "rider",
    });
    expect(withMobile.phoneNumber).toBe("+639171234567");
  });
});
