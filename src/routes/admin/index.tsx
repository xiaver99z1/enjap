import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { getCurrentSubjectFn } from "@/server/functions/session";

const KPI_CARDS = [
  {
    label: "Earnings (Monthly)",
    value: "₱48,920",
    note: "+12% vs last month",
    borderClass: "border-l-[#028187]",
    labelClass: "text-[#028187]",
  },
  {
    label: "Orders Today",
    value: "36",
    note: "22 Food · 14 Office",
    borderClass: "border-l-emerald-600",
    labelClass: "text-emerald-600",
  },
  {
    label: "Delivery Completion",
    value: "94%",
    note: "Home delivery SLA",
    borderClass: "border-l-sky-600",
    labelClass: "text-sky-600",
  },
  {
    label: "Pending Dispatch",
    value: "5",
    note: "Ready for rider pickup",
    borderClass: "border-l-amber-500",
    labelClass: "text-amber-600",
  },
] as const;

const RECENT_ORDERS = [
  {
    id: "ORD-1042",
    customer: "Maria Santos",
    category: "Carenderia & Street Food",
    items: "Pork Adobo + 2 Rice, Fishball Pack",
    total: "₱185.00",
    status: "Out for Delivery",
    badgeClass: "bg-sky-50 text-sky-700",
  },
  {
    id: "ORD-1041",
    customer: "Carlo Reyes",
    category: "Office Supplies",
    items: "A4 Bond Paper (Ream), Ballpen Box",
    total: "₱340.00",
    status: "Delivered",
    badgeClass: "bg-emerald-50 text-emerald-700",
  },
  {
    id: "ORD-1040",
    customer: "Anne Cruz",
    category: "Carenderia & Street Food",
    items: "Sinigang na Baboy, Kikiam Platter",
    total: "₱220.00",
    status: "Preparing",
    badgeClass: "bg-amber-50 text-amber-800",
  },
  {
    id: "ORD-1039",
    customer: "Mark Tan",
    category: "Office Supplies",
    items: "Spiral Notebooks (5x), Folder Pack",
    total: "₱275.00",
    status: "Delivered",
    badgeClass: "bg-emerald-50 text-emerald-700",
  },
] as const;

export const Route = createFileRoute("/admin/")({
  beforeLoad: async () => {
    const subject = await getCurrentSubjectFn();
    if (subject?.role === "rider") {
      throw redirect({ to: "/admin/deliveries" });
    }
  },
  component: AdminDashboardPage,
});

function AdminDashboardPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-xs text-slate-500">
            Sample storefront overview for Carenderia Food &amp; Office Supplies
          </p>
        </div>
        <Link
          to="/admin/catalog"
          className="rounded-lg bg-[#028187] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#02696e]"
        >
          + Add Product
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {KPI_CARDS.map((card) => (
          <div
            key={card.label}
            className={`rounded-xl border border-slate-200 border-l-4 bg-white p-4 shadow-2xs ${card.borderClass}`}
          >
            <p className={`text-[11px] font-bold uppercase tracking-wider ${card.labelClass}`}>
              {card.label}
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{card.value}</p>
            <p className="mt-1 text-xs text-slate-500">{card.note}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white shadow-2xs">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Orders (Sample)
            </h2>
          </div>

          <ul className="divide-y divide-slate-100 sm:hidden">
            {RECENT_ORDERS.map((order) => (
              <li key={order.id} className="space-y-1.5 p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {order.id} · {order.customer}
                  </span>
                  <span className="font-semibold text-slate-900">{order.total}</span>
                </div>
                <p className="text-slate-600">{order.items}</p>
                <span
                  className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${order.badgeClass}`}
                >
                  {order.status}
                </span>
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Order</th>
                  <th className="px-5 py-3">Customer</th>
                  <th className="px-5 py-3">Items</th>
                  <th className="px-5 py-3">Total</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {RECENT_ORDERS.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3 font-semibold text-slate-900">{order.id}</td>
                    <td className="px-5 py-3 text-slate-700">{order.customer}</td>
                    <td className="px-5 py-3 text-slate-600">{order.items}</td>
                    <td className="px-5 py-3 font-semibold text-slate-900">{order.total}</td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${order.badgeClass}`}
                      >
                        {order.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Category Share (Sample)
          </h2>

          <div className="space-y-3 text-xs">
            <div>
              <div className="mb-1 flex justify-between font-medium text-slate-700">
                <span>Carenderia &amp; Street Food</span>
                <span>64%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full w-[64%] rounded-full bg-amber-500" />
              </div>
            </div>

            <div>
              <div className="mb-1 flex justify-between font-medium text-slate-700">
                <span>Cheap Office Supplies</span>
                <span>36%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full w-[36%] rounded-full bg-sky-500" />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-2">
            <p className="text-xs font-semibold text-slate-700">Quick Links</p>
            <div className="flex flex-col gap-1.5 text-xs">
              <Link to="/admin/categories" className="text-[#028187] hover:underline">
                Manage Product Categories →
              </Link>
              <Link to="/admin/catalog" className="text-[#028187] hover:underline">
                Manage Products →
              </Link>
              <Link to="/admin/branding" className="text-[#028187] hover:underline">
                Edit Storefront CMS →
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
