import { Link, createFileRoute, useLoaderData } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AddToCartButton } from "@/components/storefront/add-to-cart-button";
import { PromoCarousel } from "@/components/storefront/promo-carousel";
import { authClient } from "@/lib/auth-client";
import {
  buildGoogleMapsSearchUrl,
  haversineDistanceKm,
} from "@/lib/validation/stores";
import { listProductsFn } from "@/server/functions/catalog";
import { listStoresFn } from "@/server/functions/stores";

type StorefrontCategory = "office_supplies" | "food";

export const Route = createFileRoute("/")({
  loader: async () => {
    try {
      const [items, storeList] = await Promise.all([
        listProductsFn({ data: {} }),
        listStoresFn({ data: { includeInactive: false } }),
      ]);
      const storefrontItems = items.filter(
        (entry) => entry.product.category !== "medicine",
      );
      return {
        items: storefrontItems,
        stores: storeList,
        catalogError: null as string | null,
      };
    } catch (err) {
      return {
        items: [],
        stores: [],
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
  const { items, stores, catalogError } = Route.useLoaderData();
  const { branding } = useLoaderData({ from: "__root__" });
  const { data: session } = authClient.useSession();

  const [selectedCategory, setSelectedCategory] = useState<
    StorefrontCategory | "all"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
    source: "gps" | "profile";
  } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  useEffect(() => {
    const user = session?.user as
      | { id?: string; latitude?: number | null; longitude?: number | null }
      | undefined;

    if (!user?.id) {
      setUserCoords((prev) => (prev?.source === "profile" ? null : prev));
      return;
    }

    if (
      typeof user.latitude === "number" &&
      typeof user.longitude === "number"
    ) {
      const profileLat = user.latitude;
      const profileLng = user.longitude;
      setUserCoords((prev) =>
        prev?.source === "gps"
          ? prev
          : { lat: profileLat, lng: profileLng, source: "profile" },
      );
    } else {
      setUserCoords((prev) => (prev?.source === "profile" ? null : prev));
    }
  }, [session?.user]);

  function handleFindNearby() {
    setLocationError(null);
    if (!navigator.geolocation) {
      setLocationError("Geolocation is not supported in your browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          source: "gps",
        });
        setLocating(false);
      },
      (err) => {
        setLocationError(
          err.message || "Unable to access your current location.",
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const sortedStores = useMemo(() => {
    const filtered = stores.filter((store) => {
      if (!normalizedQuery) {
        return true;
      }
      return `${store.name} ${store.description ?? ""} ${store.address}`
        .toLowerCase()
        .includes(normalizedQuery);
    });

    return filtered
      .map((store) => {
        const distanceKm =
          userCoords && store.latitude !== null && store.longitude !== null
            ? haversineDistanceKm(
                userCoords.lat,
                userCoords.lng,
                store.latitude,
                store.longitude,
              )
            : null;
        return { store, distanceKm };
      })
      .sort((a, b) => {
        if (a.distanceKm !== null && b.distanceKm !== null) {
          return a.distanceKm - b.distanceKm;
        }
        if (a.distanceKm !== null) return -1;
        if (b.distanceKm !== null) return 1;
        return 0;
      });
  }, [normalizedQuery, stores, userCoords]);

  const productCountByStore = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of items) {
      if (entry.product.storeId) {
        counts.set(
          entry.product.storeId,
          (counts.get(entry.product.storeId) ?? 0) + 1,
        );
      }
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    return items.filter((entry) => {
      if (
        selectedCategory !== "all" &&
        entry.product.category !== selectedCategory
      ) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      const haystack = [
        entry.product.name,
        entry.product.description,
        entry.store?.isActive ? entry.store.name : "",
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
            Search stores, food, or office supplies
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
            placeholder="Search carenderia stores, food, or office supplies..."
            className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#028187] focus:bg-white focus:outline-none"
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

      {stores.length > 0 ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
                {userCoords ? "Stores Near You" : "Carenderia & Partner Stores"}
              </h2>
              <p className="text-xs text-slate-600">
                Open a store to browse its full menu, or check its Google Maps location.
              </p>
            </div>

            <button
              type="button"
              disabled={locating}
              onClick={handleFindNearby}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              <span>{locating ? "Locating..." : userCoords ? "Refresh Nearest" : "Find Stores Near Me"}</span>
            </button>
          </div>

          {locationError ? (
            <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
              {locationError}
            </p>
          ) : null}

          {sortedStores.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center text-xs text-slate-500">
              No stores match your search.
            </div>
          ) : (
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {sortedStores.map(({ store, distanceKm }) => {
                const mapsUrl =
                  store.googleMapsUrl ??
                  buildGoogleMapsSearchUrl(
                    store.address,
                    store.latitude,
                    store.longitude,
                  );
                const itemCount = productCountByStore.get(store.id) ?? 0;

                return (
                  <article
                    key={store.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to="/stores/$slug"
                          params={{ slug: store.slug }}
                          className="text-base font-bold text-slate-900 hover:text-[#028187]"
                        >
                          {store.name}
                        </Link>
                        {distanceKm !== null ? (
                          <span className="shrink-0 rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#028187]">
                            {distanceKm < 1
                              ? `${Math.round(distanceKm * 1000)} m`
                              : `${distanceKm.toFixed(1)} km`}
                          </span>
                        ) : null}
                      </div>

                      {store.description ? (
                        <p className="mt-1 line-clamp-2 text-xs text-slate-600">
                          {store.description}
                        </p>
                      ) : null}

                      <p className="mt-2 line-clamp-1 text-[11px] text-slate-500">
                        {store.address}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-slate-600 hover:text-[#028187] hover:underline"
                      >
                        Google Map ↗
                      </a>
                      <Link
                        to="/stores/$slug"
                        params={{ slug: store.slug }}
                        className="rounded-lg bg-[#028187] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#02696e]"
                      >
                        Open Store ({itemCount}) →
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {showResultsSection ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-slate-900 sm:text-xl">
              Popular Items &amp; Supplies
            </h2>
            {selectedCategory !== "all" ? (
              <div className="flex items-center gap-3 text-xs text-slate-700">
                <span>
                  Showing:{" "}
                  <strong>
                    {selectedCategory === "office_supplies"
                      ? "Office Supplies"
                      : "Food"}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedCategory("all")}
                  className="font-semibold text-[#028187] hover:underline"
                >
                  Show all
                </button>
              </div>
            ) : null}
          </div>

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
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredItems.map(({ product, store, officeSupply }) => {
                const visibleStore = store && store.isActive ? store : null;
                const storeMapsUrl = visibleStore
                  ? (visibleStore.googleMapsUrl ??
                    buildGoogleMapsSearchUrl(
                      visibleStore.address,
                      visibleStore.latitude,
                      visibleStore.longitude,
                    ))
                  : null;
                const outOfStock =
                  product.stockQty !== null && product.stockQty <= 0;

                return (
                  <article
                    key={product.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-4"
                  >
                    <div className="flex items-start justify-between gap-3 sm:block">
                      {product.imageUrl ? (
                        <div className="order-2 h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:order-1 sm:mb-3 sm:aspect-square sm:h-auto sm:w-full">
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : null}

                      <div className="order-1 min-w-0 flex-1 sm:order-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                            {product.category === "office_supplies"
                              ? "Office Supplies"
                              : "Carenderia / Food"}
                          </span>
                          <span className="text-sm font-bold text-slate-900">
                            {formatPrice(product.priceCents)}
                          </span>
                        </div>

                        <h3 className="mt-2 text-base font-semibold text-slate-900">
                          {product.name}
                        </h3>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-600 sm:text-sm">
                          {product.description}
                        </p>

                        {visibleStore ? (
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                            <Link
                              to="/stores/$slug"
                              params={{ slug: visibleStore.slug }}
                              className="font-semibold text-slate-800 hover:text-[#028187] hover:underline"
                            >
                              {visibleStore.name}
                            </Link>
                            {storeMapsUrl ? (
                              <a
                                href={storeMapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-[#028187] hover:underline"
                              >
                                Map ↗
                              </a>
                            ) : null}
                          </div>
                        ) : null}

                        {officeSupply ? (
                          <p className="mt-2 text-xs text-slate-500">
                            Brand: {officeSupply.brand} · Pack of{" "}
                            {officeSupply.unitPackSize}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                      <span className="text-[11px] text-slate-500">
                        {product.stockQty !== null
                          ? outOfStock
                            ? "Out of stock"
                            : `${product.stockQty} in stock`
                          : "Available"}
                      </span>
                      <AddToCartButton
                        productId={product.id}
                        disabled={outOfStock}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
