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
  stores,
} from "@/db";
import {
  optionalStockQtySchema,
  productImageDataUrlSchema,
} from "@/lib/validation/product";
import { toSlug } from "@/lib/validation/stores";
import { assertAuthorized } from "@/server/authz/assert";
import { getSessionSubject } from "@/server/authz/session";
import {
  deleteProductImageFromR2,
  uploadProductImageToR2,
} from "@/server/storage/r2";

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
      .leftJoin(stores, eq(products.storeId, stores.id))
      .leftJoin(medicineDetails, eq(products.id, medicineDetails.productId))
      .leftJoin(foodDetails, eq(products.id, foodDetails.productId))
      .leftJoin(officeSupplyDetails, eq(products.id, officeSupplyDetails.productId))
      .where(filters.length > 0 ? and(...filters) : undefined)
      .orderBy(desc(products.createdAt));

    return rows.map((row) => ({
      product: row.products,
      store: row.stores,
      medicine: row.medicine_details,
      food: row.food_details,
      officeSupply: row.office_supply_details,
    }));
  });

function defaultFoodExpiry(): Date {
  return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
}

const createProductInputSchema = z.discriminatedUnion("category", [
  z.object({
    category: z.literal("medicine"),
    slug: z.string().trim().min(2).max(120),
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().min(4).max(2000),
    priceCents: z.number().int().positive().max(100_000_000),
    stockQty: optionalStockQtySchema,
    requiresPrescription: z.boolean(),
    ageRestricted: z.boolean(),
    minAge: z.number().int().min(1).max(100).nullable().optional(),
    activeIngredient: z.string().trim().min(1).max(160),
    dosageForm: z.string().trim().min(1).max(80),
    strength: z.string().trim().min(1).max(80),
    expiryDate: z.string().datetime(),
    controlledSchedule: z.string().trim().max(40).nullable().optional(),
    imageDataUrl: productImageDataUrlSchema.nullable().optional(),
  }),
  z.object({
    category: z.literal("food"),
    storeId: z.string().uuid("Select a store for food items."),
    slug: z.string().trim().min(2).max(120),
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().min(4).max(2000),
    priceCents: z.number().int().positive().max(100_000_000),
    stockQty: optionalStockQtySchema,
    perishable: z.boolean().optional().default(true),
    expiryDate: z.string().datetime().optional(),
    allergens: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
    storageRequirement: z
      .enum(["ambient", "chilled", "frozen"])
      .optional()
      .default("ambient"),
    shippingZones: z
      .array(z.string().trim().min(2).max(3))
      .min(1)
      .max(50)
      .optional()
      .default(["PH"]),
    imageDataUrl: productImageDataUrlSchema.nullable().optional(),
  }),
  z.object({
    category: z.literal("office_supplies"),
    storeId: z.string().uuid().nullable().optional(),
    slug: z.string().trim().min(2).max(120),
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().min(4).max(2000),
    priceCents: z.number().int().positive().max(100_000_000),
    stockQty: optionalStockQtySchema,
    sku: z.string().trim().min(2).max(80),
    brand: z.string().trim().min(1).max(120),
    unitPackSize: z.number().int().positive().max(10_000).default(1),
    bulkEligible: z.boolean().default(false),
    minBulkQty: z.number().int().positive().max(100_000).nullable().optional(),
    departmentEligible: z.boolean().default(true),
    imageDataUrl: productImageDataUrlSchema.nullable().optional(),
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

    if (data.category === "food") {
      const [storeRow] = await db
        .select({ id: stores.id })
        .from(stores)
        .where(eq(stores.id, data.storeId))
        .limit(1);
      if (!storeRow) {
        throw new Error("Selected store was not found.");
      }
    }

    const uploadedImage = data.imageDataUrl
      ? await uploadProductImageToR2(data.imageDataUrl, data.slug)
      : null;

    try {
      const [created] = await db
        .insert(products)
        .values({
          slug: data.slug,
          name: data.name,
          description: data.description,
          category: data.category,
          storeId:
            data.category === "food"
              ? data.storeId
              : data.category === "office_supplies"
                ? (data.storeId ?? null)
                : null,
          imageUrl: uploadedImage?.url ?? null,
          imageKey: uploadedImage?.key ?? null,
          priceCents: data.priceCents,
          stockQty: data.stockQty ?? null,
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
            expiryDate: data.expiryDate
              ? new Date(data.expiryDate)
              : defaultFoodExpiry(),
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
    } catch (err) {
      if (uploadedImage) {
        await deleteProductImageFromR2(uploadedImage.key).catch((cleanupErr) => {
          console.error(
            "[enjap:r2] Failed to roll back uploaded product image:",
            cleanupErr,
          );
        });
      }
      throw err;
    }
  });

const updateProductInputSchema = z
  .object({
    productId: z.string().uuid(),
    category: z.enum(["food", "office_supplies"]).optional(),
    storeId: z.string().uuid().nullable().optional(),
    slug: z.string().trim().min(2).max(120).optional(),
    name: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().min(4).max(2000).optional(),
    priceCents: z.number().int().positive().max(100_000_000).optional(),
    stockQty: optionalStockQtySchema,
    sku: z.string().trim().min(2).max(80).optional(),
    brand: z.string().trim().min(1).max(120).optional(),
    unitPackSize: z.number().int().positive().max(10_000).optional(),
    isActive: z.boolean().optional(),
    imageDataUrl: productImageDataUrlSchema.nullable().optional(),
    removeImage: z.boolean().optional(),
  })
  .refine(
    (v) =>
      v.category !== undefined ||
      v.storeId !== undefined ||
      v.slug !== undefined ||
      v.name !== undefined ||
      v.description !== undefined ||
      v.priceCents !== undefined ||
      v.stockQty !== undefined ||
      v.sku !== undefined ||
      v.brand !== undefined ||
      v.unitPackSize !== undefined ||
      v.isActive !== undefined ||
      v.imageDataUrl !== undefined ||
      v.removeImage === true,
    { message: "Provide at least one product field to update." },
  );

export const updateProductFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => updateProductInputSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);
    const db = getDb();

    const [existing] = await db
      .select()
      .from(products)
      .where(eq(products.id, data.productId))
      .limit(1);

    if (!existing) {
      throw new Error("Product not found.");
    }

    const nextCategory = data.category ?? existing.category;

    assertAuthorized(subject, "update", {
      type: "product",
      id: existing.id,
      category: existing.category,
    });
    if (nextCategory !== existing.category) {
      assertAuthorized(subject, "update", {
        type: "product",
        id: existing.id,
        category: nextCategory,
      });
    }

    const nextStoreId =
      nextCategory === "food"
        ? data.storeId !== undefined
          ? data.storeId
          : existing.storeId
        : null;

    const isCategoryOrStoreMutation =
      data.category !== undefined || data.storeId !== undefined;

    if (nextCategory === "food" && isCategoryOrStoreMutation) {
      if (!nextStoreId) {
        throw new Error("Select a store for food items.");
      }
      const [storeRow] = await db
        .select({ id: stores.id })
        .from(stores)
        .where(eq(stores.id, nextStoreId))
        .limit(1);
      if (!storeRow) {
        throw new Error("Selected store was not found.");
      }
    }

    const nextSlug = data.slug ? toSlug(data.slug) : existing.slug;
    const newUpload = data.imageDataUrl
      ? await uploadProductImageToR2(data.imageDataUrl, nextSlug || existing.slug)
      : null;

    const patch: Partial<typeof products.$inferInsert> = {};
    if (data.category !== undefined) patch.category = data.category;
    if (data.storeId !== undefined || data.category !== undefined) {
      patch.storeId = nextStoreId;
    }
    if (data.slug !== undefined) patch.slug = nextSlug || existing.slug;
    if (data.name !== undefined) patch.name = data.name;
    if (data.description !== undefined) patch.description = data.description;
    if (data.priceCents !== undefined) patch.priceCents = data.priceCents;
    if (data.stockQty !== undefined) patch.stockQty = data.stockQty;
    if (data.isActive !== undefined) patch.isActive = data.isActive;
    if (newUpload) {
      patch.imageUrl = newUpload.url;
      patch.imageKey = newUpload.key;
    } else if (data.removeImage) {
      patch.imageUrl = null;
      patch.imageKey = null;
    }

    let updated: typeof products.$inferSelect | undefined;
    try {
      const [row] = await db
        .update(products)
        .set(patch)
        .where(eq(products.id, existing.id))
        .returning();
      updated = row;

      if (nextCategory === "food") {
        await db
          .insert(foodDetails)
          .values({
            productId: existing.id,
            perishable: true,
            expiryDate: defaultFoodExpiry(),
            allergens: [],
            storageRequirement: "ambient",
            shippingZones: ["PH"],
          })
          .onConflictDoNothing({ target: foodDetails.productId });
      } else if (
        nextCategory === "office_supplies" &&
        (data.sku !== undefined ||
          data.brand !== undefined ||
          data.unitPackSize !== undefined ||
          data.category === "office_supplies")
      ) {
        const [existingOffice] = await db
          .select()
          .from(officeSupplyDetails)
          .where(eq(officeSupplyDetails.productId, existing.id))
          .limit(1);

        if (existingOffice) {
          await db
            .update(officeSupplyDetails)
            .set({
              sku: data.sku ?? existingOffice.sku,
              brand: data.brand ?? existingOffice.brand,
              unitPackSize: data.unitPackSize ?? existingOffice.unitPackSize,
            })
            .where(eq(officeSupplyDetails.productId, existing.id));
        } else {
          if (!data.sku || !data.brand) {
            throw new Error("SKU and Brand are required for office supplies.");
          }
          await db.insert(officeSupplyDetails).values({
            productId: existing.id,
            sku: data.sku,
            brand: data.brand,
            unitPackSize: data.unitPackSize ?? 1,
            bulkEligible: true,
            departmentEligible: true,
          });
        }
      }
    } catch (err) {
      if (newUpload) {
        await deleteProductImageFromR2(newUpload.key).catch((cleanupErr) => {
          console.error(
            "[enjap:r2] Failed to roll back replacement product image:",
            cleanupErr,
          );
        });
      }
      throw err;
    }

    if (
      existing.imageKey &&
      (newUpload !== null || data.removeImage === true) &&
      existing.imageKey !== newUpload?.key
    ) {
      await deleteProductImageFromR2(existing.imageKey).catch((cleanupErr) => {
        console.error(
          "[enjap:r2] Failed to delete replaced product image from R2:",
          cleanupErr,
        );
      });
    }

    return updated;
  });
