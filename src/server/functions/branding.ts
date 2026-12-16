import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { eq } from "drizzle-orm";
import { getDb, siteSettings } from "@/db";
import {
  DEFAULT_PROMO_SLIDES,
  DEFAULT_SITE_BRANDING,
  updateSiteBrandingSchema,
} from "@/lib/validation/branding";
import { assertAuthorized } from "@/server/authz/assert";
import { getSessionSubject } from "@/server/authz/session";

const DEFAULT_SETTINGS_ROW_ID = "default";

function isMissingTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const code = "code" in err ? err.code : undefined;
  if (code === "42P01" || code === "42703") {
    return true;
  }
  const cause = "cause" in err ? err.cause : undefined;
  return Boolean(
    cause &&
      typeof cause === "object" &&
      "code" in cause &&
      (cause.code === "42P01" || cause.code === "42703"),
  );
}

export const getSiteSettingsFn = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const db = getDb();
    const [row] = await db
      .select({
        siteName: siteSettings.siteName,
        logoUrl: siteSettings.logoUrl,
        faviconUrl: siteSettings.faviconUrl,
        systemFeeCents: siteSettings.systemFeeCents,
        minTransactionCents: siteSettings.minTransactionCents,
        promoSlides: siteSettings.promoSlides,
      })
      .from(siteSettings)
      .where(eq(siteSettings.id, DEFAULT_SETTINGS_ROW_ID))
      .limit(1);

    if (!row) {
      return {
        siteName: DEFAULT_SITE_BRANDING.siteName,
        logoUrl: DEFAULT_SITE_BRANDING.logoUrl,
        faviconUrl: DEFAULT_SITE_BRANDING.faviconUrl,
        systemFeeCents: DEFAULT_SITE_BRANDING.systemFeeCents,
        minTransactionCents: DEFAULT_SITE_BRANDING.minTransactionCents,
        promoSlides: DEFAULT_PROMO_SLIDES,
      };
    }

    return {
      siteName: row.siteName,
      logoUrl: row.logoUrl,
      faviconUrl: row.faviconUrl,
      systemFeeCents: row.systemFeeCents,
      minTransactionCents: row.minTransactionCents,
      promoSlides:
        row.promoSlides && row.promoSlides.length > 0
          ? row.promoSlides
          : DEFAULT_PROMO_SLIDES,
    };
  } catch (err) {
    // Allow first-run rendering before migrations are applied.
    if (isMissingTableError(err)) {
      return {
        siteName: DEFAULT_SITE_BRANDING.siteName,
        logoUrl: DEFAULT_SITE_BRANDING.logoUrl,
        faviconUrl: DEFAULT_SITE_BRANDING.faviconUrl,
        systemFeeCents: DEFAULT_SITE_BRANDING.systemFeeCents,
        minTransactionCents: DEFAULT_SITE_BRANDING.minTransactionCents,
        promoSlides: DEFAULT_PROMO_SLIDES,
      };
    }
    throw err;
  }
});

export const updateSiteSettingsFn = createServerFn({ method: "POST" })
  .validator((input: unknown) => updateSiteBrandingSchema.parse(input))
  .handler(async ({ data }) => {
    const headers = getRequestHeaders();
    const subject = await getSessionSubject(headers);

    assertAuthorized(subject, "update", {
      type: "site_settings",
      id: DEFAULT_SETTINGS_ROW_ID,
    });

    if (!subject) {
      throw new Error("Authenticated subject missing after authorization check.");
    }

    const db = getDb();
    const [saved] = await db
      .insert(siteSettings)
      .values({
        id: DEFAULT_SETTINGS_ROW_ID,
        siteName: data.siteName,
        logoUrl: data.logoUrl,
        faviconUrl: data.faviconUrl,
        systemFeeCents: data.systemFeeCents,
        minTransactionCents: data.minTransactionCents,
        promoSlides: data.promoSlides,
        updatedBy: subject.id,
      })
      .onConflictDoUpdate({
        target: siteSettings.id,
        set: {
          siteName: data.siteName,
          logoUrl: data.logoUrl,
          faviconUrl: data.faviconUrl,
          systemFeeCents: data.systemFeeCents,
          minTransactionCents: data.minTransactionCents,
          promoSlides: data.promoSlides,
          updatedBy: subject.id,
        },
      })
      .returning({
        siteName: siteSettings.siteName,
        logoUrl: siteSettings.logoUrl,
        faviconUrl: siteSettings.faviconUrl,
        systemFeeCents: siteSettings.systemFeeCents,
        minTransactionCents: siteSettings.minTransactionCents,
        promoSlides: siteSettings.promoSlides,
      });

    return {
      siteName: saved?.siteName ?? DEFAULT_SITE_BRANDING.siteName,
      logoUrl: saved?.logoUrl ?? DEFAULT_SITE_BRANDING.logoUrl,
      faviconUrl: saved?.faviconUrl ?? DEFAULT_SITE_BRANDING.faviconUrl,
      systemFeeCents:
        saved?.systemFeeCents ?? DEFAULT_SITE_BRANDING.systemFeeCents,
      minTransactionCents:
        saved?.minTransactionCents ?? DEFAULT_SITE_BRANDING.minTransactionCents,
      promoSlides:
        saved?.promoSlides && saved.promoSlides.length > 0
          ? saved.promoSlides
          : DEFAULT_PROMO_SLIDES,
    };
  });
