import type { PromoSlideConfig } from "@/lib/validation/branding";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", [
  "customer",
  "rider",
  "pharmacist",
  "inventory_manager",
  "support",
  "admin",
  "superadmin",
]);

export const accountStatusEnum = pgEnum("account_status", [
  "active",
  "suspended",
  "pending_verification",
]);

export const productCategoryEnum = pgEnum("product_category", [
  "medicine",
  "office_supplies",
  "food",
]);

export const storageRequirementEnum = pgEnum("storage_requirement", [
  "ambient",
  "chilled",
  "frozen",
]);

export const prescriptionStatusEnum = pgEnum("prescription_status", [
  "pending",
  "approved",
  "rejected",
  "expired",
]);

export const orderStatusEnum = pgEnum("order_status", [
  "pending",
  "going_to_store",
  "preparing",
  "on_the_way",
  "delivered",
  "paid",
  "fulfilled",
  "cancelled",
  "refunded",
]);

// --- Better Auth Core Tables + ABAC Additional Fields ---

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").default(false).notNull(),
    image: text("image"),
    phoneNumber: text("phone_number").unique(),
    phoneNumberVerified: boolean("phone_number_verified").default(false).notNull(),
    deliveryAddress: text("delivery_address"),
    deliveryNotes: text("delivery_notes"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    role: userRoleEnum("role").default("customer").notNull(),
    accountStatus: accountStatusEnum("account_status").default("active").notNull(),
    ageVerified: boolean("age_verified").default(false).notNull(),
    pharmacistLicenseId: text("pharmacist_license_id"),
    pharmacistLicenseVerified: boolean("pharmacist_license_verified")
      .default(false)
      .notNull(),
  },
  (table) => [
    // Enforces at the PostgreSQL level that at most one superadmin account can exist.
    uniqueIndex("user_single_superadmin_idx")
      .on(table.role)
      .where(sql`${table.role} = 'superadmin'`),
  ],
);

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

// --- Stores, Catalog & Multi-Vertical Product Detail Tables ---

export const stores = pgTable("stores", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  address: text("address").notNull(),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  googleMapsUrl: text("google_maps_url"),
  phone: text("phone"),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const products = pgTable(
  "products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    category: productCategoryEnum("category").notNull(),
    storeId: uuid("store_id").references(() => stores.id, { onDelete: "set null" }),
    imageUrl: text("image_url"),
    imageKey: text("image_key"),
    priceCents: integer("price_cents").notNull(),
    stockQty: integer("stock_qty"),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check(
      "products_stock_qty_non_negative",
      sql`${table.stockQty} IS NULL OR ${table.stockQty} >= 0`,
    ),
  ],
);

export const medicineDetails = pgTable("medicine_details", {
  productId: uuid("product_id")
    .primaryKey()
    .references(() => products.id, { onDelete: "cascade" }),
  requiresPrescription: boolean("requires_prescription").default(false).notNull(),
  ageRestricted: boolean("age_restricted").default(false).notNull(),
  minAge: integer("min_age"),
  activeIngredient: text("active_ingredient").notNull(),
  dosageForm: text("dosage_form").notNull(),
  strength: text("strength").notNull(),
  expiryDate: timestamp("expiry_date", { withTimezone: true }).notNull(),
  controlledSchedule: text("controlled_schedule"),
});

export const foodDetails = pgTable("food_details", {
  productId: uuid("product_id")
    .primaryKey()
    .references(() => products.id, { onDelete: "cascade" }),
  perishable: boolean("perishable").default(false).notNull(),
  expiryDate: timestamp("expiry_date", { withTimezone: true }).notNull(),
  allergens: text("allergens").array().default([]).notNull(),
  storageRequirement: storageRequirementEnum("storage_requirement")
    .default("ambient")
    .notNull(),
  shippingZones: text("shipping_zones").array().default(["PH", "US", "SG"]).notNull(),
  nutritionFacts: jsonb("nutrition_facts").$type<Record<string, string | number>>(),
});

export const officeSupplyDetails = pgTable("office_supply_details", {
  productId: uuid("product_id")
    .primaryKey()
    .references(() => products.id, { onDelete: "cascade" }),
  sku: text("sku").notNull().unique(),
  brand: text("brand").notNull(),
  unitPackSize: integer("unit_pack_size").default(1).notNull(),
  bulkEligible: boolean("bulk_eligible").default(false).notNull(),
  minBulkQty: integer("min_bulk_qty"),
  departmentEligible: boolean("department_eligible").default(true).notNull(),
});

// --- Prescriptions, Cart & Orders ---

export const prescriptions = pgTable("prescriptions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  documentKey: text("document_key").notNull(),
  status: prescriptionStatusEnum("status").default("pending").notNull(),
  reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    quantity: integer("quantity").default(1).notNull(),
    prescriptionId: uuid("prescription_id").references(() => prescriptions.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [uniqueIndex("cart_items_user_product_idx").on(table.userId, table.productId)],
);

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    riderId: text("rider_id").references(() => user.id, {
      onDelete: "set null",
    }),
    riderAssignedAt: timestamp("rider_assigned_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    idempotencyKey: text("idempotency_key"),
    status: orderStatusEnum("status").default("pending").notNull(),
    shippingCountry: text("shipping_country").notNull(),
    subtotalCents: integer("subtotal_cents").default(0).notNull(),
    systemFeeCents: integer("system_fee_cents").default(0).notNull(),
    totalCents: integer("total_cents").notNull(),
    deliveryAddress: text("delivery_address"),
    contactPhone: text("contact_phone"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("orders_user_idempotency_idx")
      .on(table.userId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
  ],
);

export const orderItems = pgTable("order_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  productId: uuid("product_id")
    .notNull()
    .references(() => products.id, { onDelete: "restrict" }),
  category: productCategoryEnum("category").notNull(),
  quantity: integer("quantity").notNull(),
  unitPriceCents: integer("unit_price_cents").notNull(),
  prescriptionId: uuid("prescription_id").references(() => prescriptions.id, {
    onDelete: "set null",
  }),
});

export const siteSettings = pgTable("site_settings", {
  id: text("id").primaryKey(),
  siteName: text("site_name").default("Enjap").notNull(),
  logoUrl: text("logo_url").default("/images/enjap-logo.png").notNull(),
  faviconUrl: text("favicon_url").default("/favicon.png").notNull(),
  systemFeeCents: integer("system_fee_cents").default(1000).notNull(),
  minTransactionCents: integer("min_transaction_cents").default(6000).notNull(),
  promoSlides: jsonb("promo_slides").$type<PromoSlideConfig[]>(),
  updatedBy: text("updated_by").references(() => user.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const captchaChallenges = pgTable("captcha_challenges", {
  id: uuid("id").defaultRandom().primaryKey(),
  answerHash: text("answer_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const loginAttempts = pgTable("login_attempts", {
  email: text("email").primaryKey(),
  failedCount: integer("failed_count").default(0).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export type UserRecord = typeof user.$inferSelect;
export type StoreRecord = typeof stores.$inferSelect;
export type ProductRecord = typeof products.$inferSelect;
export type SiteSettingsRecord = typeof siteSettings.$inferSelect;
