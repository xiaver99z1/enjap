import { describe, expect, it } from "vitest";
import { AuthorizationError, assertAuthorized } from "../assert";
import { evaluatePolicy, type Subject } from "../policy";

function makeSubject(overrides: Partial<Subject> = {}): Subject {
  return {
    id: "user-1",
    role: "customer",
    accountStatus: "active",
    ageVerified: false,
    pharmacistLicenseVerified: false,
    mfaVerified: false,
    ...overrides,
  };
}

describe("ABAC Policy Engine", () => {
  describe("Unauthenticated & Account Status Gate", () => {
    it("allows public read of active catalog products", () => {
      const decision = evaluatePolicy(null, "read", {
        type: "product",
        isActive: true,
      });
      expect(decision.allowed).toBe(true);
    });

    it("denies unauthenticated read of inactive products or restricted metadata", () => {
      expect(
        evaluatePolicy(null, "read", { type: "product", isActive: false }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(null, "read", {
          type: "product",
          isActive: true,
          status: "restricted_metadata",
        }).allowed,
      ).toBe(false);
    });

    it("denies unauthenticated purchase and order creation", () => {
      expect(
        evaluatePolicy(null, "purchase", {
          type: "product",
          category: "office_supplies",
          stockQty: 5,
        }).allowed,
      ).toBe(false);
      expect(evaluatePolicy(null, "create", { type: "order" }).allowed).toBe(false);
    });

    it("denies suspended and pending_verification users from mutating or purchasing", () => {
      const suspended = makeSubject({ accountStatus: "suspended" });
      const pending = makeSubject({ accountStatus: "pending_verification" });

      expect(
        evaluatePolicy(suspended, "purchase", {
          type: "product",
          category: "office_supplies",
          stockQty: 10,
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(pending, "create", {
          type: "prescription",
          ownerId: pending.id,
        }).allowed,
      ).toBe(false);
    });
  });

  describe("Office Supplies & Food Purchasing", () => {
    it("allows active customer to purchase in-stock office supplies", () => {
      const customer = makeSubject();
      const decision = evaluatePolicy(customer, "purchase", {
        type: "product",
        category: "office_supplies",
        isActive: true,
        stockQty: 25,
      });
      expect(decision.allowed).toBe(true);
    });

    it("denies purchasing out-of-stock or inactive products", () => {
      const customer = makeSubject();
      expect(
        evaluatePolicy(customer, "purchase", {
          type: "product",
          category: "office_supplies",
          stockQty: 0,
        }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(customer, "purchase", {
          type: "product",
          category: "office_supplies",
          isActive: false,
          stockQty: 10,
        }).allowed,
      ).toBe(false);
    });

    it("denies purchasing expired food", () => {
      const customer = makeSubject();
      const decision = evaluatePolicy(
        customer,
        "purchase",
        {
          type: "product",
          category: "food",
          perishable: false,
          isExpired: true,
          stockQty: 5,
        },
        { shippingCountry: "PH" },
      );
      expect(decision.allowed).toBe(false);
    });

    it("enforces shippingCountry for perishable food", () => {
      const customer = makeSubject();
      expect(
        evaluatePolicy(
          customer,
          "purchase",
          {
            type: "product",
            category: "food",
            perishable: true,
            isExpired: false,
            stockQty: 5,
            supportedShippingCountries: ["PH", "SG"],
          },
          { shippingCountry: "PH" },
        ).allowed,
      ).toBe(true);

      expect(
        evaluatePolicy(
          customer,
          "purchase",
          {
            type: "product",
            category: "food",
            perishable: true,
            isExpired: false,
            stockQty: 5,
            supportedShippingCountries: ["PH", "SG"],
          },
          { shippingCountry: "JP" },
        ).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(customer, "purchase", {
          type: "product",
          category: "food",
          perishable: true,
          isExpired: false,
          stockQty: 5,
        }).allowed,
      ).toBe(false);
    });
  });

  describe("Medicine & Prescription Governance", () => {
    it("allows OTC non-expired non-age-restricted medicine purchase", () => {
      const customer = makeSubject({ ageVerified: false });
      expect(
        evaluatePolicy(customer, "purchase", {
          type: "product",
          category: "medicine",
          requiresPrescription: false,
          ageRestricted: false,
          isExpired: false,
          stockQty: 3,
        }).allowed,
      ).toBe(true);
    });

    it("denies expired medicine", () => {
      const customer = makeSubject({ ageVerified: true });
      expect(
        evaluatePolicy(customer, "purchase", {
          type: "product",
          category: "medicine",
          isExpired: true,
          stockQty: 3,
        }).allowed,
      ).toBe(false);
    });

    it("enforces ageVerified on age-restricted medicine", () => {
      const unverified = makeSubject({ ageVerified: false });
      const verified = makeSubject({ ageVerified: true });

      expect(
        evaluatePolicy(unverified, "purchase", {
          type: "product",
          category: "medicine",
          ageRestricted: true,
          stockQty: 3,
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(verified, "purchase", {
          type: "product",
          category: "medicine",
          ageRestricted: true,
          stockQty: 3,
        }).allowed,
      ).toBe(true);
    });

    it("enforces approved prescription ownership for Rx medicine", () => {
      const customer = makeSubject({ id: "buyer-1", ageVerified: true });

      expect(
        evaluatePolicy(customer, "purchase", {
          type: "product",
          category: "medicine",
          requiresPrescription: true,
          prescriptionApproved: false,
          stockQty: 2,
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(customer, "purchase", {
          type: "product",
          category: "medicine",
          requiresPrescription: true,
          prescriptionApproved: true,
          ownerId: "buyer-2",
          stockQty: 2,
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(customer, "purchase", {
          type: "product",
          category: "medicine",
          requiresPrescription: true,
          prescriptionApproved: true,
          ownerId: "buyer-1",
          stockQty: 2,
        }).allowed,
      ).toBe(true);
    });

    it("allows only license-verified pharmacists to approve prescriptions (not admins)", () => {
      const verifiedPharmacist = makeSubject({
        role: "pharmacist",
        pharmacistLicenseVerified: true,
      });
      const unverifiedPharmacist = makeSubject({
        role: "pharmacist",
        pharmacistLicenseVerified: false,
      });
      const admin = makeSubject({ role: "admin", mfaVerified: true });
      const customer = makeSubject({ role: "customer" });

      expect(
        evaluatePolicy(verifiedPharmacist, "approve_prescription", {
          type: "prescription",
          ownerId: "buyer-1",
        }).allowed,
      ).toBe(true);

      expect(
        evaluatePolicy(unverifiedPharmacist, "approve_prescription", {
          type: "prescription",
          ownerId: "buyer-1",
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(admin, "approve_prescription", {
          type: "prescription",
          ownerId: "buyer-1",
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(customer, "approve_prescription", {
          type: "prescription",
          ownerId: customer.id,
        }).allowed,
      ).toBe(false);
    });
  });

  describe("Catalog, Inventory, Orders & Refunds", () => {
    it("separates medicine catalog writes from food/office catalog writes", () => {
      const pharmacist = makeSubject({
        role: "pharmacist",
        pharmacistLicenseVerified: true,
      });
      const inventoryManager = makeSubject({ role: "inventory_manager" });
      const admin = makeSubject({ role: "admin" });

      expect(
        evaluatePolicy(pharmacist, "create", {
          type: "product",
          category: "medicine",
        }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(pharmacist, "create", {
          type: "product",
          category: "food",
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(inventoryManager, "create", {
          type: "product",
          category: "office_supplies",
        }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(inventoryManager, "create", {
          type: "product",
          category: "medicine",
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(admin, "update", {
          type: "product",
          category: "medicine",
        }).allowed,
      ).toBe(true);
    });

    it("restricts hard product deletion to MFA-verified admins with no order history", () => {
      const adminNoMfa = makeSubject({ role: "admin", mfaVerified: false });
      const adminMfa = makeSubject({ role: "admin", mfaVerified: true });
      const inventoryManager = makeSubject({ role: "inventory_manager" });

      expect(
        evaluatePolicy(adminNoMfa, "delete", {
          type: "product",
          hasOrderHistory: false,
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(adminMfa, "delete", {
          type: "product",
          hasOrderHistory: true,
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(adminMfa, "delete", {
          type: "product",
          hasOrderHistory: false,
        }).allowed,
      ).toBe(true);

      expect(
        evaluatePolicy(inventoryManager, "delete", {
          type: "product",
          status: "soft_archive",
        }).allowed,
      ).toBe(true);
    });

    it("enforces order read, fulfill, and refund rules", () => {
      const buyer = makeSubject({ id: "buyer-1" });
      const otherBuyer = makeSubject({ id: "buyer-2" });
      const inventoryManager = makeSubject({ role: "inventory_manager" });
      const support = makeSubject({ role: "support" });

      expect(
        evaluatePolicy(buyer, "read", { type: "order", ownerId: "buyer-1" }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(otherBuyer, "read", { type: "order", ownerId: "buyer-1" }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(support, "read", { type: "order", ownerId: "buyer-1" }).allowed,
      ).toBe(true);

      expect(
        evaluatePolicy(inventoryManager, "fulfill", {
          type: "order",
          requiresPrescription: true,
          prescriptionApproved: false,
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(inventoryManager, "fulfill", {
          type: "order",
          requiresPrescription: true,
          prescriptionApproved: true,
        }).allowed,
      ).toBe(true);

      expect(
        evaluatePolicy(support, "refund", { type: "order", ownerId: "buyer-1" }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(inventoryManager, "refund", {
          type: "order",
          ownerId: "buyer-1",
        }).allowed,
      ).toBe(false);
    });
  });

  describe("assertAuthorized helper", () => {
    it("throws 401 when unauthenticated and 403 when forbidden", () => {
      expect(() =>
        assertAuthorized(null, "create", { type: "order" }),
      ).toThrowError(AuthorizationError);

      try {
        assertAuthorized(null, "create", { type: "order" });
      } catch (err) {
        expect(err).toBeInstanceOf(AuthorizationError);
        expect((err as AuthorizationError).statusCode).toBe(401);
      }

      const customer = makeSubject();
      try {
        assertAuthorized(customer, "refund", { type: "order", ownerId: customer.id });
      } catch (err) {
        expect(err).toBeInstanceOf(AuthorizationError);
        expect((err as AuthorizationError).statusCode).toBe(403);
      }
    });
  });
});
