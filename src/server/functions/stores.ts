import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, stores } from "@/db";
import {
  buildGoogleMapsSearchUrl,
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

    const resolvedMapsUrl =
      data.googleMapsUrl && data.googleMapsUrl.length > 0
        ? data.googleMapsUrl
        : buildGoogleMapsSearchUrl(data.address, data.latitude, data.longitude);

    const db = getDb();
    const [created] = await db
      .insert(stores)
      .values({
        name: data.name,
        slug,
        address: data.address,
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
        googleMapsUrl: resolvedMapsUrl,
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
      .select({ id: stores.id })
      .from(stores)
      .where(eq(stores.id, data.storeId))
      .limit(1);

    if (!existing) {
      throw new Error("Store not found.");
    }

    const slug = toSlug(data.slug || data.name);
    if (slug.length < 2) {
      throw new Error("Store slug must contain at least 2 alphanumeric characters.");
    }

    const resolvedMapsUrl =
      data.googleMapsUrl && data.googleMapsUrl.length > 0
        ? data.googleMapsUrl
        : buildGoogleMapsSearchUrl(data.address, data.latitude, data.longitude);

    const [updated] = await db
      .update(stores)
      .set({
        name: data.name,
        slug,
        address: data.address,
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
        googleMapsUrl: resolvedMapsUrl,
        phone: data.phone && data.phone.length > 0 ? data.phone : null,
        isActive: data.isActive,
      })
      .where(eq(stores.id, data.storeId))
      .returning();

    if (!updated) {
      throw new Error("Failed to update store.");
    }

    return updated;
  });
