import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import type { ProductCategory } from "@/server/authz/policy";
import { listProductsFn } from "@/server/functions/catalog";
import { getCurrentSubjectFn } from "@/server/functions/session";
import { getSetupStatusFn } from "@/server/functions/setup";

const CATEGORY_CARDS: Array<{
  id: ProductCategory;
  title: string;
  subtitle: string;
  badgeClass: string;
  rules: string[];
}> = [
  {
    id: "medicine",
    title: "Medicine & Pharmacy",
    subtitle: "OTC & prescription treatments with clinical compliance gates.",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    rules: [
      "Blocks expired products automatically",
      "Enforces age verification on restricted items",
      "Requires pharmacist-approved Rx for Rx medicines",
    ],
  },
  {
    id: "office_supplies",
    title: "Office Supplies",
    subtitle: "Workspace essentials, bulk packs, and department procurement.",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    rules: [
      "SKU, brand, and unit-pack tracking",
      "Bulk tier & department eligibility attributes",
      "Available to active authenticated buyers",
    ],
  },
  {
    id: "food",
    title: "Food & Perishables",
    subtitle: "Pantry goods and temperature-controlled consumables.",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    rules: [
      "Blocks expired food at checkout",
      "Storage classification (ambient / chilled / frozen)",
      "Validates perishable shipping zones server-side",
    ],
  },
];

export const Route = createFileRoute("/")({
  loader: async () => {
    let subject = null;
    let subjectError: string | null = null;
    let needsSetup = false;

    try {
      const setup = await getSetupStatusFn();
      needsSetup = setup.needsSetup;
    } catch (err) {
      console.error("Failed to inspect setup status:", err);
    }

    try {
      subject = await getCurrentSubjectFn();
    } catch (err) {
      subjectError = err instanceof Error ? err.message : "Failed to load session.";
    }

    try {
      const items = await listProductsFn({ data: {} });
      return {
        items,
        catalogError: null as string | null,
        subject,
        subjectError,
        needsSetup,
      };
    } catch (err) {
      return {
        items: [],
        catalogError:
          err instanceof Error ? err.message : "Unable to load catalog from Neon.",
        subject,
        subjectError,
        needsSetup,
      };
    }
  },
  component: HomePage,
});

function formatPrice(priceCents: number): string {
  return `$${(priceCents / 100).toFixed(2)}`;
}

function HomePage() {
  const { items, catalogError, subject, subjectError, needsSetup } =
    Route.useLoaderData();
  const [selectedCategory, setSelectedCategory] = useState<ProductCategory | "all">("all");

  const filteredItems =
    selectedCategory === "all"
      ? items
      : items.filter((entry) => entry.product.category === selectedCategory);

  return (
    <div className="space-y-8">
      {needsSetup ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p>
            <strong>Initial setup required:</strong> No users are registered yet.
            Bootstrap the sole superadmin account before opening registration.
          </p>
          <Link
            to="/setup"
            className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
          >
            Run Superadmin Setup
          </Link>
        </div>
      ) : null}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-3">
            <p className="inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              ABAC + Better Auth Protected Storefront
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
              Multi-Vertical Commerce with Policy-Enforced Safety
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
              Enjap unifies Medicine, Office Supplies, and Food under one shared catalog
              schema and a centralized default-deny ABAC policy engine running on TanStack
              Start and Neon PostgreSQL.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm lg:w-72">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Current Session
            </p>
            {subject ? (
              <div className="mt-2 space-y-1">
                <p className="font-medium text-slate-900">Role: {subject.role}</p>
                <p className="text-xs text-slate-600">Status: {subject.accountStatus}</p>
                <p className="text-xs text-slate-600">
                  Age Verified: {subject.ageVerified ? "Yes" : "No"}
                </p>
                <Link
                  to="/auth"
                  className="mt-2 inline-block text-xs font-semibold text-emerald-700 hover:underline"
                >
                  Manage account →
                </Link>
              </div>
            ) : (
              <div className="mt-2 space-y-2">
                <p className="text-slate-600">
                  {subjectError
                    ? "Session unavailable until Neon/Better Auth env is configured."
                    : "Browsing as public guest."}
                </p>
                <Link
                  to="/auth"
                  className="inline-flex rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Sign in or register
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {CATEGORY_CARDS.map((card) => (
          <div
            key={card.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div>
              <span
                className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${card.badgeClass}`}
              >
                {card.id}
              </span>
              <h2 className="mt-3 text-lg font-semibold text-slate-900">{card.title}</h2>
              <p className="mt-1 text-sm text-slate-600">{card.subtitle}</p>
              <ul className="mt-4 space-y-1.5 text-xs text-slate-600">
                {card.rules.map((rule) => (
                  <li key={rule} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => setSelectedCategory(card.id)}
              className="mt-5 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              Filter {card.title}
            </button>
          </div>
        ))}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-slate-900">Catalog</h2>
          <div className="flex flex-wrap gap-2">
            {(["all", "medicine", "office_supplies", "food"] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selectedCategory === cat
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                }`}
              >
                {cat === "all" ? "All Verticals" : cat}
              </button>
            ))}
          </div>
        </div>

        {catalogError ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Database catalog not ready yet</p>
            <p className="mt-1 text-xs text-amber-800">{catalogError}</p>
            <p className="mt-2 text-xs text-amber-800">
              Run <code className="rounded bg-amber-100 px-1.5 py-0.5">pnpm db:push</code>{" "}
              with your Neon <code className="rounded bg-amber-100 px-1.5 py-0.5">.env</code>{" "}
              credentials to create the schema.
            </p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            No products found for this filter yet.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredItems.map(({ product, medicine, food, officeSupply }) => (
              <article
                key={product.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                      {product.category}
                    </span>
                    <span className="text-sm font-bold text-slate-900">
                      {formatPrice(product.priceCents)}
                    </span>
                  </div>
                  <h3 className="mt-3 text-base font-semibold text-slate-900">
                    {product.name}
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">{product.description}</p>

                  {medicine ? (
                    <div className="mt-3 space-y-1 text-xs text-slate-500">
                      <p>
                        Ingredient: {medicine.activeIngredient} ({medicine.strength})
                      </p>
                      <p>
                        Rx Required: {medicine.requiresPrescription ? "Yes" : "No (OTC)"}
                      </p>
                    </div>
                  ) : null}

                  {food ? (
                    <div className="mt-3 space-y-1 text-xs text-slate-500">
                      <p>Storage: {food.storageRequirement}</p>
                      <p>Perishable: {food.perishable ? "Yes" : "No"}</p>
                    </div>
                  ) : null}

                  {officeSupply ? (
                    <div className="mt-3 space-y-1 text-xs text-slate-500">
                      <p>
                        Brand: {officeSupply.brand} · SKU: {officeSupply.sku}
                      </p>
                      <p>Pack Size: {officeSupply.unitPackSize}</p>
                    </div>
                  ) : null}
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  Stock: {product.stockQty} available
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
