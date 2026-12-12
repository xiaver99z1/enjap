import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  foodDetails,
  getDb,
  medicineDetails,
  officeSupplyDetails,
  products,
} from "@/db";
import { assertAuthorized } from "@/server/authz/assert";
import { getSessionSubject } from "@/server/authz/session";

const listProductsInputSchema = z
  .object({
    category: z.enum(["medicine", "office_supplies", "food"]).optional(),
    includeInactive: z.boolean().optional(),
  })
  .optional();

export const listProductsFn = createServerFn({ method: "GET" })
  .validator((input: unknown) => listProductsInputSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);
    const includeInactive = data?.includeInactive === true;

    assertAuthorized(subject, "read", {
      type: "product",
      category: data?.category,
      isActive: !includeInactive,
    });

    const db = getDb();
    const filters = [];
    if (!includeInactive) {
      filters.push(eq(products.isActive, true));
    }
    if (data?.category) {
      filters.push(eq(products.category, data.category));
    }

    const rows = await db
      .select()
      .from(products)
      .leftJoin(medicineDetails, eq(products.id, medicineDetails.productId))
      .leftJoin(foodDetails, eq(products.id, foodDetails.productId))
      .leftJoin(officeSupplyDetails, eq(products.id, officeSupplyDetails.productId))
      .where(filters.length > 0 ? and(...filters) : undefined)
      .orderBy(desc(products.createdAt));

    return rows.map((row) => ({
      product: row.products,
      medicine: row.medicine_details,
      food: row.food_details,
      officeSupply: row.office_supply_details,
    }));
  });

const createProductInputSchema = z.discriminatedUnion("category", [
  z.object({
    category: z.literal("medicine"),
    slug: z.string().trim().min(2).max(120),
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().min(4).max(2000),
    priceCents: z.number().int().positive().max(100_000_000),
    stockQty: z.number().int().nonnegative().max(1_000_000),
    requiresPrescription: z.boolean(),
    ageRestricted: z.boolean(),
    minAge: z.number().int().min(1).max(100).nullable().optional(),
    activeIngredient: z.string().trim().min(1).max(160),
    dosageForm: z.string().trim().min(1).max(80),
    strength: z.string().trim().min(1).max(80),
    expiryDate: z.string().datetime(),
    controlledSchedule: z.string().trim().max(40).nullable().optional(),
  }),
  z.object({
    category: z.literal("food"),
    slug: z.string().trim().min(2).max(120),
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().min(4).max(2000),
    priceCents: z.number().int().positive().max(100_000_000),
    stockQty: z.number().int().nonnegative().max(1_000_000),
    perishable: z.boolean(),
    expiryDate: z.string().datetime(),
    allergens: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
    storageRequirement: z.enum(["ambient", "chilled", "frozen"]),
    shippingZones: z.array(z.string().trim().min(2).max(3)).min(1).max(50),
  }),
  z.object({
    category: z.literal("office_supplies"),
    slug: z.string().trim().min(2).max(120),
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().min(4).max(2000),
    priceCents: z.number().int().positive().max(100_000_000),
    stockQty: z.number().int().nonnegative().max(1_000_000),
    sku: z.string().trim().min(2).max(80),
    brand: z.string().trim().min(1).max(120),
    unitPackSize: z.number().int().positive().max(10_000).default(1),
    bulkEligible: z.boolean().default(false),
    minBulkQty: z.number().int().positive().max(100_000).nullable().optional(),
    departmentEligible: z.boolean().default(true),
  }),
]);

export const createProductFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => createProductInputSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    assertAuthorized(subject, "create", {
      type: "product",
      category: data.category,
    });

    const db = getDb();
    const [created] = await db
      .insert(products)
      .values({
        slug: data.slug,
        name: data.name,
        description: data.description,
        category: data.category,
        priceCents: data.priceCents,
        stockQty: data.stockQty,
        isActive: true,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to insert product record.");
    }

    switch (data.category) {
      case "medicine":
        await db.insert(medicineDetails).values({
          productId: created.id,
          requiresPrescription: data.requiresPrescription,
          ageRestricted: data.ageRestricted,
          minAge: data.minAge ?? null,
          activeIngredient: data.activeIngredient,
          dosageForm: data.dosageForm,
          strength: data.strength,
          expiryDate: new Date(data.expiryDate),
          controlledSchedule: data.controlledSchedule ?? null,
        });
        break;
      case "food":
        await db.insert(foodDetails).values({
          productId: created.id,
          perishable: data.perishable,
          expiryDate: new Date(data.expiryDate),
          allergens: data.allergens,
          storageRequirement: data.storageRequirement,
          shippingZones: data.shippingZones.map((z) => z.toUpperCase()),
        });
        break;
      case "office_supplies":
        await db.insert(officeSupplyDetails).values({
          productId: created.id,
          sku: data.sku,
          brand: data.brand,
          unitPackSize: data.unitPackSize,
          bulkEligible: data.bulkEligible,
          minBulkQty: data.minBulkQty ?? null,
          departmentEligible: data.departmentEligible,
        });
        break;
    }

    return created;
  });

const updateProductInputSchema = z
  .object({
    productId: z.string().uuid(),
    name: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().min(4).max(2000).optional(),
    priceCents: z.number().int().positive().max(100_000_000).optional(),
    stockQty: z.number().int().nonnegative().max(1_000_000).optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (v) =>
      v.name !== undefined ||
      v.description !== undefined ||
      v.priceCents !== undefined ||
      v.stockQty !== undefined ||
      v.isActive !== undefined,
    { message: "Provide at least one product field to update." },
  );

export const updateProductFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => updateProductInputSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);
    const db = getDb();

    const [existing] = await db
      .select({ id: products.id, category: products.category })
      .from(products)
      .where(eq(products.id, data.productId))
      .limit(1);

    if (!existing) {
      throw new Error("Product not found.");
    }

    assertAuthorized(subject, "update", {
      type: "product",
      id: existing.id,
      category: existing.category,
    });

    const patch: Partial<typeof products.$inferInsert> = {};
    if (data.name !== undefined) patch.name = data.name;
    if (data.description !== undefined) patch.description = data.description;
    if (data.priceCents !== undefined) patch.priceCents = data.priceCents;
    if (data.stockQty !== undefined) patch.stockQty = data.stockQty;
    if (data.isActive !== undefined) patch.isActive = data.isActive;

    const [updated] = await db
      .update(products)
      .set(patch)
      .where(eq(products.id, existing.id))
      .returning();

    return updated;
  });
