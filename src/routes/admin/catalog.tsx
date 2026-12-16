import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { processProductImageFile } from "@/lib/image/product";
import { buildGoogleMapsSearchUrl, toSlug } from "@/lib/validation/stores";
import {
  createProductFn,
  listProductsFn,
  updateProductFn,
} from "@/server/functions/catalog";
import { getCurrentSubjectFn } from "@/server/functions/session";
import { listStoresFn } from "@/server/functions/stores";

const catalogSearchSchema = z.object({
  q: z.string().optional(),
});

export const Route = createFileRoute("/admin/catalog")({
  validateSearch: (search) => catalogSearchSchema.parse(search),
  beforeLoad: async () => {
    const subject = await getCurrentSubjectFn();
    if (!subject) {
      throw redirect({ to: "/admin/login" });
    }
    if (
      subject.role !== "superadmin" &&
      subject.role !== "admin" &&
      subject.role !== "inventory_manager"
    ) {
      throw redirect({ to: "/admin" });
    }
    return { subject };
  },
  loader: async () => {
    const [items, storeList] = await Promise.all([
      listProductsFn({ data: { includeInactive: true } }),
      listStoresFn({ data: { includeInactive: true } }),
    ]);
    return {
      items: items.filter((entry) => entry.product.category !== "medicine"),
      stores: storeList,
    };
  },
  component: AdminCatalogPage,
});

type CatalogLoaderEntry = ReturnType<typeof Route.useLoaderData>["items"][number];
type ActiveStoreOption = ReturnType<typeof Route.useLoaderData>["stores"][number];

