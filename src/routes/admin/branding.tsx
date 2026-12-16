import { useForm } from "@tanstack/react-form";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { type ChangeEvent, type FormEvent, useEffect, useState } from "react";
import {
  DEFAULT_PROMO_SLIDES,
  DEFAULT_SITE_BRANDING,
  PROMO_SLIDE_CATEGORIES,
  PROMO_SLIDE_THEMES,
  type PromoSlideConfig,
  faviconUrlSchema,
  logoUrlSchema,
  siteNameSchema,
  updateSiteBrandingSchema,
} from "@/lib/validation/branding";
import { extractFieldError } from "@/lib/validation/auth";
import { getSiteSettingsFn, updateSiteSettingsFn } from "@/server/functions/branding";
import { getCurrentSubjectFn } from "@/server/functions/session";

export const Route = createFileRoute("/admin/branding")({
  beforeLoad: async () => {
    const subject = await getCurrentSubjectFn();
    if (!subject) {
      throw redirect({ to: "/admin/login" });
    }
    if (subject.role !== "superadmin" && subject.role !== "admin") {
      throw redirect({ to: "/admin" });
    }
    return { subject };
  },
  loader: async () => {
    const branding = await getSiteSettingsFn();
    return { branding };
  },
  component: AdminBrandingPage,
});

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read selected file."));
      }
    };
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.readAsDataURL(file);
  });
}

