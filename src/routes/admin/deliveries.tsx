import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  OrderTrackingStepper,
  getOrderStatusMeta,
} from "@/components/orders/order-tracking-stepper";
import {
  type OrderHistoryEntry,
  advanceOrderDeliveryStatusFn,
  listDeliveryOrdersFn,
  reassignOrderRiderFn,
  takeOrderForDeliveryFn,
} from "@/server/functions/orders";
import { getCurrentSubjectFn } from "@/server/functions/session";

export const Route = createFileRoute("/admin/deliveries")({
  beforeLoad: async () => {
    const subject = await getCurrentSubjectFn();
    if (!subject) {
      throw redirect({ to: "/admin/login" });
    }
    if (
      subject.role !== "rider" &&
      subject.role !== "admin" &&
      subject.role !== "superadmin"
    ) {
      throw redirect({ to: "/admin" });
    }
    return { subject };
  },
  loader: async () => {
    const data = await listDeliveryOrdersFn();
    return { data };
  },
  component: RiderDeliveriesPage,
});

function formatPesos(cents: number): string {
  return `₱${(cents / 100).toFixed(2)}`;
}

const NEXT_STATUS_ACTION: Record<
  string,
  { next: "preparing" | "on_the_way" | "delivered"; label: string }
> = {
  going_to_store: {
    next: "preparing",
    label: "Mark Preparing",
  },
  preparing: {
    next: "on_the_way",
    label: "On the Way Home",
  },
  on_the_way: {
    next: "delivered",
    label: "Mark Delivered",
  },
};