function AdminCatalogPage() {
  const { items, stores } = Route.useLoaderData();
  const { q } = Route.useSearch();
  const router = useRouter();
  const normalizedSearch = (q ?? "").trim().toLowerCase();

  const filteredItems = useMemo(() => {
    if (!normalizedSearch) {
      return items;
    }
    return items.filter(({ product, store }) =>
      `${product.name} ${product.description} ${product.category} ${store?.name ?? ""}`
        .toLowerCase()
        .includes(normalizedSearch),
    );
  }, [items, normalizedSearch]);

  const [modalMode, setModalMode] = useState<
    | { type: "closed" }
    | { type: "create" }
    | { type: "edit"; entry: CatalogLoaderEntry }
  >({ type: "closed" });

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleToggleActive(productId: string, currentActive: boolean) {
    setErrorMessage(null);
    try {
      await updateProductFn({
        data: { productId, isActive: !currentActive },
      });
      await router.invalidate();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to update item.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Products</h1>
          <p className="text-xs text-slate-600">
            Manage carenderia/street food items and affordable office supplies.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMessage(null);
            setSuccessMessage(null);
            setModalMode({ type: "create" });
          }}
          className="inline-flex min-h-[40px] items-center rounded-lg bg-[#028187] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#02696e]"
        >
          + Add Product
        </button>
      </div>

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

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-6">
          <h2 className="text-sm font-semibold text-slate-900">
            Catalog Items ({filteredItems.length})
          </h2>
          {normalizedSearch ? (
            <span className="text-xs text-slate-500">
              Filtered by &ldquo;{q}&rdquo;
            </span>
          ) : null}
        </div>

        {filteredItems.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No food or office supplies match yet. Click <strong>+ Add Product</strong> to add one.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 sm:px-6">Product</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Store</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Stock</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right sm:px-6">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredItems.map((entry) => {
                  const { product, store } = entry;
                  const storeMapsUrl = store
                    ? (store.googleMapsUrl ??
                      buildGoogleMapsSearchUrl(
                        store.address,
                        store.latitude,
                        store.longitude,
                      ))
                    : null;

                  return (
                    <tr key={product.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 sm:px-6">
                        <div className="flex items-center gap-3">
                          {product.imageUrl ? (
                            <img
                              src={product.imageUrl}
                              alt={product.name}
                              className="h-12 w-12 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
                            />
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[10px] font-semibold text-slate-400">
                              No Photo
                            </div>
                          )}
                          <div className="min-w-0 max-w-xs">
                            <p className="truncate font-semibold text-slate-900">
                              {product.name}
                            </p>
                            <p className="line-clamp-1 text-[11px] text-slate-500">
                              {product.description}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            product.category === "office_supplies"
                              ? "bg-sky-50 text-sky-700"
                              : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {product.category === "office_supplies"
                            ? "Office Supplies"
                            : "Carenderia / Food"}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-slate-700">
                        {store ? (
                          <div>
                            <p className="font-medium text-slate-800">{store.name}</p>
                            {storeMapsUrl ? (
                              <a
                                href={storeMapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[11px] font-semibold text-[#028187] hover:underline"
                              >
                                Google Map ↗
                              </a>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 font-bold text-slate-900">
                        ₱{(product.priceCents / 100).toFixed(2)}
                      </td>

                      <td className="px-4 py-3 text-slate-600">
                        {product.stockQty !== null ? product.stockQty : "Optional"}
                      </td>

                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() =>
                            void handleToggleActive(product.id, product.isActive)
                          }
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            product.isActive
                              ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {product.isActive ? "Active" : "Hidden"}
                        </button>
                      </td>

                      <td className="px-4 py-3 text-right sm:px-6">
                        <button
                          type="button"
                          onClick={() => {
                            setErrorMessage(null);
                            setSuccessMessage(null);
                            setModalMode({ type: "edit", entry });
                          }}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalMode.type !== "closed" ? (
        <ProductFormModal
          initialEntry={modalMode.type === "edit" ? modalMode.entry : null}
          stores={stores}
          onClose={() => setModalMode({ type: "closed" })}
          onSaved={async (msg) => {
            setModalMode({ type: "closed" });
            setSuccessMessage(msg);
            await router.invalidate();
          }}
        />
      ) : null}
    </div>
  );
}

function ProductFormModal({
  initialEntry,
  stores,
  onClose,
  onSaved,
}: {
  initialEntry: CatalogLoaderEntry | null;
  stores: ActiveStoreOption[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const isEditing = initialEntry !== null;
  const initialProduct = initialEntry?.product;
  const initialCategory: "food" | "office_supplies" =
    initialProduct?.category === "office_supplies" ? "office_supplies" : "food";

  const selectableStores = useMemo(
    () =>
      stores.filter(
        (s) => s.isActive || (isEditing && s.id === initialProduct?.storeId),
      ),
    [isEditing, initialProduct?.storeId, stores],
  );
  const activeStores = useMemo(
    () => stores.filter((s) => s.isActive),
    [stores],
  );

  const [category, setCategory] = useState<"food" | "office_supplies">(
    initialCategory,
  );
  const [storeId, setStoreId] = useState<string>(
    initialProduct?.storeId ?? activeStores[0]?.id ?? "",
  );
  const [name, setName] = useState(initialProduct?.name ?? "");
  const [slug, setSlug] = useState(initialProduct?.slug ?? "");
  const [description, setDescription] = useState(initialProduct?.description ?? "");
  const [pricePesos, setPricePesos] = useState(
    initialProduct ? (initialProduct.priceCents / 100).toFixed(2) : "99.00",
  );
  const [stockQtyText, setStockQtyText] = useState(
    initialProduct?.stockQty !== null && initialProduct?.stockQty !== undefined
      ? String(initialProduct.stockQty)
      : "",
  );

  // Office supplies fields
  const [sku, setSku] = useState(initialEntry?.officeSupply?.sku ?? "");
  const [brand, setBrand] = useState(initialEntry?.officeSupply?.brand ?? "");
  const [unitPackSize, setUnitPackSize] = useState(
    initialEntry?.officeSupply
      ? String(initialEntry.officeSupply.unitPackSize)
      : "1",
  );

  // Image upload (single square-cropped compressed photo stored in Cloudflare R2)
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingImageDataUrl, setPendingImageDataUrl] = useState<string | null>(
    null,
  );
  const [removeExistingImage, setRemoveExistingImage] = useState(false);
  const [imageMeta, setImageMeta] = useState<{
    width: number;
    height: number;
    approxBytes: number;
  } | null>(null);
  const [processingImage, setProcessingImage] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting && !processingImage) {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, processingImage, submitting]);

  const previewImageUrl =
    pendingImageDataUrl ??
    (!removeExistingImage ? (initialProduct?.imageUrl ?? null) : null);

  async function handleImageSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    setModalError(null);
    setProcessingImage(true);
    try {
      const processed = await processProductImageFile(file);
      setPendingImageDataUrl(processed.dataUrl);
      setRemoveExistingImage(false);
      setImageMeta({
        width: processed.width,
        height: processed.height,
        approxBytes: processed.approxBytes,
      });
    } catch (err) {
      setModalError(
        err instanceof Error ? err.message : "Failed to process selected image.",
      );
    } finally {
      setProcessingImage(false);
    }
  }

  function handleRemoveImage() {
    setPendingImageDataUrl(null);
    setImageMeta(null);
    if (initialProduct?.imageUrl) {
      setRemoveExistingImage(true);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setModalError(null);
    setSubmitting(true);

    try {
      const priceCents = Math.round(Number(pricePesos) * 100);
      if (!Number.isFinite(priceCents) || priceCents <= 0) {
        throw new Error("Enter a valid price greater than zero.");
      }

      const trimmedStock = stockQtyText.trim();
      const parsedStockQty =
        trimmedStock.length === 0 ? null : Number(trimmedStock);
      if (
        parsedStockQty !== null &&
        (!Number.isInteger(parsedStockQty) || parsedStockQty < 0)
      ) {
        throw new Error("Stock quantity must be a whole number (0 or higher).");
      }

      const cleanSlug = toSlug(slug.trim() || name);
      if (cleanSlug.length < 2) {
        throw new Error("Product name or slug must contain at least 2 characters.");
      }

      if (category === "food" && !storeId) {
        throw new Error("Select a store for carenderia / food items.");
      }

      if (isEditing && initialProduct) {
        await updateProductFn({
          data: {
            productId: initialProduct.id,
            category,
            storeId: category === "food" ? storeId : null,
            name,
            slug: cleanSlug,
            description,
            priceCents,
            stockQty: parsedStockQty,
            ...(category === "office_supplies"
              ? {
                  sku,
                  brand,
                  unitPackSize: Number(unitPackSize) || 1,
                }
              : {}),
            ...(pendingImageDataUrl
              ? { imageDataUrl: pendingImageDataUrl }
              : {}),
            ...(removeExistingImage ? { removeImage: true } : {}),
          },
        });
        await onSaved("Product updated.");
      } else if (category === "food") {
        await createProductFn({
          data: {
            category: "food",
            storeId,
            name,
            slug: cleanSlug,
            description,
            priceCents,
            stockQty: parsedStockQty,
            perishable: true,
            storageRequirement: "ambient",
            allergens: [],
            shippingZones: ["PH"],
            ...(pendingImageDataUrl
              ? { imageDataUrl: pendingImageDataUrl }
              : {}),
          },
        });
        await onSaved("Product added to catalog.");
      } else {
        await createProductFn({
          data: {
            category: "office_supplies",
            name,
            slug: cleanSlug,
            description,
            priceCents,
            stockQty: parsedStockQty,
            sku,
            brand,
            unitPackSize: Number(unitPackSize) || 1,
            bulkEligible: true,
            departmentEligible: true,
            ...(pendingImageDataUrl
              ? { imageDataUrl: pendingImageDataUrl }
              : {}),
          },
        });
        await onSaved("Product added to catalog.");
      }
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to save product.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting && !processingImage) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-modal-title"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="product-modal-title" className="text-lg font-bold text-slate-900">
              {isEditing ? "Edit Product" : "Add New Item"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isEditing
                ? "Update item details or replace its product photo."
                : "Add a carenderia meal or office supply listing."}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting || processingImage}
            aria-label="Close product modal"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="product-category"
                className="block text-xs font-semibold text-slate-700"
              >
                Category
              </label>
              <select
                id="product-category"
                value={category}
                onChange={(e) => {
                  const nextCat = e.target.value as "food" | "office_supplies";
                  setCategory(nextCat);
                  if (nextCat === "food" && !storeId) {
                    setStoreId(activeStores[0]?.id ?? "");
                  }
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
              >
                <option value="food">Carenderia / Food</option>
                <option value="office_supplies">Office Supplies</option>
              </select>
            </div>

            {category === "food" ? (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="product-store"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Store
                  </label>
                  <Link
                    to="/admin/stores"
                    onClick={onClose}
                    className="text-[11px] font-semibold text-[#028187] hover:underline"
                  >
                    Manage stores →
                  </Link>
                </div>
                {selectableStores.length === 0 ? (
                  <p className="mt-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    No active stores yet. Add a store first.
                  </p>
                ) : (
                  <select
                    id="product-store"
                    required
                    value={storeId}
                    onChange={(e) => setStoreId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
                  >
                    <option value="">Select a store...</option>
                    {selectableStores.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.isActive ? s.name : `${s.name} (Hidden)`}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : null}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                {previewImageUrl ? (
                  <img
                    src={previewImageUrl}
                    alt={name || "Product preview"}
                    className="h-20 w-20 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
                  />
                ) : (
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-[11px] font-medium text-slate-400">
                    1 Photo
                  </div>
                )}

                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Product Photo (optional, 1 max)
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Auto-cropped square and compressed for mobile view, stored in R2.
                  </p>
                  {imageMeta ? (
                    <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                      Ready: {imageMeta.width}×{imageMeta.height} ·{" "}
                      {Math.max(1, Math.round(imageMeta.approxBytes / 1024))} KB
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => void handleImageSelected(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={processingImage || submitting}
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {processingImage
                    ? "Processing..."
                    : previewImageUrl
                      ? "Replace Photo"
                      : "Upload Photo"}
                </button>
                {previewImageUrl ? (
                  <button
                    type="button"
                    disabled={processingImage || submitting}
                    onClick={handleRemoveImage}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="product-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Name
              </label>
              <input
                id="product-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={
                  category === "food"
                    ? "Pork Adobo with Rice"
                    : "A4 Bond Paper (500 Sheets)"
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="product-slug"
                className="block text-xs font-semibold text-slate-700"
              >
                URL Slug (optional)
              </label>
              <input
                id="product-slug"
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="auto-generated-from-name"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="product-price"
                className="block text-xs font-semibold text-slate-700"
              >
                Price (₱)
              </label>
              <input
                id="product-price"
                type="number"
                step="0.01"
                min="1"
                required
                value={pricePesos}
                onChange={(e) => setPricePesos(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="product-stock"
                className="block text-xs font-semibold text-slate-700"
              >
                Stock Quantity (optional)
              </label>
              <input
                id="product-stock"
                type="number"
                min="0"
                value={stockQtyText}
                onChange={(e) => setStockQtyText(e.target.value)}
                placeholder="Leave blank if untracked"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="product-description"
              className="block text-xs font-semibold text-slate-700"
            >
              Description
            </label>
            <textarea
              id="product-description"
              rows={2}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe portion size, flavor, or pack specs..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
            />
          </div>

          {category === "office_supplies" ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="product-sku"
                  className="block text-xs font-semibold text-slate-700"
                >
                  SKU
                </label>
                <input
                  id="product-sku"
                  type="text"
                  required
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="OFF-PAPER-A4"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="product-brand"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Brand
                </label>
                <input
                  id="product-brand"
                  type="text"
                  required
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="PaperOne"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="product-pack"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Unit Pack Size
                </label>
                <input
                  id="product-pack"
                  type="number"
                  min="1"
                  required
                  value={unitPackSize}
                  onChange={(e) => setUnitPackSize(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
                />
              </div>
            </div>
          ) : null}

          {modalError ? (
            <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
              {modalError}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={submitting || processingImage}
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                processingImage ||
                (category === "food" && selectableStores.length === 0)
              }
              className="min-h-[40px] rounded-lg bg-[#028187] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#02696e] disabled:opacity-50"
            >
              {submitting
                ? "Saving..."
                : isEditing
                  ? "Save Changes"
                  : "Add Item"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
