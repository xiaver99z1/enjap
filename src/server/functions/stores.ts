import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, stores } from "@/db";
import {
  storeCreateSchema,
  storeUpdateSchema,
  toSlug,
} from "@/lib/validation/stores";
import { assertAuthorized } from "@/server/authz/assert";
import { getSessionSubject } from "@/server/authz/session";

const listStoresInputSchema = z
  .object({
    includeInactive: z.boolean().optional(),
  })
  .optional();

export const listStoresFn = createServerFn({ method: "GET" })
  .validator((input: unknown) => listStoresInputSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);
    const includeInactive = data?.includeInactive === true;

    assertAuthorized(subject, "read", {
      type: "store",
      isActive: !includeInactive,
    });

    const db = getDb();
    const rows = await db
      .select()
      .from(stores)
      .where(includeInactive ? undefined : eq(stores.isActive, true))
      .orderBy(desc(stores.createdAt));

    return rows;
  });

export const createStoreFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => storeCreateSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    assertAuthorized(subject, "create", {
      type: "store",
    });

    const slug = toSlug(data.slug || data.name);
    if (slug.length < 2) {
      throw new Error("Store slug must contain at least 2 alphanumeric characters.");
    }

    const customMapsUrl =
      data.googleMapsUrl && data.googleMapsUrl.length > 0
        ? data.googleMapsUrl
        : null;

    const db = getDb();
    const [created] = await db
      .insert(stores)
      .values({
        name: data.name,
        slug,
        address: data.address,
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
        googleMapsUrl: customMapsUrl,
        phone: data.phone && data.phone.length > 0 ? data.phone : null,
        isActive: data.isActive,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create store.");
    }

    return created;
  });

export const updateStoreFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => storeUpdateSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    assertAuthorized(subject, "update", {
      type: "store",
      id: data.storeId,
    });

    const db = getDb();
    const [existing] = await db
      .select()
      .from(stores)
      .where(eq(stores.id, data.storeId))
      .limit(1);

    if (!existing) {
      throw new Error("Store not found.");
    }

    const patch: Partial<typeof stores.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (data.name !== undefined) patch.name = data.name;
    if (data.slug !== undefined || data.name !== undefined) {
      const slugSource =
        data.slug && data.slug.length > 0
          ? data.slug
          : (data.name ?? existing.name);
      const nextSlug = toSlug(slugSource);
      if (nextSlug.length < 2) {
        throw new Error(
          "Store slug must contain at least 2 alphanumeric characters.",
        );
      }
      patch.slug = nextSlug;
    }
    if (data.address !== undefined) patch.address = data.address;
    if (data.latitude !== undefined) patch.latitude = data.latitude;
    if (data.longitude !== undefined) patch.longitude = data.longitude;
    if (data.googleMapsUrl !== undefined) {
      patch.googleMapsUrl =
        data.googleMapsUrl && data.googleMapsUrl.length > 0
          ? data.googleMapsUrl
          : null;
    }
    if (data.phone !== undefined) {
      patch.phone = data.phone && data.phone.length > 0 ? data.phone : null;
    }
    if (data.isActive !== undefined) patch.isActive = data.isActive;

    const [updated] = await db
      .update(stores)
      .set(patch)
      .where(eq(stores.id, data.storeId))
      .returning();

    if (!updated) {
      throw new Error("Failed to update store.");
    }

    return updated;
  });