function AdminBrandingPage() {
  const { branding } = Route.useLoaderData();
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const form = useForm({
    defaultValues: {
      siteName: branding.siteName,
      logoUrl: branding.logoUrl,
      faviconUrl: branding.faviconUrl,
      systemFeeCents: branding.systemFeeCents,
      minTransactionCents: branding.minTransactionCents,
      promoSlides: branding.promoSlides.map((slide) => ({
        ...slide,
        highlights: [...slide.highlights],
      })),
    },
    validators: {
      onSubmit: updateSiteBrandingSchema,
    },
    onSubmit: async ({ value }) => {
      setErrorMessage(null);
      setSuccessMessage(null);
      try {
        const parsed = updateSiteBrandingSchema.parse(value);
        await updateSiteSettingsFn({ data: parsed });
        await router.invalidate();
        setSuccessMessage("Site branding and storefront carousel updated.");
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to save branding settings.",
        );
      }
    },
  });

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    void form.handleSubmit();
  }

  async function handleImageUpload(
    event: ChangeEvent<HTMLInputElement>,
    kind: "logo" | "favicon",
    onValue: (url: string) => void,
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);

    const maxBytes = kind === "logo" ? 250 * 1024 : 64 * 1024;
    if (file.size > maxBytes) {
      setErrorMessage(
        kind === "logo"
          ? "Logo upload must be 250 KB or smaller."
          : "Favicon upload must be 64 KB or smaller.",
      );
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      const schema = kind === "logo" ? logoUrlSchema : faviconUrlSchema;
      const result = schema.safeParse(dataUrl);
      if (!result.success) {
        setErrorMessage(result.error.issues[0]?.message ?? "Unsupported image file.");
        return;
      }
      onValue(result.data);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Image upload failed.");
    }
  }

  function handleResetDefaults() {
    setErrorMessage(null);
    setSuccessMessage(null);
    form.setFieldValue("siteName", DEFAULT_SITE_BRANDING.siteName);
    form.setFieldValue("logoUrl", DEFAULT_SITE_BRANDING.logoUrl);
    form.setFieldValue("faviconUrl", DEFAULT_SITE_BRANDING.faviconUrl);
    form.setFieldValue("systemFeeCents", DEFAULT_SITE_BRANDING.systemFeeCents);
    form.setFieldValue(
      "minTransactionCents",
      DEFAULT_SITE_BRANDING.minTransactionCents,
    );
    form.setFieldValue(
      "promoSlides",
      DEFAULT_PROMO_SLIDES.map((s) => ({ ...s, highlights: [...s.highlights] })),
    );
  }

  function updateSlide(
    index: number,
    updater: (slide: PromoSlideConfig) => PromoSlideConfig,
  ) {
    const current = form.getFieldValue("promoSlides");
    const next = current.map((slide, i) => (i === index ? updater(slide) : slide));
    form.setFieldValue("promoSlides", next);
  }

  function handleAddSlide() {
    const current = form.getFieldValue("promoSlides");
    if (current.length >= 6) {
      return;
    }
    const nextSlide: PromoSlideConfig = {
      id: `slide-${Date.now()}`,
      category: "food",
      eyebrow: "New Promo",
      title: "Fresh carenderia favorites & office essentials",
      description: "Delivered straight to your home with less hassle.",
      ctaLabel: "Browse Now",
      highlights: ["Budget-friendly prices", "Delivered to your door"],
      theme: "amber",
      enabled: true,
    };
    form.setFieldValue("promoSlides", [...current, nextSlide]);
  }

  function handleRemoveSlide(index: number) {
    const current = form.getFieldValue("promoSlides");
    if (current.length <= 1) {
      return;
    }
    form.setFieldValue(
      "promoSlides",
      current.filter((_, i) => i !== index),
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">CMS</h1>
        <p className="text-xs text-slate-600">
          Customize your site title, logo, browser favicon, and Office Supplies / Food
          carousel promotions.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={handleFormSubmit}
          noValidate
          className="lg:col-span-2 space-y-6"
        >
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
            <h2 className="text-base font-semibold text-slate-900">
              Logo, Favicon &amp; Site Title
            </h2>

            <form.Field
              name="siteName"
              validators={{
                onChange: siteNameSchema,
              }}
            >
              {(field) => {
                const fieldError = extractFieldError(field.state.meta.errors);
                return (
                  <div>
                    <label
                      htmlFor="branding-site-name"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Site Name
                    </label>
                    <input
                      id="branding-site-name"
                      name={field.name}
                      type="text"
                      required
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      aria-invalid={Boolean(fieldError)}
                      className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                        fieldError
                          ? "border-rose-400 focus:border-rose-600"
                          : "border-slate-300 focus:border-emerald-600"
                      }`}
                      placeholder="Enjap"
                    />
                    {fieldError ? (
                      <p className="mt-1 text-xs text-rose-600">{fieldError}</p>
                    ) : null}
                  </div>
                );
              }}
            </form.Field>

            <form.Field
              name="logoUrl"
              validators={{
                onChange: logoUrlSchema,
              }}
            >
              {(field) => {
                const fieldError = extractFieldError(field.state.meta.errors);
                return (
                  <div className="space-y-2">
                    <label
                      htmlFor="branding-logo-url"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Website Logo (URL or Upload PNG/JPG/WebP)
                    </label>
                    <input
                      id="branding-logo-url"
                      name={field.name}
                      type="text"
                      required
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      aria-invalid={Boolean(fieldError)}
                      className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                        fieldError
                          ? "border-rose-400 focus:border-rose-600"
                          : "border-slate-300 focus:border-emerald-600"
                      }`}
                      placeholder="/images/enjap-logo.png"
                    />
                    <div className="flex items-center gap-3">
                      <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                        Upload Logo Image
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="sr-only"
                          onChange={(e) =>
                            void handleImageUpload(e, "logo", field.handleChange)
                          }
                        />
                      </label>
                      <span className="text-[11px] text-slate-500">
                        PNG, JPG, WebP (up to 250 KB)
                      </span>
                    </div>
                    {fieldError ? (
                      <p className="text-xs text-rose-600">{fieldError}</p>
                    ) : null}
                  </div>
                );
              }}
            </form.Field>

            <form.Field
              name="faviconUrl"
              validators={{
                onChange: faviconUrlSchema,
              }}
            >
              {(field) => {
                const fieldError = extractFieldError(field.state.meta.errors);
                return (
                  <div className="space-y-2">
                    <label
                      htmlFor="branding-favicon-url"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Favicon (URL or Upload PNG/ICO/WebP)
                    </label>
                    <input
                      id="branding-favicon-url"
                      name={field.name}
                      type="text"
                      required
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      aria-invalid={Boolean(fieldError)}
                      className={`w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                        fieldError
                          ? "border-rose-400 focus:border-rose-600"
                          : "border-slate-300 focus:border-emerald-600"
                      }`}
                      placeholder="/favicon.png"
                    />
                    <div className="flex items-center gap-3">
                      <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                        Upload Favicon
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/x-icon,.ico"
                          className="sr-only"
                          onChange={(e) =>
                            void handleImageUpload(e, "favicon", field.handleChange)
                          }
                        />
                      </label>
                      <span className="text-[11px] text-slate-500">
                        Square PNG or ICO (up to 64 KB)
                      </span>
                    </div>
                    {fieldError ? (
                      <p className="text-xs text-rose-600">{fieldError}</p>
                    ) : null}
                  </div>
                );
              }}
            </form.Field>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Checkout System Fee &amp; Minimum Order
              </h2>
              <p className="text-xs text-slate-500">
                Customize the flat system fee per transaction and minimum order subtotal.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <form.Field name="systemFeeCents">
                {(field) => (
                  <PesoCentsField
                    id="branding-system-fee"
                    label="System Fee (₱)"
                    cents={field.state.value}
                    maxPesos={1000}
                    error={extractFieldError(field.state.meta.errors)}
                    onChangeCents={field.handleChange}
                    onBlur={field.handleBlur}
                  />
                )}
              </form.Field>

              <form.Field name="minTransactionCents">
                {(field) => (
                  <PesoCentsField
                    id="branding-min-tx"
                    label="Minimum Order Subtotal (₱)"
                    cents={field.state.value}
                    maxPesos={100000}
                    error={extractFieldError(field.state.meta.errors)}
                    onChangeCents={field.handleChange}
                    onBlur={field.handleBlur}
                  />
                )}
              </form.Field>
            </div>
          </div>

          <form.Field name="promoSlides">
            {(field) => {
              const slides = field.state.value;
              const slidesError = extractFieldError(field.state.meta.errors);
              return (
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900">
                        Carousel Slides (Office Supplies &amp; Food)
                      </h2>
                      <p className="text-xs text-slate-500">
                        Customize the promotional banners shown on the homepage.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={slides.length >= 6}
                      onClick={handleAddSlide}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      + Add Slide
                    </button>
                  </div>

                  {slidesError ? (
                    <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
                      {slidesError}
                    </p>
                  ) : null}

                  <div className="space-y-4">
                    {slides.map((slide, idx) => (
                      <div
                        key={slide.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                            <input
                              type="checkbox"
                              checked={slide.enabled}
                              onChange={(e) =>
                                updateSlide(idx, (s) => ({
                                  ...s,
                                  enabled: e.target.checked,
                                }))
                              }
                              className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                            />
                            <span>
                              Slide {idx + 1}: {slide.eyebrow || "Untitled"}
                            </span>
                          </label>
                          {slides.length > 1 ? (
                            <button
                              type="button"
                              onClick={() => handleRemoveSlide(idx)}
                              className="text-xs font-semibold text-rose-600 hover:underline"
                            >
                              Remove
                            </button>
                          ) : null}
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Badge Label
                            </label>
                            <input
                              type="text"
                              value={slide.eyebrow}
                              onChange={(e) =>
                                updateSlide(idx, (s) => ({
                                  ...s,
                                  eyebrow: e.target.value,
                                }))
                              }
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Target Category
                            </label>
                            <select
                              value={slide.category}
                              onChange={(e) =>
                                updateSlide(idx, (s) => ({
                                  ...s,
                                  category: e.target
                                    .value as PromoSlideConfig["category"],
                                }))
                              }
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
                            >
                              {PROMO_SLIDE_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat === "office_supplies"
                                    ? "Office Supplies"
                                    : cat === "food"
                                      ? "Food"
                                      : "All"}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Theme Color
                            </label>
                            <select
                              value={slide.theme}
                              onChange={(e) =>
                                updateSlide(idx, (s) => ({
                                  ...s,
                                  theme: e.target.value as PromoSlideConfig["theme"],
                                }))
                              }
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
                            >
                              {PROMO_SLIDE_THEMES.map((theme) => (
                                <option key={theme} value={theme}>
                                  {theme}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Headline
                          </label>
                          <input
                            type="text"
                            value={slide.title}
                            onChange={(e) =>
                              updateSlide(idx, (s) => ({ ...s, title: e.target.value }))
                            }
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Description
                          </label>
                          <textarea
                            rows={2}
                            value={slide.description}
                            onChange={(e) =>
                              updateSlide(idx, (s) => ({
                                ...s,
                                description: e.target.value,
                              }))
                            }
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
                          />
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Button Label
                            </label>
                            <input
                              type="text"
                              value={slide.ctaLabel}
                              onChange={(e) =>
                                updateSlide(idx, (s) => ({
                                  ...s,
                                  ctaLabel: e.target.value,
                                }))
                              }
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600">
                              Bullet Highlights (one per line)
                            </label>
                            <textarea
                              rows={3}
                              value={slide.highlights.join("\n")}
                              onChange={(e) => {
                                const lines = e.target.value
                                  .split("\n")
                                  .map((line) => line.trim())
                                  .filter(Boolean);
                                updateSlide(idx, (s) => ({
                                  ...s,
                                  highlights: lines.length > 0 ? lines : [""],
                                }));
                              }}
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-600 focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }}
          </form.Field>

          {successMessage ? (
            <p className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
              {successMessage}
            </p>
          ) : null}

          {errorMessage ? (
            <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
              {errorMessage}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="min-h-[40px] w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:w-auto"
            >
              Reset to default
            </button>

            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) => (
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="min-h-[40px] w-full rounded-lg bg-[#028187] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#02696e] disabled:opacity-50 sm:w-auto"
                >
                  {isSubmitting ? "Saving..." : "Save Storefront CMS"}
                </button>
              )}
            </form.Subscribe>
          </div>
        </form>

        <form.Subscribe selector={(state) => state.values}>
          {(values) => (
            <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
              <h2 className="text-sm font-semibold text-slate-900">Live Preview</h2>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-500">Browser Tab</p>
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-800">
                  <img
                    src={values.faviconUrl}
                    alt="Favicon preview"
                    className="h-4 w-4 shrink-0 object-contain"
                  />
                  <span className="truncate font-medium">
                    {values.siteName || DEFAULT_SITE_BRANDING.siteName}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-500">Header Logo</p>
                <div className="flex items-center rounded-lg border border-slate-200 bg-white p-3">
                  <img
                    src={values.logoUrl}
                    alt="Header logo preview"
                    className="h-9 w-auto max-w-[180px] object-contain"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-500">Login / Setup Logo</p>
                <div className="flex justify-center rounded-lg border border-slate-200 bg-slate-50 p-5">
                  <img
                    src={values.logoUrl}
                    alt="Centered logo preview"
                    className="h-14 w-auto max-w-[220px] object-contain"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-500">Active Slides</p>
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {values.promoSlides
                    .filter((s) => s.enabled)
                    .map((s) => (
                      <li key={s.id} className="truncate">
                        • <strong>{s.eyebrow}</strong>: {s.title}
                      </li>
                    ))}
                </ul>
              </div>
            </aside>
          )}
        </form.Subscribe>
      </div>
    </div>
  );
}

function PesoCentsField({
  id,
  label,
  cents,
  maxPesos,
  error,
  onChangeCents,
  onBlur,
}: {
  id: string;
  label: string;
  cents: number;
  maxPesos: number;
  error: string | null;
  onChangeCents: (nextCents: number) => void;
  onBlur: () => void;
}) {
  const [rawText, setRawText] = useState(() => (cents / 100).toFixed(2));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setRawText((cents / 100).toFixed(2));
    }
  }, [cents, focused]);

  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700">
        {label}
      </label>
      <input
        id={id}
        type="number"
        step="0.01"
        min="0"
        max={maxPesos}
        value={rawText}
        onFocus={() => setFocused(true)}
        onChange={(e) => {
          const val = e.target.value;
          setRawText(val);
          if (val.trim() === "") {
            onChangeCents(-1);
            return;
          }
          const pesos = Number(val);
          onChangeCents(
            Number.isFinite(pesos) ? Math.round(pesos * 100) : -1,
          );
        }}
        onBlur={() => {
          setFocused(false);
          onBlur();
          if (cents >= 0) {
            setRawText((cents / 100).toFixed(2));
          }
        }}
        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
      />
      {error ? <p className="mt-1 text-xs text-rose-600">{error}</p> : null}
    </div>
  );
}
