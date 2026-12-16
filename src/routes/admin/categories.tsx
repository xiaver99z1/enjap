import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { listProductsFn } from "@/server/functions/catalog";
import { getCurrentSubjectFn } from "@/server/functions/session";

export const Route = createFileRoute("/admin/categories")({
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
  component: AdminCategoriesPage,
});

function AdminCategoriesPage() {
  const { items } = Route.useLoaderData();

  const foodItems = items.filter((i) => i.product.category === "food");
  const officeItems = items.filter((i) => i.product.category === "office_supplies");

  const categories = [
    {
      key: "food",
      name: "Carenderia & Street Food",
      description:
        "Home-cooked lutong-bahay ulam, merienda, and street food delivered straight to customers.",
      totalProducts: foodItems.length,
      activeProducts: foodItems.filter((i) => i.product.isActive).length,
      totalStock: foodItems.reduce(
        (sum, i) => sum + (i.product.stockQty ?? 0),
        0,
      ),
      badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    },
    {
      key: "office_supplies",
      name: "Office Supplies",
      description:
        "Affordable stationery, notebooks, bond paper, folders, and everyday workspace packs.",
      totalProducts: officeItems.length,
      activeProducts: officeItems.filter((i) => i.product.isActive).length,
      totalStock: officeItems.reduce(
        (sum, i) => sum + (i.product.stockQty ?? 0),
        0,
      ),
      badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    },
  ] as const;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Product Categories</h1>
          <p className="text-xs text-slate-600">
            Active storefront categories available for home delivery.
          </p>
        </div>
        <Link
          to="/admin/catalog"
          className="rounded-lg bg-[#028187] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#02696e]"
        >
          Manage Products →
        </Link>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {categories.map((cat) => (
          <div
            key={cat.key}
            className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cat.badgeClass}`}
              >
                {cat.key}
              </span>
              <span className="text-xs font-medium text-slate-500">
                {cat.activeProducts} active / {cat.totalProducts} total
              </span>
            </div>

            <div>
              <h2 className="text-lg font-semibold text-slate-900">{cat.name}</h2>
              <p className="mt-1 text-sm text-slate-600">{cat.description}</p>
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
              <span className="text-slate-500">
                Total Stock Units: <strong className="text-slate-900">{cat.totalStock}</strong>
              </span>
              <Link
                to="/admin/catalog"
                className="font-semibold text-[#028187] hover:underline"
              >
                View items →
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
