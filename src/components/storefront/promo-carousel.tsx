import { useEffect, useState } from "react";
import type { PromoSlideConfig } from "@/lib/validation/branding";

const THEME_STYLES: Record<
  PromoSlideConfig["theme"],
  { accentClass: string; badgeClass: string }
> = {
  amber: {
    accentClass: "from-amber-50 via-orange-50 to-white border-amber-200",
    badgeClass: "bg-amber-100 text-amber-800",
  },
  sky: {
    accentClass: "from-sky-50 via-cyan-50 to-white border-sky-200",
    badgeClass: "bg-sky-100 text-sky-800",
  },
  emerald: {
    accentClass: "from-emerald-50 via-teal-50 to-white border-emerald-200",
    badgeClass: "bg-emerald-100 text-emerald-800",
  },
};

export function PromoCarousel({
  slides,
  onSelectCategory,
}: {
  slides: readonly PromoSlideConfig[];
  onSelectCategory: (category: "all" | "office_supplies" | "food") => void;
}) {
  const visibleSlides = slides.filter((slide) => slide.enabled);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const safeLength = visibleSlides.length;

  useEffect(() => {
    if (activeIndex >= safeLength && safeLength > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, safeLength]);

  useEffect(() => {
    if (paused || safeLength <= 1) {
      return;
    }
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % safeLength);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [paused, safeLength]);

  if (safeLength === 0) {
    return null;
  }

  const currentSlide = visibleSlides[activeIndex % safeLength] ?? visibleSlides[0]!;
  const style = THEME_STYLES[currentSlide.theme] ?? THEME_STYLES.emerald;

  function handlePrev() {
    setActiveIndex((prev) => (prev - 1 + safeLength) % safeLength);
  }

  function handleNext() {
    setActiveIndex((prev) => (prev + 1) % safeLength);
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured promotions"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br p-5 shadow-sm transition-colors sm:p-8 ${style.accentClass}`}
    >
      <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
        <div className="max-w-2xl space-y-3">
          <span
            className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${style.badgeClass}`}
          >
            {currentSlide.eyebrow}
          </span>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {currentSlide.title}
          </h1>
          <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
            {currentSlide.description}
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => onSelectCategory(currentSlide.category)}
              className="min-h-[40px] w-full rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 sm:w-auto"
            >
              {currentSlide.ctaLabel}
            </button>
          </div>
        </div>

        <ul className="space-y-2 rounded-xl border border-white/80 bg-white/80 p-4 text-xs font-medium text-slate-700 shadow-xs backdrop-blur-xs lg:w-72">
          {currentSlide.highlights.map((item, idx) => (
            <li key={`${currentSlide.id}-${idx}`} className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      {safeLength > 1 ? (
        <div className="mt-6 flex items-center justify-between gap-4">
          <div
            className="flex items-center gap-2"
            role="tablist"
            aria-label="Slide navigation"
          >
            {visibleSlides.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={index === activeIndex}
                aria-label={`Show slide ${index + 1}: ${slide.eyebrow}`}
                onClick={() => setActiveIndex(index)}
                className={`h-2 rounded-full transition-all ${
                  index === activeIndex
                    ? "w-6 bg-slate-900"
                    : "w-2 bg-slate-300 hover:bg-slate-400"
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous slide"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next slide"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-100"
            >
              ›
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
