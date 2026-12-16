import { afterEach, describe, expect, it, vi } from "vitest";
import { sendSmsOtpMessage } from "@/lib/sms";
import type { Subject } from "@/server/authz/policy";
import {
  assertProductPurchasable,
  getPurchaseAvailabilityIssue,
} from "@/server/functions/purchase-guard";

function makeCustomer(overrides: Partial<Subject> = {}): Subject {
  return {
    id: "user-1",
    role: "customer",
    emailVerified: false,
    phoneNumberVerified: true,
    ageVerified: false,
    accountStatus: "active",
    pharmacistLicenseVerified: false,
    ...overrides,
  };
}

describe("assertProductPurchasable", () => {
  const futureDate = new Date(Date.now() + 86_400_000 * 30);
  const pastDate = new Date(Date.now() - 86_400_000);

  it("blocks prescription medicine in cart/checkout without an approved prescription", () => {
    expect(() =>
      assertProductPurchasable({
        subject: makeCustomer({ ageVerified: true }),
        product: {
          id: "prod-med",
          name: "Amoxicillin",
          category: "medicine",
          storeId: null,
          priceCents: 15000,
          stockQty: 10,
          isActive: true,
        },
        store: null,
        medicine: {
          requiresPrescription: true,
          ageRestricted: false,
          expiryDate: futureDate,
        },
        food: null,
        prescription: null,
        quantity: 1,
        shippingCountry: "PH",
        now: new Date(),
      }),
    ).toThrow(/prescription/i);
  });

  it("blocks age-restricted and expired medicine, and inactive stores", () => {
    const issueAge = getPurchaseAvailabilityIssue({
      subject: makeCustomer({ ageVerified: false }),
      product: {
        id: "prod-age",
        name: "Adult Cough Syrup",
        category: "medicine",
        storeId: null,
        priceCents: 12000,
        stockQty: 5,
        isActive: true,
      },
      store: null,
      medicine: {
        requiresPrescription: false,
        ageRestricted: true,
        expiryDate: futureDate,
      },
      food: null,
      prescription: null,
      quantity: 1,
      shippingCountry: "PH",
      now: new Date(),
    });
    expect(issueAge).toBeTruthy();

    const issueExpired = getPurchaseAvailabilityIssue({
      subject: makeCustomer({ ageVerified: true }),
      product: {
        id: "prod-exp",
        name: "Expired Vitamin",
        category: "medicine",
        storeId: null,
        priceCents: 10000,
        stockQty: 5,
        isActive: true,
      },
      store: null,
      medicine: {
        requiresPrescription: false,
        ageRestricted: false,
        expiryDate: pastDate,
      },
      food: null,
      prescription: null,
      quantity: 1,
      shippingCountry: "PH",
      now: new Date(),
    });
    expect(issueExpired).toBeTruthy();

    const issueStore = getPurchaseAvailabilityIssue({
      subject: makeCustomer(),
      product: {
        id: "prod-store-hidden",
        name: "Pork Adobo",
        category: "food",
        storeId: "store-1",
        priceCents: 7500,
        stockQty: null,
        isActive: true,
      },
      store: { id: "store-1", isActive: false },
      medicine: null,
      food: {
        perishable: true,
        expiryDate: futureDate,
        shippingZones: ["PH"],
      },
      prescription: null,
      quantity: 1,
      shippingCountry: "PH",
      now: new Date(),
    });
    expect(issueStore).toMatch(/inactive/i);
  });

  it("allows valid food and approved prescription medicine purchases", () => {
    const valid = assertProductPurchasable({
      subject: makeCustomer({ ageVerified: true }),
      product: {
        id: "prod-med-ok",
        name: "Amoxicillin",
        category: "medicine",
        storeId: null,
        priceCents: 15000,
        stockQty: 4,
        isActive: true,
      },
      store: null,
      medicine: {
        requiresPrescription: true,
        ageRestricted: true,
        expiryDate: futureDate,
      },
      food: null,
      prescription: {
        id: "rx-1",
        userId: "user-1",
        status: "approved",
        expiresAt: futureDate,
      },
      quantity: 2,
      shippingCountry: "PH",
      now: new Date(),
    });
    expect(valid.prescriptionId).toBe("rx-1");
    expect(valid.hasTrackedStock).toBe(true);
  });
});

describe("sendSmsOtpMessage production guardrails", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("fails closed in production without calling fetch when unconfigured or using demo key", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TWILIO_ACCOUNT_SID", "");
    vi.stubEnv("TWILIO_AUTH_TOKEN", "");
    vi.stubEnv("TWILIO_FROM_NUMBER", "");
    vi.stubEnv("SEMAPHORE_API_KEY", "");
    vi.stubEnv("TEXTBELT_API_KEY", "");
    vi.stubEnv("SMS_DEV_TRANSPORT", "console");

    await expect(
      sendSmsOtpMessage({
        phoneNumber: "+639171234567",
        code: "123456",
        purpose: "signin",
      }),
    ).rejects.toThrow(/not configured/i);
    expect(fetchSpy).not.toHaveBeenCalled();

    vi.stubEnv("TEXTBELT_API_KEY", "textbelt");
    await expect(
      sendSmsOtpMessage({
        phoneNumber: "+639171234567",
        code: "123456",
        purpose: "signin",
      }),
    ).rejects.toThrow(/free demo key cannot be used in production/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
