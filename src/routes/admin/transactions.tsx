import { createFileRoute, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  OrderTrackingStepper,
  getOrderStatusMeta,
} from "@/components/orders/order-tracking-stepper";
import {
  type OrderHistoryEntry,
  listAllTransactionsFn,
} from "@/server/functions/orders";
import { getCurrentSubjectFn } from "@/server/functions/session";

export const Route = createFileRoute("/admin/transactions")({
  beforeLoad: async () => {
    const subject = await getCurrentSubjectFn();
    if (!subject) {
      throw redirect({ to: "/admin/login" });
    }
    if (subject.role !== "superadmin") {
      throw redirect({ to: "/admin" });
    }
    return { subject };
  },
  loader: async () => {
    const transactions = await listAllTransactionsFn();
    return { transactions };
  },
  component: AdminTransactionsPage,
});

function formatPesos(cents: number): string {
  return `₱${(cents / 100).toFixed(2)}`;
}

function AdminTransactionsPage() {
  const { transactions } = Route.useLoaderData();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedOrder, setSelectedOrder] = useState<OrderHistoryEntry | null>(
    null,
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((order) => {
      if (statusFilter !== "all" && order.status !== statusFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      const storeNames = order.items
        .map((i) => i.storeName ?? "")
        .join(" ");
      return `${order.id} ${order.customerName} ${order.customerEmail} ${order.customerPhone ?? ""} ${order.riderName ?? ""} ${storeNames}`
        .toLowerCase()
        .includes(q);
    });
  }, [searchQuery, statusFilter, transactions]);

  const { settledVolumeCents, nonCancelledOrderValueCents } = useMemo(() => {
    let settled = 0;
    let totalActive = 0;
    for (const o of filtered) {
      if (o.status === "cancelled" || o.status === "refunded") {
        continue;
      }
      totalActive += o.totalCents;
      if (
        o.status === "paid" ||
        o.status === "delivered" ||
        o.status === "fulfilled"
      ) {
        settled += o.totalCents;
      }
    }
    return {
      settledVolumeCents: settled,
      nonCancelledOrderValueCents: totalActive,
    };
  }, [filtered]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Customer Transactions
          </h1>
          <p className="text-xs text-slate-600">
            View all customer orders, delivery statuses, assigned riders, and fees.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-right shadow-2xs">
            <p className="text-[11px] font-medium text-slate-500">
              Non-Cancelled Order Value
            </p>
            <p className="text-base font-bold text-slate-800">
              {formatPesos(nonCancelledOrderValueCents)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-right shadow-2xs">
            <p className="text-[11px] font-medium text-slate-500">
              Settled / Delivered Value
            </p>
            <p className="text-base font-bold text-[#028187]">
              {formatPesos(settledVolumeCents)}
            </p>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-6">
          <h2 className="text-sm font-semibold text-slate-900">
            Transactions ({filtered.length})
          </h2>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs focus:border-[#028187] focus:bg-white focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Waiting for Rider</option>
              <option value="going_to_store">Rider Going to Store</option>
              <option value="preparing">Preparing</option>
              <option value="on_the_way">On the Way Home</option>
              <option value="delivered">Delivered</option>
              <option value="cancelled">Cancelled</option>
            </select>

            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search order #, customer, rider..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs focus:border-[#028187] focus:bg-white focus:outline-none sm:w-64"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No customer transactions match your filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 sm:px-6">Order</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Items &amp; Store</th>
                  <th className="px-4 py-3">Rider</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3 text-right sm:px-6">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filtered.map((order) => {
                  const statusMeta = getOrderStatusMeta(order.status);
                  const storeNames = [
                    ...new Set(
                      order.items
                        .map((i) => i.storeName)
                        .filter((s): s is string => Boolean(s)),
                    ),
                  ];
                  const itemCount = order.items.reduce(
                    (sum, i) => sum + i.quantity,
                    0,
                  );

                  return (
                    <tr key={order.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3.5 sm:px-6">
                        <p className="font-bold text-slate-900">
                          #{order.id.slice(0, 8).toUpperCase()}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {new Date(order.createdAt).toLocaleString()}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">
                          {order.customerName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {order.contactPhone ?? order.customerPhone ?? order.customerEmail}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        <p>
                          {itemCount} {itemCount === 1 ? "item" : "items"}
                        </p>
                        {storeNames.length > 0 ? (
                          <p className="text-[11px] text-slate-400">
                            {storeNames.join(", ")}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">
                        {order.riderName ?? "Unassigned"}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 font-bold text-slate-900">
                        {formatPesos(order.totalCents)}
                      </td>
                      <td className="px-4 py-3.5 text-right sm:px-6">
                        <button
                          type="button"
                          onClick={() => setSelectedOrder(order)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          View Details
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

      {selectedOrder ? (
        <TransactionDetailModal
          order={selectedOrder}
          onClose={() => setSelectedOrder(null)}
        />
      ) : null}
    </div>
  );
}

function TransactionDetailModal({
  order,
  onClose,
}: {
  order: OrderHistoryEntry;
  onClose: () => void;
}) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const statusMeta = getOrderStatusMeta(order.status);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-detail-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="tx-detail-modal-title"
                className="text-lg font-bold text-slate-900"
              >
                Order #{order.id.slice(0, 8).toUpperCase()}
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Placed on {new Date(order.createdAt).toLocaleString()}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ✕
          </button>
        </div>

        <dl className="grid gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Customer</dt>
            <dd className="font-semibold text-slate-900">
              {order.customerName}
            </dd>
            <dd className="text-[11px] text-slate-500">{order.customerEmail}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Contact Phone</dt>
            <dd className="font-semibold text-slate-900">
              {order.contactPhone ?? order.customerPhone ?? "—"}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-slate-500">Delivery Address</dt>
            <dd className="font-semibold text-slate-900">
              {order.deliveryAddress ?? "—"}
            </dd>
            {order.notes ? (
              <dd className="mt-1 text-[11px] text-slate-600">
                Note: {order.notes}
              </dd>
            ) : null}
          </div>
        </dl>

        <OrderTrackingStepper
          status={order.status}
          riderName={order.riderName}
          riderPhone={order.riderPhone}
        />

        <div className="space-y-2 border-t border-slate-100 pt-4">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Order Items
          </h3>
          <ul className="divide-y divide-slate-100 text-xs">
            {order.items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 py-2"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    {item.productName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Qty {item.quantity} × {formatPesos(item.unitPriceCents)}
                    {item.storeName ? ` · ${item.storeName}` : ""}
                  </p>
                </div>
                <span className="font-semibold text-slate-900">
                  {formatPesos(item.unitPriceCents * item.quantity)}
                </span>
              </li>
            ))}
          </ul>
          <div className="space-y-1 border-t border-slate-100 pt-3 text-right text-xs">
            <p className="text-slate-600">
              Subtotal: {formatPesos(order.subtotalCents)} · System Fee:{" "}
              {formatPesos(order.systemFeeCents)}
            </p>
            <p className="text-sm font-bold text-slate-900">
              Total: {formatPesos(order.totalCents)}
            </p>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