function RiderDeliveriesPage() {
  const { data } = Route.useLoaderData();
  const { subject } = Route.useRouteContext();
  const router = useRouter();
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<OrderHistoryEntry | null>(
    null,
  );
  const isAdminViewer =
    subject.role === "admin" || subject.role === "superadmin";

  async function handleTakeOrder(orderId: string) {
    setErrorMessage(null);
    setSuccessMessage(null);
    setBusyOrderId(orderId);
    try {
      await takeOrderForDeliveryFn({ data: { orderId } });
      setSuccessMessage(
        `Order #${orderId.slice(0, 8).toUpperCase()} claimed! Head to the store.`,
      );
      await router.invalidate();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not claim this order.",
      );
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleAdvanceStatus(
    orderId: string,
    nextStatus: "preparing" | "on_the_way" | "delivered",
  ) {
    setErrorMessage(null);
    setSuccessMessage(null);
    setBusyOrderId(orderId);
    try {
      await advanceOrderDeliveryStatusFn({ data: { orderId, nextStatus } });
      setSuccessMessage(
        `Updated Order #${orderId.slice(0, 8).toUpperCase()} to ${getOrderStatusMeta(nextStatus).label}.`,
      );
      await router.invalidate();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not update delivery status.",
      );
    } finally {
      setBusyOrderId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Delivery Queue
          </h1>
          <p className="text-xs text-slate-600">
            Claim open orders and update live delivery progress for customers.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void router.invalidate()}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Refresh Orders
        </button>
      </div>

      {successMessage ? (
        <p className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">
          {successMessage}
        </p>
      ) : null}

      {errorMessage ? (
        <p className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
          {errorMessage}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-4 py-3 sm:px-6">
          <h2 className="text-sm font-semibold text-slate-900">
            Available Orders to Take ({data.availableOrders.length})
          </h2>
        </div>

        {data.availableOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No waiting orders right now. Click Refresh Orders to check again.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 sm:px-6">Order</th>
                  <th className="px-4 py-3">Pickup Store(s)</th>
                  <th className="px-4 py-3">Customer &amp; Address</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3 text-right sm:px-6">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {data.availableOrders.map((order) => {
                  const uniqueStores = Array.from(
                    new Map(
                      order.items
                        .filter(
                          (
                            item,
                          ): item is typeof item & { storeName: string } =>
                            Boolean(item.storeName),
                        )
                        .map((item) => [
                          `${item.storeName}::${item.storeAddress ?? ""}`,
                          {
                            key: `${item.storeName}::${item.storeAddress ?? ""}`,
                            name: item.storeName,
                            mapsUrl: item.storeMapsUrl,
                          },
                        ]),
                    ).values(),
                  );

                  return (
                    <tr key={order.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3.5 sm:px-6">
                        <p className="font-bold text-slate-900">
                          #{order.id.slice(0, 8).toUpperCase()}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {new Date(order.createdAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        {uniqueStores.length === 0 ? (
                          <span className="text-slate-500">—</span>
                        ) : (
                          <div className="space-y-1">
                            {uniqueStores.map((st) => (
                              <div key={st.key} className="flex items-center gap-2">
                                <span className="font-semibold text-slate-800">
                                  {st.name}
                                </span>
                                {st.mapsUrl ? (
                                  <a
                                    href={st.mapsUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[11px] font-semibold text-[#028187] hover:underline"
                                  >
                                    Map ↗
                                  </a>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="max-w-xs px-4 py-3.5 text-slate-600">
                        <p className="font-semibold text-slate-900">
                          {order.customerName}
                        </p>
                        <p className="line-clamp-2">
                          {order.deliveryAddress ?? "—"}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 font-bold text-slate-900">
                        {formatPesos(order.totalCents)}
                      </td>
                      <td className="px-4 py-3.5 text-right sm:px-6">
                        <div className="flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(order)}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            View Details
                          </button>
                          <button
                            type="button"
                            disabled={busyOrderId === order.id}
                            onClick={() => void handleTakeOrder(order.id)}
                            className="rounded-lg bg-[#028187] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#02696e] disabled:opacity-50"
                          >
                            {busyOrderId === order.id
                              ? "Taking..."
                              : "Take Order"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-4 py-3 sm:px-6">
          <h2 className="text-sm font-semibold text-slate-900">
            Active &amp; Completed Deliveries ({data.activeAndCompletedOrders.length})
          </h2>
        </div>

        {data.activeAndCompletedOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No deliveries claimed yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 sm:px-6">Order</th>
                  <th className="px-4 py-3">Customer &amp; Delivery Address</th>
                  <th className="px-4 py-3">Rider</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3 text-right sm:px-6">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {data.activeAndCompletedOrders.map((order) => {
                  const statusMeta = getOrderStatusMeta(order.status);
                  const nextAction = NEXT_STATUS_ACTION[order.status];

                  return (
                    <tr key={order.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3.5 sm:px-6">
                        <p className="font-bold text-slate-900">
                          #{order.id.slice(0, 8).toUpperCase()}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {new Date(order.createdAt).toLocaleDateString()}
                        </p>
                      </td>
                      <td className="max-w-xs px-4 py-3.5 text-slate-600">
                        <p className="font-semibold text-slate-900">
                          {order.customerName}
                        </p>
                        <p className="line-clamp-2">
                          {order.deliveryAddress ?? "—"}
                        </p>
                        {order.contactPhone ? (
                          <p className="text-[11px] text-slate-500">
                            {order.contactPhone}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">
                        {order.riderName ?? "—"}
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
                        <div className="flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(order)}
                            className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            View Details
                          </button>
                          {nextAction ? (
                            <button
                              type="button"
                              disabled={busyOrderId === order.id}
                              onClick={() =>
                                void handleAdvanceStatus(
                                  order.id,
                                  nextAction.next,
                                )
                              }
                              className="rounded-lg bg-[#028187] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#02696e] disabled:opacity-50"
                            >
                              {busyOrderId === order.id
                                ? "Updating..."
                                : nextAction.label}
                            </button>
                          ) : null}
                        </div>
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
        <DeliveryOrderModal
          key={selectedOrder.id}
          order={selectedOrder}
          isAdminViewer={isAdminViewer}
          activeRiders={data.activeRiders}
          onReassigned={async (msg) => {
            setSelectedOrder(null);
            setSuccessMessage(msg);
            await router.invalidate();
          }}
          onClose={() => setSelectedOrder(null)}
        />
      ) : null}
    </div>
  );
}

function DeliveryOrderModal({
  order,
  isAdminViewer,
  activeRiders,
  onReassigned,
  onClose,
}: {
  order: OrderHistoryEntry;
  isAdminViewer: boolean;
  activeRiders: Array<{
    id: string;
    name: string;
    email: string;
    phoneNumber: string | null;
  }>;
  onReassigned: (msg: string) => Promise<void>;
  onClose: () => void;
}) {
  const [nextRiderId, setNextRiderId] = useState<string>(order.riderId ?? "");
  const [reassigning, setReassigning] = useState(false);
  const [reassignError, setReassignError] = useState<string | null>(null);

  const canReassign =
    isAdminViewer &&
    order.status !== "delivered" &&
    order.status !== "fulfilled" &&
    order.status !== "cancelled" &&
    order.status !== "refunded";

  async function handleReassignRider() {
    setReassignError(null);
    setReassigning(true);
    try {
      const targetRiderId = nextRiderId.trim() === "" ? null : nextRiderId;
      await reassignOrderRiderFn({
        data: { orderId: order.id, riderId: targetRiderId },
      });
      await onReassigned(
        targetRiderId
          ? `Assigned rider to Order #${order.id.slice(0, 8).toUpperCase()}.`
          : `Returned Order #${order.id.slice(0, 8).toUpperCase()} to unassigned queue.`,
      );
    } catch (err) {
      setReassignError(
        err instanceof Error ? err.message : "Failed to reassign rider.",
      );
    } finally {
      setReassigning(false);
    }
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delivery-detail-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !reassigning) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2
              id="delivery-detail-modal-title"
              className="text-lg font-bold text-slate-900"
            >
              Delivery Order #{order.id.slice(0, 8).toUpperCase()}
            </h2>
            <p className="text-xs text-slate-500">
              Customer: {order.customerName}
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
            <dt className="text-slate-500">Customer Phone</dt>
            <dd className="font-semibold text-slate-900">
              {order.contactPhone ?? order.customerPhone ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Order Total</dt>
            <dd className="font-bold text-slate-900">
              {formatPesos(order.totalCents)}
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
            Items to Pick Up
          </h3>
          <ul className="divide-y divide-slate-100 text-xs">
            {order.items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 py-2"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    {item.quantity}× {item.productName}
                  </p>
                  {item.storeName ? (
                    <p className="text-[11px] text-slate-500">
                      Store: {item.storeName}
                      {item.storeAddress ? ` (${item.storeAddress})` : ""}
                      {item.storeMapsUrl ? (
                        <>
                          {" · "}
                          <a
                            href={item.storeMapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-[#028187] hover:underline"
                          >
                            Open Store Map ↗
                          </a>
                        </>
                      ) : null}
                    </p>
                  ) : null}
                </div>
                <span className="font-semibold text-slate-900">
                  {formatPesos(item.unitPriceCents * item.quantity)}
                </span>
              </li>
            ))}
          </ul>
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

        {canReassign ? (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div>
              <h3 className="text-xs font-bold text-slate-800">
                Assign / Reassign Delivery Rider
              </h3>
              <p className="text-[11px] text-slate-500">
                Hand off this delivery to another verified active rider or return it to the open queue.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={nextRiderId}
                onChange={(e) => setNextRiderId(e.target.value)}
                aria-label="Select delivery rider"
                className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs focus:border-[#028187] focus:outline-none"
              >
                <option value="">Unassigned (Open Queue)</option>
                {activeRiders.map((rider) => (
                  <option key={rider.id} value={rider.id}>
                    {rider.name} {rider.phoneNumber ? `(${rider.phoneNumber})` : `(${rider.email})`}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={reassigning}
                onClick={() => void handleReassignRider()}
                className="h-9 rounded-lg bg-[#028187] px-3.5 text-xs font-semibold text-white hover:bg-[#02696e] disabled:opacity-50"
              >
                {reassigning ? "Saving..." : "Update Assignment"}
              </button>
            </div>
            {reassignError ? (
              <p className="text-xs text-rose-600">{reassignError}</p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
