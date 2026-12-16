import { z } from "zod";

export function toSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function buildLocationQuery(
  address: string,
  latitude?: number | null,
  longitude?: number | null,
): string {
  if (
    typeof latitude === "number" &&
    Number.isFinite(latitude) &&
    typeof longitude === "number" &&
    Number.isFinite(longitude)
  ) {
    return `${latitude},${longitude}`;
  }
  return address.trim();
}

export function buildGoogleMapsSearchUrl(
  address: string,
  latitude?: number | null,
  longitude?: number | null,
): string {
  const query = buildLocationQuery(address, latitude, longitude);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function buildGoogleMapsEmbedUrl(
  address: string,
  latitude?: number | null,
  longitude?: number | null,
): string {
  const query = buildLocationQuery(address, latitude, longitude);
  return `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=15&output=embed`;
}

export function isSafeHttpUrl(raw: string): boolean {
  const value = raw.trim();
  if (!value || value.length > 2048) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

const optionalCoordinate = (min: number, max: number, label: string) =>
  z
    .number()
    .finite(`${label} must be a valid number.`)
    .min(min, `${label} must be at least ${min}.`)
    .max(max, `${label} must be at most ${max}.`)
    .nullable()
    .optional();

const storeBaseShape = {
  name: z
    .string()
    .trim()
    .min(2, "Store name must be at least 2 characters.")
    .max(120, "Store name must be at most 120 characters."),
  slug: z
    .string()
    .trim()
    .max(120, "Slug must be at most 120 characters."),
  address: z
    .string()
    .trim()
    .min(3, "Store location / address must be at least 3 characters.")
    .max(300, "Address must be at most 300 characters."),
  latitude: optionalCoordinate(-90, 90, "Latitude"),
  longitude: optionalCoordinate(-180, 180, "Longitude"),
  googleMapsUrl: z
    .string()
    .trim()
    .refine(
      (val) => val.length === 0 || isSafeHttpUrl(val),
      "Google Maps URL must start with https:// or http://.",
    )
    .nullable(),
  phone: z
    .string()
    .trim()
    .max(40, "Phone number must be at most 40 characters.")
    .nullable(),
  isActive: z.boolean(),
};

export const storeCreateSchema = z.object({
  ...storeBaseShape,
  slug: storeBaseShape.slug.optional().default(""),
  googleMapsUrl: storeBaseShape.googleMapsUrl.optional(),
  phone: storeBaseShape.phone.optional(),
  isActive: storeBaseShape.isActive.optional().default(true),
});

export const storeUpdateSchema = z
  .object(storeBaseShape)
  .partial()
  .extend({
    storeId: z.string().uuid("Invalid store ID."),
  })
  .refine(
    (v) =>
      v.name !== undefined ||
      v.slug !== undefined ||
      v.address !== undefined ||
      v.latitude !== undefined ||
      v.longitude !== undefined ||
      v.googleMapsUrl !== undefined ||
      v.phone !== undefined ||
      v.isActive !== undefined,
    { message: "Provide at least one store field to update." },
  );

export type StoreCreateInput = z.infer<typeof storeCreateSchema>;
export type StoreUpdateInput = z.infer<typeof storeUpdateSchema>;
