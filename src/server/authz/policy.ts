export type Role =
  | "customer"
  | "rider"
  | "pharmacist"
  | "inventory_manager"
  | "support"
  | "admin"
  | "superadmin";

export type AccountStatus = "active" | "suspended" | "pending_verification";

export type ProductCategory = "medicine" | "office_supplies" | "food";

export type Action =
  | "read"
  | "create"
  | "update"
  | "delete"
  | "purchase"
  | "approve_prescription"
  | "fulfill"
  | "refund";

export type ResourceType =
  | "product"
  | "store"
  | "cart"
  | "order"
  | "prescription"
  | "inventory"
  | "user"
  | "site_settings";

export interface Subject {
  id: string;
  role: Role;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  phoneNumberVerified?: boolean;
  ageVerified: boolean;
  pharmacistLicenseVerified: boolean;
  mfaVerified?: boolean;
}

export interface Resource {
  type: ResourceType;
  id?: string;
  ownerId?: string;
  riderId?: string;
  currentRole?: Role;
  targetRole?: Role;
  category?: ProductCategory;
  requiresPrescription?: boolean;
  ageRestricted?: boolean;
  perishable?: boolean;
  isExpired?: boolean;
  isActive?: boolean;
  stockQty?: number | null;
  status?: string;
  prescriptionApproved?: boolean;
  hasOrderHistory?: boolean;
  supportedShippingCountries?: readonly string[];
}

export interface Environment {
  shippingCountry?: string;
  supportedPerishableCountries?: readonly string[];
  now?: Date;
}

export interface PolicyDecision {
  allowed: boolean;
  reason: string;
}

export const DEFAULT_PERISHABLE_COUNTRIES = ["PH", "US", "SG"] as const;

function allow(reason: string): PolicyDecision {
  return { allowed: true, reason };
}

function deny(reason: string): PolicyDecision {
  return { allowed: false, reason };
}

function isAdminOrSuperadmin(role: Role): boolean {
  return role === "admin" || role === "superadmin";
}

function isStaffCatalogReader(role: Role): boolean {
  return role === "pharmacist" || role === "inventory_manager" || isAdminOrSuperadmin(role);
}

function evaluatePurchaseRules(
  subject: Subject,
  resource: Resource,
  environment: Environment,
): PolicyDecision {
  if (resource.isActive === false) {
    return deny("Product is inactive and cannot be purchased.");
  }

  if (
    resource.stockQty !== undefined &&
    resource.stockQty !== null &&
    resource.stockQty <= 0
  ) {
    return deny("Product is out of stock.");
  }

  if (!resource.category) {
    return deny("Product category is required to evaluate purchase policy.");
  }

  switch (resource.category) {
    case "office_supplies":
      return allow("Active user permitted to purchase in-stock office supplies.");

    case "food": {
      if (resource.isExpired === true) {
        return deny("Expired food items cannot be purchased.");
      }
      if (resource.perishable === true) {
        const country = environment.shippingCountry?.trim().toUpperCase();
        if (!country) {
          return deny("Shipping country is required for perishable food items.");
        }
        const allowedCountries = (
          resource.supportedShippingCountries ??
          environment.supportedPerishableCountries ??
          DEFAULT_PERISHABLE_COUNTRIES
        ).map((c) => c.toUpperCase());
        if (!allowedCountries.includes(country)) {
          return deny(`Perishable shipping is not supported for country '${country}'.`);
        }
      }
      return allow("Active user permitted to purchase eligible food item.");
    }

    case "medicine": {
      if (resource.isExpired === true) {
        return deny("Expired medicine cannot be purchased.");
      }
      if (resource.ageRestricted === true && subject.ageVerified !== true) {
        return deny("Age verification is required to purchase age-restricted medicine.");
      }
      if (resource.requiresPrescription === true) {
        if (resource.prescriptionApproved !== true) {
          return deny("An approved, non-expired prescription is required for this medicine.");
        }
        if (resource.ownerId && resource.ownerId !== subject.id) {
          return deny("Prescription does not belong to the purchasing user.");
        }
      }
      return allow("Active user satisfied all medicine eligibility checks.");
    }
  }
}

