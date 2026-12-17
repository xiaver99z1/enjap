import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import {
  ACCOUNT_STATUSES,
  ASSIGNABLE_ROLES,
} from "@/lib/validation/users";
import { getCurrentSubjectFn } from "@/server/functions/session";
import {
  type DirectoryUserRecord,
  listCustomersFn,
  updateUserGovernanceFn,
} from "@/server/functions/users";

export const Route = createFileRoute("/admin/customers")({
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
    const customers = await listCustomersFn();
    return { customers };
  },
  component: AdminCustomersPage,
});

function formatPesos(cents: number): string {
  return `₱${(cents / 100).toFixed(2)}`;
}

const ROLE_LABELS: Record<string, string> = {
  customer: "Customer",
  rider: "Rider",
  admin: "Admin",
  support: "Support",
  inventory_manager: "Inventory Manager",
  pharmacist: "Pharmacist",
};

function AdminCustomersPage() {
  const { customers } = Route.useLoaderData();
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCustomer, setSelectedCustomer] =
    useState<DirectoryUserRecord | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return customers;
    }
    return customers.filter((c) =>
      `${c.name} ${c.email} ${c.phoneNumber ?? ""} ${c.deliveryAddress ?? ""}`
        .toLowerCase()
        .includes(q),
    );
  }, [customers, searchQuery]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Customers</h1>
        <p className="text-xs text-slate-600">
          View registered customer accounts, delivery addresses, and order activity.
        </p>
      </div>

      {successMessage ? (
        <p className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">
          {successMessage}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-6">
          <h2 className="text-sm font-semibold text-slate-900">
            All Customers ({filteredCustomers.length})
          </h2>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search customer name, mobile, email..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs focus:border-[#028187] focus:bg-white focus:outline-none sm:w-72"
          />
        </div>

        {filteredCustomers.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No matching customers found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 sm:px-6">Customer</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Delivery Address</th>
                  <th className="px-4 py-3">Orders</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right sm:px-6">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredCustomers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3.5 sm:px-6">
                      <p className="font-semibold text-slate-900">{c.name}</p>
                      <p className="text-[11px] text-slate-400">
                        Joined {new Date(c.createdAt).toLocaleDateString()}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      <p>{c.phoneNumber ?? "No mobile"}</p>
                      <p className="text-[11px] text-slate-400">{c.email}</p>
                    </td>
                    <td className="max-w-xs px-4 py-3.5 text-slate-600">
                      <p className="line-clamp-2">
                        {c.deliveryAddress ?? "Not provided"}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-800">
                      <p>
                        <span className="font-semibold">{c.orderCount}</span>{" "}
                        <span className="text-[11px] text-slate-500">
                          orders ({formatPesos(c.totalOrderValueCents)})
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Settled: {formatPesos(c.settledSpentCents)}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          c.accountStatus === "active"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {c.accountStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right sm:px-6">
                      <button
                        type="button"
                        onClick={() => setSelectedCustomer(c)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        View Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedCustomer ? (
        <CustomerDetailModal
          customer={selectedCustomer}
          onClose={() => setSelectedCustomer(null)}
          onSaved={async (msg) => {
            setSelectedCustomer(null);
            setSuccessMessage(msg);
            await router.invalidate();
          }}
        />
      ) : null}
    </div>
  );
}

function CustomerDetailModal({
  customer,
  onClose,
  onSaved,
}: {
  customer: DirectoryUserRecord;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const initialRole =
    customer.role === "superadmin" ? ("customer" as const) : customer.role;
  const [role, setRole] =
    useState<(typeof ASSIGNABLE_ROLES)[number]>(initialRole);
  const [status, setStatus] = useState<(typeof ACCOUNT_STATUSES)[number]>(
    customer.accountStatus,
  );
  const [ageVerified, setAgeVerified] = useState(customer.ageVerified);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const patch: {
      userId: string;
      role?: (typeof ASSIGNABLE_ROLES)[number];
      accountStatus?: (typeof ACCOUNT_STATUSES)[number];
      ageVerified?: boolean;
    } = { userId: customer.id };

    if (role !== customer.role) {
      patch.role = role;
    }
    if (status !== customer.accountStatus) {
      patch.accountStatus = status;
    }
    if (ageVerified !== customer.ageVerified) {
      patch.ageVerified = ageVerified;
    }

    if (Object.keys(patch).length === 1) {
      onClose();
      return;
    }

    setSaving(true);
    setErrorMessage(null);
    try {
      await updateUserGovernanceFn({ data: patch });
      await onSaved(`Updated settings for ${customer.name}.`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to update customer.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-detail-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2
              id="customer-detail-modal-title"
              className="text-lg font-bold text-slate-900"
            >
              {customer.name}
            </h2>
            <p className="text-xs text-slate-500">Customer Profile Details</p>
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

        <dl className="mt-4 grid gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Email</dt>
            <dd className="break-all font-semibold text-slate-900">
              {customer.email}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Mobile Number</dt>
            <dd className="font-semibold text-slate-900">
              {customer.phoneNumber ?? "Not set"}{" "}
              {customer.phoneNumberVerified ? "(Verified)" : ""}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-slate-500">Delivery Address</dt>
            <dd className="font-semibold text-slate-900">
              {customer.deliveryAddress ?? "Not provided"}
            </dd>
          </div>
          {customer.deliveryNotes ? (
            <div className="sm:col-span-2">
              <dt className="text-slate-500">Delivery Notes</dt>
              <dd className="font-medium text-slate-800">
                {customer.deliveryNotes}
              </dd>
            </div>
          ) : null}
          <div>
            <dt className="text-slate-500">Non-Cancelled Orders</dt>
            <dd className="font-semibold text-slate-900">
              {customer.orderCount} ({formatPesos(customer.totalOrderValueCents)})
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Settled / Delivered Value</dt>
            <dd className="font-semibold text-slate-900">
              {formatPesos(customer.settledSpentCents)}
            </dd>
          </div>
        </dl>

        <form onSubmit={(e) => void handleSave(e)} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="customer-role"
                className="block text-xs font-semibold text-slate-700"
              >
                Role
              </label>
              <select
                id="customer-role"
                value={role}
                onChange={(e) =>
                  setRole(e.target.value as (typeof ASSIGNABLE_ROLES)[number])
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
              >
                {ASSIGNABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r] ?? r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="customer-account-status"
                className="block text-xs font-semibold text-slate-700"
              >
                Account Status
              </label>
              <select
                id="customer-account-status"
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as (typeof ACCOUNT_STATUSES)[number])
                }
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
              >
                {ACCOUNT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={ageVerified}
              onChange={(e) => setAgeVerified(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#028187]"
            />
            Age Verified
          </label>

          {errorMessage ? (
            <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
              {errorMessage}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#028187] px-5 py-2 text-xs font-semibold text-white hover:bg-[#02696e] disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
