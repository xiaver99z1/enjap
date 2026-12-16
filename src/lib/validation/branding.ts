import { z } from "zod";

export const PROMO_SLIDE_THEMES = ["amber", "sky", "emerald"] as const;
export const PROMO_SLIDE_CATEGORIES = ["food", "office_supplies", "all"] as const;

export interface PromoSlideConfig {
  id: string;
  category: (typeof PROMO_SLIDE_CATEGORIES)[number];
  eyebrow: string;
  title: string;
  description: string;
  ctaLabel: string;
  highlights: string[];
  theme: (typeof PROMO_SLIDE_THEMES)[number];
  enabled: boolean;
}

export const DEFAULT_PROMO_SLIDES: PromoSlideConfig[] = [
  {
    id: "carenderia-food",
    category: "food",
    eyebrow: "Carenderia & Street Food",
    title: "Home-cooked lutong-bahay & street food, delivered to your door",
    description:
      "Skip the traffic and long lines. Order budget-friendly carenderia ulam, merienda, and street food favorites delivered straight to your home with less hassle.",
    ctaLabel: "Browse Food",
    theme: "amber",
    enabled: true,
    highlights: [
      "Daily carenderia ulam & rice meals",
      "Classic street food & merienda",
      "Hassle-free home delivery",
    ],
  },
  {
    id: "office-supplies",
    category: "office_supplies",
    eyebrow: "Affordable Office Supplies",
    title: "Cheap office & school supplies without leaving home",
    description:
      "Stock up on affordable pens, bond paper, notebooks, folders, and desk essentials at everyday low prices—no need to commute to the store.",
    ctaLabel: "Browse Office Supplies",
    theme: "sky",
    enabled: true,
    highlights: [
      "Low prices on everyday stationery",
      "Bulk packs for home & teams",
      "Fast doorstep restocking",
    ],
  },
  {
    id: "one-stop-delivery",
    category: "all",
    eyebrow: "Convenient Home Delivery",
    title: "Meals and workspace essentials in one easy delivery",
    description:
      "Get your daily carenderia cravings and cheap office supplies together in a single order—save time, skip the store trip, and get it delivered home.",
    ctaLabel: "Explore Both",
    theme: "emerald",
    enabled: true,
    highlights: [
      "No store commute needed",
      "Wallet-friendly prices",
      "Simple search & ordering",
    ],
  },
];

export const DEFAULT_SITE_BRANDING = {
  siteName: "Enjap",
  logoUrl: "/images/enjap-logo.png",
  faviconUrl: "/favicon.png",
  systemFeeCents: 1000,
  minTransactionCents: 6000,
  promoSlides: DEFAULT_PROMO_SLIDES,
} as const;

export const BRANDING_LIMITS = {
  SITE_NAME_MIN: 2,
  SITE_NAME_MAX: 60,
  LOGO_DATA_MAX_CHARS: 360_000,
  FAVICON_DATA_MAX_CHARS: 100_000,
  URL_MAX_CHARS: 2048,
} as const;

const SAFE_LOGO_DATA_URL_RE =
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/i;
const SAFE_FAVICON_DATA_URL_RE =
  /^data:image\/(png|jpeg|webp|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/]+=*$/i;

export function isSafeAssetSource(
  raw: string,
  kind: "logo" | "favicon",
): boolean {
  const value = raw.trim();
  if (!value) {
    return false;
  }

  if (value.startsWith("/") && !value.startsWith("//")) {
    return value.length <= BRANDING_LIMITS.URL_MAX_CHARS && !/[\s<>"'`]/.test(value);
  }

  if (value.toLowerCase().startsWith("data:")) {
    if (kind === "logo") {
      return (
        value.length <= BRANDING_LIMITS.LOGO_DATA_MAX_CHARS &&
        SAFE_LOGO_DATA_URL_RE.test(value)
      );
    }
    return (
      value.length <= BRANDING_LIMITS.FAVICON_DATA_MAX_CHARS &&
      SAFE_FAVICON_DATA_URL_RE.test(value)
    );
  }

  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      value.length <= BRANDING_LIMITS.URL_MAX_CHARS
    );
  } catch {
    return false;
  }
}

export const siteNameSchema = z
  .string()
  .trim()
  .min(
    BRANDING_LIMITS.SITE_NAME_MIN,
    `Site name must be at least ${BRANDING_LIMITS.SITE_NAME_MIN} characters.`,
  )
  .max(
    BRANDING_LIMITS.SITE_NAME_MAX,
    `Site name must be at most ${BRANDING_LIMITS.SITE_NAME_MAX} characters.`,
  );

export const logoUrlSchema = z
  .string()
  .trim()
  .min(1, "Logo image URL or upload is required.")
  .max(
    BRANDING_LIMITS.LOGO_DATA_MAX_CHARS,
    "Logo image is too large (keep uploads under ~250 KB).",
  )
  .refine(
    (val) => isSafeAssetSource(val, "logo"),
    "Logo must be a valid https:// URL, /path, or PNG/JPG/WebP image.",
  );

export const faviconUrlSchema = z
  .string()
  .trim()
  .min(1, "Favicon image URL or upload is required.")
  .max(
    BRANDING_LIMITS.FAVICON_DATA_MAX_CHARS,
    "Favicon image is too large (keep uploads under ~64 KB).",
  )
  .refine(
    (val) => isSafeAssetSource(val, "favicon"),
    "Favicon must be a valid https:// URL, /path, or PNG/JPG/WebP/ICO image.",
  );

export const promoSlideSchema = z.object({
  id: z.string().trim().min(1).max(64),
  category: z.enum(PROMO_SLIDE_CATEGORIES),
  eyebrow: z.string().trim().min(2, "Badge label is required.").max(50),
  title: z.string().trim().min(4, "Slide title is required.").max(120),
  description: z.string().trim().min(4, "Description is required.").max(320),
  ctaLabel: z.string().trim().min(2, "Button label is required.").max(40),
  highlights: z
    .array(z.string().trim().min(2).max(80))
    .min(1, "Add at least 1 highlight.")
    .max(5, "Keep at most 5 highlights."),
  theme: z.enum(PROMO_SLIDE_THEMES),
  enabled: z.boolean(),
});

export const updateSiteBrandingSchema = z.object({
  siteName: siteNameSchema,
  logoUrl: logoUrlSchema,
  faviconUrl: faviconUrlSchema,
  systemFeeCents: z
    .number()
    .int("System fee must be a whole cent amount.")
    .min(0, "System fee cannot be negative.")
    .max(100_000, "System fee cannot exceed ₱1,000.00."),
  minTransactionCents: z
    .number()
    .int("Minimum transaction must be a whole cent amount.")
    .min(0, "Minimum transaction cannot be negative.")
    .max(10_000_000, "Minimum transaction is too large."),
  promoSlides: z
    .array(promoSlideSchema)
    .min(1, "Keep at least 1 carousel slide.")
    .max(6, "Maximum 6 carousel slides allowed.")
    .refine(
      (slides) => slides.some((slide) => slide.enabled),
      "At least one carousel slide must be enabled.",
    ),
});
