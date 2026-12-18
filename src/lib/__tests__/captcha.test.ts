import { describe, expect, it } from "vitest";
import {
  LOGIN_CAPTCHA_THRESHOLD,
  hashCaptchaAnswer,
  renderCaptchaSvgDataUrl,
} from "@/lib/captcha";
import { deliveryInfoSchema } from "@/lib/validation/profile";

describe("CAPTCHA & Delivery Setup", () => {
  it("sets login CAPTCHA threshold to 3 attempts and normalizes challenge answers case-insensitively", () => {
    expect(LOGIN_CAPTCHA_THRESHOLD).toBe(3);

    const secret = "test-secret-key-at-least-32-characters-long";
    const challengeId = "11111111-1111-4111-8111-111111111111";
    const hashUpper = hashCaptchaAnswer(challengeId, "AB2CD", secret);
    const hashLowerPadded = hashCaptchaAnswer(challengeId, "  ab2cd ", secret);
    const hashWrong = hashCaptchaAnswer(challengeId, "AB2CE", secret);

    expect(hashLowerPadded).toBe(hashUpper);
    expect(hashWrong).not.toBe(hashUpper);
  });

  it("renders a valid base64 SVG data URL without leaking plaintext as plain text HTML", () => {
    const dataUrl = renderCaptchaSvgDataUrl("K7M9P");
    expect(dataUrl.startsWith("data:image/svg+xml;base64,")).toBe(true);
    const decoded = Buffer.from(
      dataUrl.replace("data:image/svg+xml;base64,", ""),
      "base64",
    ).toString("utf8");
    expect(decoded).toContain("<svg");
    expect(decoded).toContain("</svg>");
  });

  it("normalizes optional mobile number alongside delivery address without requiring OTP", () => {
    const parsed = deliveryInfoSchema.parse({
      phoneNumber: "0917 123 4567",
      deliveryAddress: "123 Mabini St, Manila",
      deliveryNotes: "Yellow gate",
      latitude: 14.5995,
      longitude: 120.9842,
    });
    expect(parsed.phoneNumber).toBe("+639171234567");

    const blankPhone = deliveryInfoSchema.parse({
      phoneNumber: "",
      deliveryAddress: "123 Mabini St, Manila",
      deliveryNotes: null,
      latitude: null,
      longitude: null,
    });
    expect(blankPhone.phoneNumber).toBeNull();
  });
});