function evaluateProductPolicy(
  subject: Subject | null,
  action: Action,
  resource: Resource,
): PolicyDecision {
  if (action === "read") {
    if (resource.isActive === false) {
      if (
        subject &&
        subject.emailVerified &&
        subject.accountStatus === "active" &&
        isStaffCatalogReader(subject.role)
      ) {
        return allow("Active catalog staff may read inactive products.");
      }
      return deny("Inactive products are not publicly readable.");
    }
    if (resource.status === "restricted_metadata") {
      if (
        subject &&
        subject.emailVerified &&
        subject.accountStatus === "active" &&
        isStaffCatalogReader(subject.role)
      ) {
        return allow("Active catalog staff may read restricted product metadata.");
      }
      return deny("Restricted product metadata is visible only to active authorized staff.");
    }
    return allow("Active catalog product is publicly readable.");
  }

  if (!subject) {
    return deny("Authentication required for product mutations.");
  }

  if (action === "create" || action === "update") {
    if (resource.category === "medicine") {
      if (
        (subject.role === "pharmacist" && subject.pharmacistLicenseVerified) ||
        isAdminOrSuperadmin(subject.role)
      ) {
        return allow("Verified pharmacist, admin, or superadmin may manage medicine catalog items.");
      }
      return deny("Only a verified pharmacist, admin, or superadmin may manage medicine products.");
    }
    if (resource.category === "office_supplies" || resource.category === "food") {
      if (subject.role === "inventory_manager" || isAdminOrSuperadmin(subject.role)) {
        return allow("Inventory manager, admin, or superadmin may manage office supplies and food.");
      }
      return deny("Only an inventory manager, admin, or superadmin may manage office supplies or food.");
    }
    return deny("Product category is required for catalog create/update.");
  }

  if (action === "delete") {
    if (resource.status === "soft_archive") {
      if (
        isAdminOrSuperadmin(subject.role) ||
        subject.role === "inventory_manager" ||
        (resource.category === "medicine" &&
          subject.role === "pharmacist" &&
          subject.pharmacistLicenseVerified)
      ) {
        return allow("Authorized staff may soft-archive products.");
      }
      return deny("Insufficient permissions to archive product.");
    }

    if (!isAdminOrSuperadmin(subject.role)) {
      return deny("Hard deletion is restricted to administrators.");
    }
    if (subject.mfaVerified !== true) {
      return deny("MFA verification is required for hard product deletion.");
    }
    if (resource.hasOrderHistory === true) {
      return deny("Products with existing order history cannot be hard-deleted.");
    }
    return allow("MFA-verified admin/superadmin may hard-delete product with no order history.");
  }

  return deny(`Unsupported product action '${action}'.`);
}

function evaluatePrescriptionPolicy(
  subject: Subject,
  action: Action,
  resource: Resource,
): PolicyDecision {
  if (action === "read") {
    if (
      resource.ownerId === subject.id ||
      (subject.role === "pharmacist" && subject.pharmacistLicenseVerified) ||
      isAdminOrSuperadmin(subject.role)
    ) {
      return allow("Prescription readable by owner, verified pharmacist, admin, or superadmin.");
    }
    return deny("Not authorized to view this prescription.");
  }

  if (action === "create") {
    if (!resource.ownerId || resource.ownerId === subject.id) {
      return allow("Authenticated active user may submit a prescription.");
    }
    return deny("Users may only submit prescriptions for their own account.");
  }

  if (action === "approve_prescription") {
    // Separation of duties: even admin/superadmin cannot approve medical prescriptions without pharmacist credentials.
    if (subject.role === "pharmacist" && subject.pharmacistLicenseVerified === true) {
      return allow("Verified pharmacist may approve or reject prescriptions.");
    }
    return deny("Only a license-verified pharmacist may approve or reject prescriptions.");
  }

  return deny(`Unsupported prescription action '${action}'.`);
}

