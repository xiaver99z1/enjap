import { assertAuthorized } from "@/server/authz/assert";
import type { Subject } from "@/server/authz/policy";

export interface PurchaseProductRow {
  id: string;
  name: string;
  category: "medicine" | "office_supplies" | "food";
  storeId: string | null;
  priceCents: number;
  stockQty: number | null;
  isActive: boolean;
}

export interface PurchaseStoreRow {
  id: string;
  isActive: boolean;
}

export interface PurchaseMedicineRow {
  requiresPrescription: boolean;
  ageRestricted: boolean;
  expiryDate: Date;
}

export interface PurchaseFoodRow {
  perishable: boolean;
  expiryDate: Date;
  shippingZones: string[];
}

export interface PurchasePrescriptionRow {
  id: string;
  userId: string;
  status: string;
  expiresAt: Date | null;
}

export interface ValidatedPurchaseItem {
  productId: string;
  name: string;
  category: "medicine" | "office_supplies" | "food";
  quantity: number;
  unitPriceCents: number;
  hasTrackedStock: boolean;
  prescriptionId: string | null;
}

export interface PurchaseCheckInput {
  subject: Subject;
  product: PurchaseProductRow;
  store: PurchaseStoreRow | null | undefined;
  medicine: PurchaseMedicineRow | null | undefined;
  food: PurchaseFoodRow | null | undefined;
  prescription: PurchasePrescriptionRow | null | undefined;
  quantity: number;
  shippingCountry: string;
  now: Date;
}

function isPrescriptionApprovedAndValid(
  rx: PurchasePrescriptionRow | null | undefined,
  subjectId: string,
  now: Date,
): boolean {
  return Boolean(
    rx &&
      rx.userId === subjectId &&
      rx.status === "approved" &&
      (!rx.expiresAt || rx.expiresAt > now),
  );
}

/**
 * Enforces identical ABAC, store-active, expiry, prescription, and stock checks
 * across cart additions, cart checkout, and direct order creation.
 */
export function assertProductPurchasable(
  input: PurchaseCheckInput,
): ValidatedPurchaseItem {
  const { subject, product, store, medicine, food, prescription, quantity, shippingCountry, now } =
    input;

  if (!product.isActive) {
    throw new Error(`'${product.name}' is no longer active.`);
  }

  if (product.storeId && (!store || !store.isActive)) {
    throw new Error(`The store offering '${product.name}' is currently inactive.`);
  }

  if (product.stockQty !== null && product.stockQty < quantity) {
    throw new Error(`Insufficient stock for '${product.name}'.`);
  }

  const isExpired =
    (medicine ? medicine.expiryDate <= now : false) ||
    (food ? food.expiryDate <= now : false);

  const prescriptionApproved = isPrescriptionApprovedAndValid(
    prescription,
    subject.id,
    now,
  );

  assertAuthorized(
    subject,
    "purchase",
    {
      type: "product",
      id: product.id,
      ownerId: prescription?.userId ?? subject.id,
      category: product.category,
      isActive: product.isActive,
      stockQty: product.stockQty,
      requiresPrescription: medicine?.requiresPrescription ?? false,
      ageRestricted: medicine?.ageRestricted ?? false,
      perishable: food?.perishable ?? false,
      isExpired,
      prescriptionApproved,
      supportedShippingCountries: food?.shippingZones,
    },
    {
      shippingCountry,
      now,
    },
  );

  return {
    productId: product.id,
    name: product.name,
    category: product.category,
    quantity,
    unitPriceCents: product.priceCents,
    hasTrackedStock: product.stockQty !== null,
    prescriptionId: prescription?.id ?? null,
  };
}

/**
 * Non-throwing cart item availability evaluator so deactivated or ineligible items
 * remain visible and removable in `/cart`.
 */
export function getPurchaseAvailabilityIssue(
  input: PurchaseCheckInput,
): string | null {
  try {
    assertProductPurchasable(input);
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : "Item is unavailable for checkout.";
  }
}
