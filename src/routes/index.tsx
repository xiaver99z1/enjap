import { createFileRoute, useLoaderData } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { PromoCarousel } from "@/components/storefront/promo-carousel";
import { listProductsFn } from "@/server/functions/catalog";

type StorefrontCategory = "office_supplies" | "food";

export const Route = createFileRoute("/")({
  loader: async () => {
    try {
      const items = await listProductsFn({ data: {} });
      const storefrontItems = items.filter(
        (entry) => entry.product.category !== "medicine",
      );
      return { items: storefrontItems, catalogError: null as string | null };
    } catch (err) {
      return {
        items: [],
        catalogError:
          err instanceof Error ? err.message : "Catalog temporarily unavailable.",
      };
    }
  },
  component: HomePage,
});

function formatPrice(priceCents: number): string {
  return `₱${(priceCents / 100).toFixed(2)}`;
}

function HomePage() {
  const { items, catalogError } = Route.useLoaderData();
  const { branding } = useLoaderData({ from: "__root__" });
  const [selectedCategory, setSelectedCategory] = useState<StorefrontCategory | "all">(
    "all",
  );
  const [searchQuery, setSearchQuery] = useState("");

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredItems = useMemo(() => {
    return items.filter((entry) => {
      if (selectedCategory !== "all" && entry.product.category !== selectedCategory) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      const haystack = [
        entry.product.name,
        entry.product.description,
        entry.officeSupply?.brand ?? "",
        entry.officeSupply?.sku ?? "",
        ...(entry.food?.allergens ?? []),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [items, normalizedQuery, selectedCategory]);

  const showResultsSection =
    Boolean(catalogError) || items.length > 0 || normalizedQuery.length > 0;

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative">
          <label htmlFor="storefront-search" className="sr-only">
            Search food or office supplies
          </label>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-slate-400"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </span>
          <input
            id="storefront-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search food, carenderia meals, street food, or office supplies..."
            className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none"
          />
          {searchQuery.length > 0 ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery("")}
              className="absolute inset-y-0 right-2.5 flex items-center px-1.5 text-xs font-semibold text-slate-400 hover:text-slate-700"
            >
              ✕
            </button>
          ) : null}
        </div>
      </section>

      <PromoCarousel
        slides={branding.promoSlides}
        onSelectCategory={setSelectedCategory}
      />

      {showResultsSection ? (
        <section className="space-y-4">
          {selectedCategory !== "all" ? (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs text-slate-700">
              <span>
                Showing:{" "}
                <strong>
                  {selectedCategory === "office_supplies" ? "Office Supplies" : "Food"}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setSelectedCategory("all")}
                className="font-semibold text-emerald-700 hover:underline"
              >
                Show all
              </button>
            </div>
          ) : null}

          {catalogError ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-semibold">Store items temporarily unavailable</p>
              <p className="mt-1 text-xs text-amber-800">{catalogError}</p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-600">
              No matching food or office supplies found
              {normalizedQuery ? ` for “${searchQuery.trim()}”` : ""}.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredItems.map(({ product, food, officeSupply }) => (
                <article
                  key={product.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {product.category === "office_supplies" ? "Office Supplies" : "Food"}
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        {formatPrice(product.priceCents)}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-semibold text-slate-900">
                      {product.name}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">{product.description}</p>

                    {food ? (
                      <div className="mt-3 space-y-1 text-xs text-slate-500">
                        <p>Storage: {food.storageRequirement}</p>
                      </div>
                    ) : null}

                    {officeSupply ? (
                      <div className="mt-3 space-y-1 text-xs text-slate-500">
                        <p>
                          Brand: {officeSupply.brand} · Pack of {officeSupply.unitPackSize}
                        </p>
                      </div>
                    ) : null}
                  </div>

                  <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                    {product.stockQty} in stock
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