function evaluateOrderPolicy(
  subject: Subject,
  action: Action,
  resource: Resource,
  environment: Environment,
): PolicyDecision {
  if (action === "read") {
    if (resource.id === "delivery_queue") {
      if (subject.role === "rider" || isAdminOrSuperadmin(subject.role)) {
        return allow("Delivery queue readable by rider, admin, or superadmin.");
      }
      return deny("Delivery queue is restricted to riders, admins, and superadmins.");
    }

    const isAssignedRider =
      subject.role === "rider" &&
      Boolean(resource.riderId) &&
      resource.riderId === subject.id;

    if (
      resource.ownerId === subject.id ||
      isAssignedRider ||
      subject.role === "support" ||
      subject.role === "pharmacist" ||
      subject.role === "inventory_manager" ||
      isAdminOrSuperadmin(subject.role)
    ) {
      return allow("Order readable by owner, assigned rider, or authorized operations staff.");
    }
    return deny("Not authorized to view this order.");
  }

  if (action === "create") {
    if (resource.ownerId && resource.ownerId !== subject.id) {
      return deny("Cannot create an order for another user.");
    }
    if (resource.category) {
      return evaluatePurchaseRules(subject, resource, environment);
    }
    return allow("Active user permitted to create order (line items checked individually).");
  }

  if (action === "fulfill") {
    if (resource.id === "delivery_queue") {
      if (subject.role === "rider" || isAdminOrSuperadmin(subject.role)) {
        return allow("Delivery queue fulfillment permitted for riders, admins, and superadmins.");
      }
      return deny("Only riders, admins, or superadmins may claim or update deliveries.");
    }

    const assigneeId = resource.riderId ?? resource.ownerId;
    const isStartedOrderWithoutAssignee =
      Boolean(resource.status) &&
      resource.status !== "pending" &&
      !assigneeId;
    const isEligibleRider =
      subject.role === "rider" &&
      !isStartedOrderWithoutAssignee &&
      (!assigneeId || assigneeId === subject.id);
    if (
      !isEligibleRider &&
      subject.role !== "inventory_manager" &&
      !isAdminOrSuperadmin(subject.role)
    ) {
      return deny("Only the assigned rider, inventory manager, admin, or superadmin may fulfill or deliver orders.");
    }
    if (resource.requiresPrescription === true && resource.prescriptionApproved !== true) {
      return deny("Orders with prescription medicine require pharmacist-approved prescriptions.");
    }
    return allow("Authorized staff or rider may fulfill eligible order.");
  }

  if (action === "refund") {
    if (subject.role === "support" || isAdminOrSuperadmin(subject.role)) {
      return allow("Support, admin, or superadmin may process order refunds.");
    }
    return deny("Only support, admin, or superadmin may issue order refunds.");
  }

  return deny(`Unsupported order action '${action}'.`);
}

function evaluateCartPolicy(
  subject: Subject,
  action: Action,
  resource: Resource,
): PolicyDecision {
  if (action === "read" || action === "create" || action === "update" || action === "delete") {
    if (resource.ownerId && resource.ownerId !== subject.id) {
      return deny("Cannot access another user's cart.");
    }
    return allow("User may manage their own cart.");
  }
  return deny(`Unsupported cart action '${action}'.`);
}

function evaluateInventoryPolicy(subject: Subject, action: Action): PolicyDecision {
  if (action === "read") {
    if (
      subject.role === "inventory_manager" ||
      subject.role === "pharmacist" ||
      isAdminOrSuperadmin(subject.role)
    ) {
      return allow("Authorized staff may read inventory.");
    }
    return deny("Inventory visibility is restricted to operations staff.");
  }
  if (action === "update") {
    if (subject.role === "inventory_manager" || isAdminOrSuperadmin(subject.role)) {
      return allow("Inventory manager, admin, or superadmin may update inventory.");
    }
    return deny("Only inventory manager, admin, or superadmin may update inventory.");
  }
  return deny(`Unsupported inventory action '${action}'.`);
}

function evaluateUserPolicy(
  subject: Subject,
  action: Action,
  resource: Resource,
): PolicyDecision {
  const targetId = resource.ownerId ?? resource.id;

  if (action === "read") {
    if (targetId === subject.id || subject.role === "superadmin") {
      return allow("User profile readable by self or superadmin.");
    }
    return deny("Only superadmin may read other users or the user directory.");
  }

  if (action === "create") {
    if (subject.role !== "superadmin") {
      return deny("Only superadmin may provision new staff or rider users.");
    }
    if (!resource.targetRole || resource.targetRole === "superadmin") {
      return deny("Cannot assign or provision superadmin via user management.");
    }
    return allow("Active superadmin may provision staff or rider accounts.");
  }

  if (action === "update") {
    if (
      resource.status === "self_profile" &&
      !resource.targetRole &&
      !resource.currentRole
    ) {
      if (targetId && targetId === subject.id) {
        return allow("Active email-verified user may update their own profile.");
      }
      return deny("Users may only update their own profile.");
    }

    if (resource.targetRole === "superadmin" || resource.currentRole === "superadmin") {
      return deny("Cannot assign or modify superadmin via user governance updates.");
    }

    if (subject.role !== "superadmin") {
      return deny("Only an active, email-verified superadmin may manage users and assign ABAC roles.");
    }

    if (targetId && targetId === subject.id) {
      return deny("Superadmin cannot self-demote or suspend the sole superadmin account.");
    }

    return allow("Active email-verified superadmin may assign user roles and ABAC attributes.");
  }

  return deny(`Unsupported user action '${action}'.`);
}

