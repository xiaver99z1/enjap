import { Link, createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { AddToCartButton } from "@/components/storefront/add-to-cart-button";
import { buildGoogleMapsSearchUrl } from "@/lib/validation/stores";
import { getStoreWithProductsFn } from "@/server/functions/stores";

export const Route = createFileRoute("/stores/$slug")({
  loader: async ({ params }) => {
    const result = await getStoreWithProductsFn({
      data: { slug: params.slug },
    });
    return { storeData: result };
  },
  component: StoreDetailPage,
});

function StoreDetailPage() {
  const { storeData } = Route.useLoaderData();
  const [query, setQuery] = useState("");

  const filteredProducts = useMemo(() => {
    if (!storeData) {
      return [];
    }
    const q = query.trim().toLowerCase();
    if (!q) {
      return storeData.products;
    }
    return storeData.products.filter((p) =>
      `${p.name} ${p.description}`.toLowerCase().includes(q),
    );
  }, [query, storeData]);

  if (!storeData) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">Store not found</h1>
        <p className="mt-2 text-xs text-slate-600">
          This store is currently unavailable or may have been hidden.
        </p>
        <Link
          to="/"
          className="mt-4 inline-flex rounded-lg bg-[#028187] px-4 py-2 text-xs font-semibold text-white hover:bg-[#02696e]"
        >
          ← Back to Stores
        </Link>
      </div>
    );
  }

  const { store } = storeData;
  const mapsUrl =
    store.googleMapsUrl ??
    buildGoogleMapsSearchUrl(store.address, store.latitude, store.longitude);

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/"
          className="inline-flex items-center text-xs font-semibold text-[#028187] hover:underline"
        >
          ← Back to all stores
        </Link>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="space-y-2">
            <span className="inline-flex rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#028187]">
              Partner Store
            </span>
            <h1 className="text-2xl font-bold text-slate-900">{store.name}</h1>
            {store.description ? (
              <p className="max-w-2xl text-sm text-slate-600">
                {store.description}
              </p>
            ) : null}
            <p className="text-xs text-slate-500">
              Location: <span className="font-medium text-slate-700">{store.address}</span>
            </p>
          </div>

          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 shadow-2xs transition-colors hover:bg-slate-50"
          >
            View on Google Maps ↗
          </a>
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">
            Menu &amp; Products ({filteredProducts.length})
          </h2>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search in ${store.name}...`}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#028187] focus:outline-none sm:w-64"
          />
        </div>

        {filteredProducts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">
            No products listed in this store yet.
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProducts.map((product) => {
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
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
                          {product.category === "office_supplies"
                            ? "Office Supplies"
                            : "Food"}
                        </span>
                        <span className="text-sm font-bold text-slate-900">
                          ₱{(product.priceCents / 100).toFixed(2)}
                        </span>
                      </div>
                      <h3 className="mt-2 text-base font-semibold text-slate-900">
                        {product.name}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-600 sm:text-sm">
                        {product.description}
                      </p>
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
    </div>
  );
}
