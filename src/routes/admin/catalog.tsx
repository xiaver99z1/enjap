import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { type FormEvent, useMemo, useState } from "react";
import { z } from "zod";
import {
  createProductFn,
  listProductsFn,
  updateProductFn,
} from "@/server/functions/catalog";
import { getCurrentSubjectFn } from "@/server/functions/session";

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
    const items = await listProductsFn({ data: { includeInactive: true } });
    return {
      items: items.filter((entry) => entry.product.category !== "medicine"),
    };
  },
  component: AdminCatalogPage,
});

function AdminCatalogPage() {
  const { items } = Route.useLoaderData();
  const { q } = Route.useSearch();
  const router = useRouter();
  const normalizedSearch = (q ?? "").trim().toLowerCase();
  const filteredItems = useMemo(() => {
    if (!normalizedSearch) {
      return items;
    }
    return items.filter(({ product }) =>
      `${product.name} ${product.description} ${product.category}`
        .toLowerCase()
        .includes(normalizedSearch),
    );
  }, [items, normalizedSearch]);
  const [category, setCategory] = useState<"food" | "office_supplies">("food");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [pricePesos, setPricePesos] = useState("99.00");
  const [stockQty, setStockQty] = useState("20");

  // Food fields
  const [perishable, setPerishable] = useState(true);
  const [storageRequirement, setStorageRequirement] = useState<
    "ambient" | "chilled" | "frozen"
  >("ambient");
  const [expiryDate, setExpiryDate] = useState(() => {
    const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    return nextWeek.toISOString().slice(0, 10);
  });

  // Office supplies fields
  const [sku, setSku] = useState("");
  const [brand, setBrand] = useState("");
  const [unitPackSize, setUnitPackSize] = useState("1");

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleCreateProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);
    setSubmitting(true);

    try {
      const priceCents = Math.round(Number(pricePesos) * 100);
      const qty = Number(stockQty);
      const cleanSlug =
        slug.trim() ||
        name
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");

      if (category === "food") {
        await createProductFn({
          data: {
            category: "food",
            name,
            slug: cleanSlug,
            description,
            priceCents,
            stockQty: qty,
            perishable,
            storageRequirement,
            expiryDate: new Date(`${expiryDate}T23:59:59.000Z`).toISOString(),
            allergens: [],
            shippingZones: ["PH"],
          },
        });
      } else {
        await createProductFn({
          data: {
            category: "office_supplies",
            name,
            slug: cleanSlug,
            description,
            priceCents,
            stockQty: qty,
            sku,
            brand,
            unitPackSize: Number(unitPackSize) || 1,
            bulkEligible: true,
            departmentEligible: true,
          },
        });
      }

      setName("");
      setSlug("");
      setDescription("");
      setSku("");
      setBrand("");
      setSuccessMessage("Product added to catalog.");
      await router.invalidate();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to add product.");
    } finally {
      setSubmitting(false);
    }
  }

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
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Products
        </h1>
        <p className="text-xs text-slate-600">
          Add and manage carenderia/street food items and affordable office supplies.
        </p>
      </div>

      <form
        onSubmit={handleCreateProduct}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Add New Item</h2>
          <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setCategory("food")}
              className={`rounded-md px-3 py-1.5 ${
                category === "food" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
              }`}
            >
              Carenderia / Food
            </button>
            <button
              type="button"
              onClick={() => setCategory("office_supplies")}
              className={`rounded-md px-3 py-1.5 ${
                category === "office_supplies"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Office Supplies
            </button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                category === "food"
                  ? "Pork Adobo with Rice"
                  : "A4 Bond Paper (500 Sheets)"
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              URL Slug (optional)
            </label>
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="auto-generated-from-name"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Price (₱)
            </label>
            <input
              type="number"
              step="0.01"
              min="1"
              required
              value={pricePesos}
              onChange={(e) => setPricePesos(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Stock Quantity
            </label>
            <input
              type="number"
              min="0"
              required
              value={stockQty}
              onChange={(e) => setStockQty(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">
            Description
          </label>
          <textarea
            rows={2}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe portion size, flavor, or pack specs..."
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
          />
        </div>

        {category === "food" ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Storage
              </label>
              <select
                value={storageRequirement}
                onChange={(e) =>
                  setStorageRequirement(
                    e.target.value as "ambient" | "chilled" | "frozen",
                  )
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              >
                <option value="ambient">ambient</option>
                <option value="chilled">chilled</option>
                <option value="frozen">frozen</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Best Before Date
              </label>
              <input
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={perishable}
                  onChange={(e) => setPerishable(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                />
                <span>Perishable (local delivery)</span>
              </label>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">SKU</label>
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="OFF-PAPER-A4"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Brand</label>
              <input
                type="text"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="PaperOne"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Unit Pack Size
              </label>
              <input
                type="number"
                min="1"
                required
                value={unitPackSize}
                onChange={(e) => setUnitPackSize(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>
        )}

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

        <button
          type="submit"
          disabled={submitting}
          className="min-h-[40px] w-full rounded-lg bg-[#028187] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#02696e] disabled:opacity-50 sm:w-auto"
        >
          {submitting ? "Adding..." : "Add Item"}
        </button>
      </form>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Catalog Items ({filteredItems.length})
          </h2>
          {normalizedSearch ? (
            <span className="text-xs text-slate-500">
              Filtered by &ldquo;{q}&rdquo;
            </span>
          ) : null}
        </div>
        {filteredItems.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
            No food or office supplies match yet.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredItems.map(({ product }) => (
              <div
                key={product.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {product.category === "office_supplies"
                        ? "Office Supplies"
                        : "Food"}
                    </span>
                    <span className="text-xs font-bold text-slate-900">
                      ₱{(product.priceCents / 100).toFixed(2)}
                    </span>
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-slate-900">
                    {product.name}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600">{product.description}</p>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 text-xs">
                  <span className="text-slate-500">Stock: {product.stockQty}</span>
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(product.id, product.isActive)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                      product.isActive
                        ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {product.isActive ? "Active" : "Hidden"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