function evaluateStorePolicy(
  subject: Subject | null,
  action: Action,
  resource: Resource,
): PolicyDecision {
  if (action === "read") {
    if (resource.isActive === false) {
      if (
        subject &&
        subject.emailVerified &&
        subject.accountStatus === "active" &&
        (subject.role === "inventory_manager" || isAdminOrSuperadmin(subject.role))
      ) {
        return allow("Active catalog staff may read inactive stores.");
      }
      return deny("Inactive stores are not publicly readable.");
    }
    return allow("Active store is publicly readable.");
  }

  if (!subject) {
    return deny("Authentication required for store mutations.");
  }

  if (action === "create" || action === "update" || action === "delete") {
    if (subject.role === "inventory_manager" || isAdminOrSuperadmin(subject.role)) {
      return allow("Inventory manager, admin, or superadmin may manage stores.");
    }
    return deny("Only inventory manager, admin, or superadmin may manage stores.");
  }

  return deny(`Unsupported store action '${action}'.`);
}

function evaluateSiteSettingsPolicy(
  subject: Subject | null,
  action: Action,
): PolicyDecision {
  if (action === "read") {
    return allow("Public site branding settings are readable.");
  }
  if (!subject) {
    return deny("Authentication required.");
  }
  if (action === "update") {
    if (isAdminOrSuperadmin(subject.role)) {
      return allow("Active email-verified admin or superadmin may update site branding.");
    }
    return deny("Only an admin or superadmin may update site branding.");
  }
  return deny(`Unsupported site_settings action '${action}'.`);
}

/**
 * Centralized default-deny ABAC policy engine.
 * Evaluates Subject, Action, Resource, and Environment across all Enjap verticals.
 */
export function evaluatePolicy(
  subject: Subject | null,
  action: Action,
  resource: Resource,
  environment: Environment = {},
): PolicyDecision {
  // Public catalog read, active store read, and public site branding read are permitted without a session.
  if (resource.type === "product" && action === "read") {
    return evaluateProductPolicy(subject, action, resource);
  }
  if (resource.type === "store" && action === "read") {
    return evaluateStorePolicy(subject, action, resource);
  }
  if (resource.type === "site_settings" && action === "read") {
    return evaluateSiteSettingsPolicy(subject, action);
  }

  if (!subject) {
    return deny("Authentication required.");
  }

  const targetId = resource.ownerId ?? resource.id;
  const isSelfProfileRead =
    resource.type === "user" && action === "read" && targetId === subject.id;

  // Verification gate: verified email is always required for staff; customers may verify via email or mobile OTP.
  const hasVerifiedContact =
    subject.emailVerified === true ||
    (subject.role === "customer" && subject.phoneNumberVerified === true);

  if (!hasVerifiedContact) {
    if (isSelfProfileRead) {
      return allow("Unverified user may read their own basic profile.");
    }
    return deny("Email verification is required before performing this action.");
  }

  // Global account status gate: suspended/pending users cannot mutate, purchase, or read privileged resources.
  if (subject.accountStatus !== "active") {
    if (isSelfProfileRead) {
      return allow("Non-active user may read their own basic profile.");
    }
    return deny(`Account status '${subject.accountStatus}' cannot perform '${action}'.`);
  }

  if (action === "purchase" && resource.type === "product") {
    return evaluatePurchaseRules(subject, resource, environment);
  }

  switch (resource.type) {
    case "product":
      return evaluateProductPolicy(subject, action, resource);
    case "store":
      return evaluateStorePolicy(subject, action, resource);
    case "prescription":
      return evaluatePrescriptionPolicy(subject, action, resource);
    case "order":
      return evaluateOrderPolicy(subject, action, resource, environment);
    case "cart":
      return evaluateCartPolicy(subject, action, resource);
    case "inventory":
      return evaluateInventoryPolicy(subject, action);
    case "user":
      return evaluateUserPolicy(subject, action, resource);
    case "site_settings":
      return evaluateSiteSettingsPolicy(subject, action);
  }
}
