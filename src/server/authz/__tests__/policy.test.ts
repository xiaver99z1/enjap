import { describe, expect, it } from "vitest";
import { AuthorizationError, assertAuthorized } from "../assert";
import { evaluatePolicy, type Subject } from "../policy";

function makeSubject(overrides: Partial<Subject> = {}): Subject {
  return {
    id: "user-1",
    role: "customer",
    accountStatus: "active",
    emailVerified: true,
    ageVerified: false,
    pharmacistLicenseVerified: false,
    mfaVerified: false,
    ...overrides,
  };
}

describe("ABAC Policy Engine", () => {
  describe("Unauthenticated, Email Verification & Account Status Gate", () => {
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

    it("denies unverified-email users from purchasing, mutating, or reading privileged resources", () => {
      const unverifiedBuyer = makeSubject({ emailVerified: false });
      const unverifiedAdmin = makeSubject({ role: "admin", emailVerified: false });

      expect(
        evaluatePolicy(unverifiedBuyer, "purchase", {
          type: "product",
          category: "office_supplies",
          stockQty: 5,
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(unverifiedAdmin, "create", {
          type: "product",
          category: "office_supplies",
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(unverifiedBuyer, "read", {
          type: "order",
          ownerId: unverifiedBuyer.id,
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(unverifiedBuyer, "read", {
          type: "user",
          id: unverifiedBuyer.id,
        }).allowed,
      ).toBe(true);
    });

    it("denies suspended and pending_verification users from mutating, purchasing, or privileged reads", () => {
      const suspendedCustomer = makeSubject({ accountStatus: "suspended" });
      const pendingCustomer = makeSubject({ accountStatus: "pending_verification" });
      const suspendedAdmin = makeSubject({
        id: "admin-suspended",
        role: "admin",
        accountStatus: "suspended",
      });
      const suspendedSuperadmin = makeSubject({
        id: "sa-suspended",
        role: "superadmin",
        accountStatus: "suspended",
      });

      expect(
        evaluatePolicy(suspendedCustomer, "purchase", {
          type: "product",
          category: "office_supplies",
          stockQty: 10,
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(pendingCustomer, "create", {
          type: "prescription",
          ownerId: pendingCustomer.id,
        }).allowed,
      ).toBe(false);

      // Suspended privileged accounts must NOT read user directory, other users, orders, or restricted metadata
      expect(
        evaluatePolicy(suspendedAdmin, "read", {
          type: "user",
          id: "directory",
        }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(suspendedSuperadmin, "read", {
          type: "user",
          id: "other-user",
        }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(suspendedAdmin, "read", {
          type: "order",
          ownerId: "buyer-1",
        }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(suspendedAdmin, "read", {
          type: "product",
          isActive: true,
          status: "restricted_metadata",
        }).allowed,
      ).toBe(false);

      // Self basic profile read and public active catalog read remain allowed
      expect(
        evaluatePolicy(suspendedAdmin, "read", {
          type: "user",
          id: suspendedAdmin.id,
        }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(suspendedAdmin, "read", {
          type: "product",
          isActive: true,
        }).allowed,
      ).toBe(true);
    });
  });

  describe("Office Supplies & Food Purchasing", () => {
    it("allows active email-verified customer to purchase in-stock office supplies", () => {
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

    it("allows only license-verified pharmacists to approve prescriptions (denies admin & superadmin)", () => {
      const verifiedPharmacist = makeSubject({
        role: "pharmacist",
        pharmacistLicenseVerified: true,
      });
      const unverifiedPharmacist = makeSubject({
        role: "pharmacist",
        pharmacistLicenseVerified: false,
      });
      const admin = makeSubject({ role: "admin", mfaVerified: true });
      const superadmin = makeSubject({ role: "superadmin", mfaVerified: true });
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
        evaluatePolicy(superadmin, "approve_prescription", {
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

  describe("Superadmin & User Governance", () => {
    it("allows only superadmin to read user directory and assign ABAC roles/attributes", () => {
      const superadmin = makeSubject({ id: "sa-1", role: "superadmin" });
      const admin = makeSubject({ id: "admin-1", role: "admin" });
      const support = makeSubject({ id: "support-1", role: "support" });

      expect(
        evaluatePolicy(superadmin, "create", {
          type: "product",
          category: "medicine",
        }).allowed,
      ).toBe(true);

      // Superadmin can read directory and assign roles/ABAC attributes
      expect(
        evaluatePolicy(superadmin, "read", {
          type: "user",
          id: "directory",
        }).allowed,
      ).toBe(true);

      expect(
        evaluatePolicy(superadmin, "update", {
          type: "user",
          id: "staff-2",
          currentRole: "customer",
          targetRole: "admin",
        }).allowed,
      ).toBe(true);

      expect(
        evaluatePolicy(superadmin, "update", {
          type: "user",
          id: "pharm-1",
          currentRole: "customer",
          targetRole: "pharmacist",
        }).allowed,
      ).toBe(true);

      // Cannot escalate another account to superadmin
      expect(
        evaluatePolicy(superadmin, "update", {
          type: "user",
          id: "staff-2",
          currentRole: "customer",
          targetRole: "superadmin",
        }).allowed,
      ).toBe(false);

      // Cannot demote or modify self via governance endpoint
      expect(
        evaluatePolicy(superadmin, "update", {
          type: "user",
          id: "sa-1",
          currentRole: "superadmin",
          targetRole: "customer",
        }).allowed,
      ).toBe(false);

      // Admin and support are denied user directory read & user updates
      expect(
        evaluatePolicy(admin, "read", {
          type: "user",
          id: "directory",
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(support, "read", {
          type: "user",
          id: "cust-1",
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(admin, "update", {
          type: "user",
          id: "cust-1",
          currentRole: "customer",
          targetRole: "pharmacist",
        }).allowed,
      ).toBe(false);

      // Non-superadmin users can still read their own profile
      expect(
        evaluatePolicy(admin, "read", {
          type: "user",
          id: "admin-1",
        }).allowed,
      ).toBe(true);
    });

    it("allows active verified users to update their own self_profile only and blocks role escalation", () => {
      const customer = makeSubject({ id: "cust-1", role: "customer" });
      const superadmin = makeSubject({ id: "sa-1", role: "superadmin" });
      const unverified = makeSubject({ id: "cust-2", emailVerified: false });

      expect(
        evaluatePolicy(customer, "update", {
          type: "user",
          id: "cust-1",
          status: "self_profile",
        }).allowed,
      ).toBe(true);

      expect(
        evaluatePolicy(superadmin, "update", {
          type: "user",
          id: "sa-1",
          status: "self_profile",
        }).allowed,
      ).toBe(true);

      // Cannot target another user via self_profile
      expect(
        evaluatePolicy(customer, "update", {
          type: "user",
          id: "other-user",
          status: "self_profile",
        }).allowed,
      ).toBe(false);

      // Cannot piggyback role changes via self_profile
      expect(
        evaluatePolicy(customer, "update", {
          type: "user",
          id: "cust-1",
          status: "self_profile",
          targetRole: "admin",
        }).allowed,
      ).toBe(false);

      // Unverified email cannot mutate self_profile
      expect(
        evaluatePolicy(unverified, "update", {
          type: "user",
          id: "cust-2",
          status: "self_profile",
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

    it("restricts hard product deletion to MFA-verified admins/superadmins with no order history", () => {
      const adminNoMfa = makeSubject({ role: "admin", mfaVerified: false });
      const superadminMfa = makeSubject({ role: "superadmin", mfaVerified: true });
      const inventoryManager = makeSubject({ role: "inventory_manager" });

      expect(
        evaluatePolicy(adminNoMfa, "delete", {
          type: "product",
          hasOrderHistory: false,
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(superadminMfa, "delete", {
          type: "product",
          hasOrderHistory: true,
        }).allowed,
      ).toBe(false);

      expect(
        evaluatePolicy(superadminMfa, "delete", {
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

    it("allows public site_settings read and restricts site_settings update to active admin/superadmin", () => {
      const admin = makeSubject({ role: "admin" });
      const superadmin = makeSubject({ role: "superadmin" });
      const support = makeSubject({ role: "support" });
      const suspendedAdmin = makeSubject({ role: "admin", accountStatus: "suspended" });

      expect(
        evaluatePolicy(null, "read", { type: "site_settings", id: "default" }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(null, "update", { type: "site_settings", id: "default" }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(support, "update", { type: "site_settings", id: "default" }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(suspendedAdmin, "update", { type: "site_settings", id: "default" }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(admin, "update", { type: "site_settings", id: "default" }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(superadmin, "update", { type: "site_settings", id: "default" }).allowed,
      ).toBe(true);
    });

    it("enforces store ABAC read/write rules and allows null optional stock purchases", () => {
      const customer = makeSubject({ role: "customer" });
      const inventoryManager = makeSubject({ role: "inventory_manager" });

      expect(
        evaluatePolicy(null, "read", { type: "store", isActive: true }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(null, "read", { type: "store", isActive: false }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(customer, "create", { type: "store" }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(inventoryManager, "create", { type: "store" }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(inventoryManager, "update", { type: "store", id: "store-1" }).allowed,
      ).toBe(true);

      // Optional/untracked stockQty (null) allows purchase of eligible food item
      expect(
        evaluatePolicy(
          customer,
          "purchase",
          {
            type: "product",
            category: "food",
            isActive: true,
            stockQty: null,
            perishable: true,
          },
          { shippingCountry: "PH" },
        ).allowed,
      ).toBe(true);
    });

    it("permits mobile OTP verified customers for cart and orders while requiring email verification for staff", () => {
      const mobileCustomer = makeSubject({
        role: "customer",
        emailVerified: false,
        phoneNumberVerified: true,
      });
      const mobileAdminNoEmail = makeSubject({
        role: "admin",
        emailVerified: false,
        phoneNumberVerified: true,
      });

      expect(
        evaluatePolicy(mobileCustomer, "create", {
          type: "cart",
          ownerId: mobileCustomer.id,
        }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(mobileCustomer, "create", {
          type: "order",
          ownerId: mobileCustomer.id,
        }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(mobileAdminNoEmail, "create", {
          type: "product",
          category: "food",
        }).allowed,
      ).toBe(false);
    });
  });

  describe("Rider Delivery & Staff Provisioning Governance", () => {
    it("allows superadmin to create riders and staff, but not another superadmin", () => {
      const superadmin = makeSubject({ id: "sa-1", role: "superadmin" });
      const admin = makeSubject({ id: "adm-1", role: "admin" });

      expect(
        evaluatePolicy(superadmin, "create", {
          type: "user",
          targetRole: "rider",
        }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(superadmin, "create", {
          type: "user",
          targetRole: "superadmin",
        }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(admin, "create", {
          type: "user",
          targetRole: "rider",
        }).allowed,
      ).toBe(false);
    });

    it("allows riders to read order queue and fulfill unassigned or own claimed orders only", () => {
      const riderA = makeSubject({ id: "rider-a", role: "rider" });
      const support = makeSubject({ id: "sup-1", role: "support" });
      const customer = makeSubject({ id: "cust-1", role: "customer" });

      expect(
        evaluatePolicy(riderA, "read", { type: "order", id: "delivery_queue" })
          .allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(support, "read", { type: "order", id: "delivery_queue" })
          .allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(
          makeSubject({ id: "inv-1", role: "inventory_manager" }),
          "fulfill",
          { type: "order", id: "delivery_queue" },
        ).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(riderA, "read", {
          type: "order",
          id: "ord-other",
          ownerId: "cust-1",
          riderId: "rider-b",
        }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(riderA, "read", {
          type: "order",
          id: "ord-unassigned",
          ownerId: "cust-1",
        }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(riderA, "read", {
          type: "order",
          id: "ord-mine",
          ownerId: "cust-1",
          riderId: "rider-a",
        }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(riderA, "fulfill", { type: "order", id: "ord-1" }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(riderA, "fulfill", {
          type: "order",
          id: "ord-1",
          ownerId: "rider-a",
        }).allowed,
      ).toBe(true);
      expect(
        evaluatePolicy(riderA, "fulfill", {
          type: "order",
          id: "ord-1",
          ownerId: "rider-b",
        }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(riderA, "fulfill", {
          type: "order",
          id: "ord-orphan",
          status: "going_to_store",
        }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(riderA, "fulfill", {
          type: "order",
          id: "ord-rx-rejected",
          riderId: "rider-a",
          status: "going_to_store",
          requiresPrescription: true,
          prescriptionApproved: false,
        }).allowed,
      ).toBe(false);
      expect(
        evaluatePolicy(customer, "fulfill", { type: "order", id: "ord-1" })
          .allowed,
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
