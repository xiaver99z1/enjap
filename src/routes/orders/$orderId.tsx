import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import {
  OrderTrackingStepper,
  getOrderStatusMeta,
} from "@/components/orders/order-tracking-stepper";
import { getMyOrderByIdFn } from "@/server/functions/orders";

export const Route = createFileRoute("/orders/$orderId")({
  loader: async ({ params }) => {
    const order = await getMyOrderByIdFn({
      data: { orderId: params.orderId },
    });
    return { order };
  },
  component: CustomerOrderTrackingPage,
});

function formatPesos(cents: number): string {
  return `₱${(cents / 100).toFixed(2)}`;
}

const ACTIVE_TRACKING_STATUSES = new Set([
  "pending",
  "going_to_store",
  "preparing",
  "on_the_way",
]);

function CustomerOrderTrackingPage() {
  const { order } = Route.useLoaderData();
  const router = useRouter();

  const isLive = Boolean(order && ACTIVE_TRACKING_STATUSES.has(order.status));

  useEffect(() => {
    if (!isLive) {
      return;
    }
    const timer = window.setInterval(() => {
      void router.invalidate();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [isLive, router]);

  if (!order) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Order not found</h1>
        <p className="text-xs text-slate-600">
          Sign in with the customer account that placed this order to track its live delivery status.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("enjap:open-auth"))}
            className="rounded-lg bg-[#028187] px-4 py-2 text-xs font-semibold text-white hover:bg-[#02696e]"
          >
            Sign in
          </button>
          <Link
            to="/profile"
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Back to Profile
          </Link>
        </div>
      </div>
    );
  }

  const statusMeta = getOrderStatusMeta(order.status);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/profile"
            className="text-xs font-semibold text-[#028187] hover:underline"
          >
            ← Back to Transaction History
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900">
              Order #{order.id.slice(0, 8).toUpperCase()}
            </h1>
            <span
              className={`rounded-full px-3 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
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
          onClick={() => void router.invalidate()}
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          Refresh Status
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h2 className="text-sm font-bold text-slate-900">
            Live Delivery Status
          </h2>
          {isLive ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              Auto-updating
            </span>
          ) : null}
        </div>

        <OrderTrackingStepper
          status={order.status}
          riderName={order.riderName}
          riderPhone={order.riderPhone}
        />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-2 text-xs">
          <h2 className="text-sm font-bold text-slate-900">Delivery Details</h2>
          <p className="text-slate-600">
            <strong className="text-slate-800">Address:</strong>{" "}
            {order.deliveryAddress ?? "—"}
          </p>
          <p className="text-slate-600">
            <strong className="text-slate-800">Contact Phone:</strong>{" "}
            {order.contactPhone ?? order.customerPhone ?? "—"}
          </p>
          {order.notes ? (
            <p className="text-slate-600">
              <strong className="text-slate-800">Notes:</strong> {order.notes}
            </p>
          ) : null}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-2 text-xs">
          <h2 className="text-sm font-bold text-slate-900">Payment Summary</h2>
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="font-semibold text-slate-900">
              {formatPesos(order.subtotalCents)}
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>System Fee</span>
            <span className="font-semibold text-slate-900">
              {formatPesos(order.systemFeeCents)}
            </span>
          </div>
          <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-bold text-slate-900">
            <span>Total</span>
            <span>{formatPesos(order.totalCents)}</span>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          Items ({order.items.length})
        </h2>
        <ul className="divide-y divide-slate-100 text-xs">
          {order.items.map((item) => (
            <li
              key={item.id}
              className="flex items-center justify-between gap-3 py-2.5"
            >
              <div className="flex items-center gap-3">
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.productName}
                    className="h-11 w-11 rounded-lg object-cover ring-1 ring-slate-200"
                  />
                ) : null}
                <div>
                  <p className="font-semibold text-slate-900">
                    {item.productName}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Qty {item.quantity} × {formatPesos(item.unitPriceCents)}
                    {item.storeName ? ` · ${item.storeName}` : ""}
                  </p>
                </div>
              </div>
              <span className="font-semibold text-slate-900">
                {formatPesos(item.unitPriceCents * item.quantity)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
