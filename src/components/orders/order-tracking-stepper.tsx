export const ORDER_STATUS_META: Record<
  string,
  { label: string; badgeClass: string }
> = {
  pending: {
    label: "Waiting for Rider",
    badgeClass: "bg-slate-100 text-slate-700",
  },
  going_to_store: {
    label: "Rider Going to Store",
    badgeClass: "bg-amber-50 text-amber-800",
  },
  preparing: {
    label: "Preparing Order",
    badgeClass: "bg-sky-50 text-sky-700",
  },
  on_the_way: {
    label: "On the Way Home",
    badgeClass: "bg-teal-50 text-[#028187]",
  },
  delivered: {
    label: "Delivered",
    badgeClass: "bg-emerald-50 text-emerald-700",
  },
  fulfilled: {
    label: "Completed",
    badgeClass: "bg-emerald-50 text-emerald-700",
  },
  paid: {
    label: "Paid",
    badgeClass: "bg-emerald-50 text-emerald-700",
  },
  cancelled: {
    label: "Cancelled",
    badgeClass: "bg-rose-50 text-rose-700",
  },
  refunded: {
    label: "Refunded",
    badgeClass: "bg-rose-50 text-rose-700",
  },
};

export function getOrderStatusMeta(status: string) {
  return (
    ORDER_STATUS_META[status] ?? {
      label: status.replace(/_/g, " "),
      badgeClass: "bg-slate-100 text-slate-700",
    }
  );
}

const DELIVERY_STEPS = [
  {
    key: "pending",
    title: "Order Placed",
    description: "Looking for an available rider to pick up your order.",
  },
  {
    key: "going_to_store",
    title: "Rider Going to Store",
    description: "Your rider has accepted the order and is heading to the store.",
  },
  {
    key: "preparing",
    title: "Preparing",
    description: "The store is preparing and packing your items.",
  },
  {
    key: "on_the_way",
    title: "On the Way Home",
    description: "Your rider is on the way to your delivery address.",
  },
  {
    key: "delivered",
    title: "Delivered",
    description: "Order has been delivered.",
  },
] as const;

export function OrderTrackingStepper({
  status,
  riderName,
  riderPhone,
}: {
  status: string;
  riderName?: string | null;
  riderPhone?: string | null;
}) {
  if (status === "cancelled" || status === "refunded") {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
        This order was marked as <strong>{getOrderStatusMeta(status).label}</strong>.
      </div>
    );
  }

  const normalizedStatus = status === "fulfilled" ? "delivered" : status;
  const activeIdx = DELIVERY_STEPS.findIndex((s) => s.key === normalizedStatus);
  const currentStepIdx = activeIdx >= 0 ? activeIdx : 0;

  return (
    <div className="space-y-4">
      {riderName ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#028187]">
              Assigned Rider
            </p>
            <p className="font-bold text-slate-900">{riderName}</p>
          </div>
          {riderPhone ? (
            <span className="rounded-lg bg-white px-2.5 py-1 font-semibold text-slate-700 ring-1 ring-teal-200">
              {riderPhone}
            </span>
          ) : null}
        </div>
      ) : null}

      <ol className="space-y-3">
        {DELIVERY_STEPS.map((step, index) => {
          const isCompleted = index < currentStepIdx || (normalizedStatus === "delivered" && index === currentStepIdx);
          const isCurrent = index === currentStepIdx && normalizedStatus !== "delivered";

          return (
            <li key={step.key} className="flex items-start gap-3">
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  isCompleted
                    ? "bg-emerald-600 text-white"
                    : isCurrent
                      ? "bg-[#028187] text-white ring-4 ring-teal-100"
                      : "bg-slate-200 text-slate-500"
                }`}
              >
                {isCompleted ? "✓" : index + 1}
              </span>
              <div className="min-w-0">
                <p
                  className={`text-xs font-bold ${
                    isCurrent
                      ? "text-[#028187]"
                      : isCompleted
                        ? "text-slate-900"
                        : "text-slate-400"
                  }`}
                >
                  {step.title}
                </p>
                <p
                  className={`text-[11px] ${
                    isCurrent || isCompleted ? "text-slate-600" : "text-slate-400"
                  }`}
                >
                  {step.description}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
