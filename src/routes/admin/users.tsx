import { useForm } from "@tanstack/react-form";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordRequirements } from "@/components/ui/password-requirements";
import { extractFieldError } from "@/lib/validation/auth";
import {
  ACCOUNT_STATUSES,
  ASSIGNABLE_ROLES,
  STAFF_CREATE_ROLES,
  createStaffFormSchema,
  createStaffUserSchema,
  userGovernanceFormSchema,
} from "@/lib/validation/users";
import { getCurrentSubjectFn } from "@/server/functions/session";
import {
  type DirectoryUserRecord,
  createStaffUserFn,
  listUsersFn,
  updateUserGovernanceFn,
} from "@/server/functions/users";

export const Route = createFileRoute("/admin/users")({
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
    const users = await listUsersFn();
    return { users };
  },
  component: AdminUsersPage,
});

const ROLE_LABELS: Record<string, string> = {
  superadmin: "Superadmin",
  admin: "Admin",
  rider: "Rider",
  support: "Support",
  inventory_manager: "Inventory Manager",
  pharmacist: "Pharmacist",
  customer: "Customer",
};

function formatRoleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

function AdminUsersPage() {
  const { users } = Route.useLoaderData();
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedUser, setSelectedUser] = useState<DirectoryUserRecord | null>(
    null,
  );
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return users;
    }
    return users.filter((u) =>
      `${u.name} ${u.email} ${u.phoneNumber ?? ""} ${u.role}`
        .toLowerCase()
        .includes(q),
    );
  }, [searchQuery, users]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Users (Admin, Staff &amp; Riders)
          </h1>
          <p className="text-xs text-slate-600">
            Manage admin staff, add delivery riders, and review account access.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setSuccessMessage(null);
            setAddModalOpen(true);
          }}
          className="inline-flex min-h-[40px] items-center rounded-lg bg-[#028187] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#02696e]"
        >
          + Add Rider / User
        </button>
      </div>

      {successMessage ? (
        <p className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-800">
          {successMessage}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-6">
          <h2 className="text-sm font-semibold text-slate-900">
            Staff &amp; Riders ({filteredUsers.length})
          </h2>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, email, role..."
            className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs focus:border-[#028187] focus:bg-white focus:outline-none sm:w-64"
          />
        </div>

        {filteredUsers.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No matching staff or rider users found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 sm:px-6">User</th>
                  <th className="px-4 py-3">Mobile</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Deliveries</th>
                  <th className="px-4 py-3 text-right sm:px-6">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3.5 sm:px-6">
                      <p className="font-semibold text-slate-900">{u.name}</p>
                      <p className="text-[11px] text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {u.phoneNumber ?? "—"}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          u.role === "rider"
                            ? "bg-sky-50 text-sky-700"
                            : u.role === "superadmin"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {formatRoleLabel(u.role)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          u.accountStatus === "active"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {u.accountStatus}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-700">
                      {u.role === "rider" ? u.deliveryCount : "—"}
                    </td>
                    <td className="px-4 py-3.5 text-right sm:px-6">
                      <button
                        type="button"
                        onClick={() => setSelectedUser(u)}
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

      {addModalOpen ? (
        <AddStaffModal
          onClose={() => setAddModalOpen(false)}
          onCreated={async (msg) => {
            setAddModalOpen(false);
            setSuccessMessage(msg);
            await router.invalidate();
          }}
        />
      ) : null}

      {selectedUser ? (
        <UserDetailModal
          target={selectedUser}
          onClose={() => setSelectedUser(null)}
          onSaved={async (msg) => {
            setSelectedUser(null);
            setSuccessMessage(msg);
            await router.invalidate();
          }}
        />
      ) : null}
    </div>
  );
}

function AddStaffModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (message: string) => Promise<void>;
}) {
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

  const form = useForm({
    defaultValues: {
      name: "",
      email: "",
      phoneNumber: "",
      password: "",
      role: "rider" as (typeof STAFF_CREATE_ROLES)[number],
    },
    validators: {
      onSubmit: createStaffFormSchema,
    },
    onSubmit: async ({ value }) => {
      setErrorMessage(null);
      try {
        const parsed = createStaffUserSchema.parse(value);
        const created = await createStaffUserFn({ data: parsed });
        await onCreated(
          `Created ${formatRoleLabel(created.role)} account for ${created.name}. A verification email was sent to ${created.email}.`,
        );
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to create user.",
        );
      }
    },
  });

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    e.stopPropagation();
    void form.handleSubmit();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-staff-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2
              id="add-staff-modal-title"
              className="text-lg font-bold text-slate-900"
            >
              Add Rider / Staff User
            </h2>
            <p className="text-xs text-slate-500">
              Create an active account with login credentials.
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

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          <form.Field name="role">
            {(field) => (
              <div>
                <label
                  htmlFor="add-staff-role"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Account Role
                </label>
                <select
                  id="add-staff-role"
                  value={field.state.value}
                  onChange={(e) =>
                    field.handleChange(
                      e.target.value as (typeof STAFF_CREATE_ROLES)[number],
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
                >
                  {STAFF_CREATE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {formatRoleLabel(r)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </form.Field>

          <form.Field name="name">
            {(field) => {
              const err = extractFieldError(field.state.meta.errors);
              return (
                <div>
                  <label
                    htmlFor="add-staff-name"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Full Name
                  </label>
                  <input
                    id="add-staff-name"
                    type="text"
                    required
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    placeholder="Juan Dela Cruz"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
                  />
                  {err ? <p className="mt-1 text-xs text-rose-600">{err}</p> : null}
                </div>
              );
            }}
          </form.Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <form.Field name="email">
              {(field) => {
                const err = extractFieldError(field.state.meta.errors);
                return (
                  <div>
                    <label
                      htmlFor="add-staff-email"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Email Address
                    </label>
                    <input
                      id="add-staff-email"
                      type="email"
                      required
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder="rider@enjap.ph"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
                    />
                    {err ? <p className="mt-1 text-xs text-rose-600">{err}</p> : null}
                  </div>
                );
              }}
            </form.Field>

            <form.Field name="phoneNumber">
              {(field) => {
                const err = extractFieldError(field.state.meta.errors);
                return (
                  <div>
                    <label
                      htmlFor="add-staff-phone"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Mobile Number (optional)
                    </label>
                    <input
                      id="add-staff-phone"
                      type="tel"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      placeholder="09171234567"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
                    />
                    {err ? <p className="mt-1 text-xs text-rose-600">{err}</p> : null}
                  </div>
                );
              }}
            </form.Field>
          </div>

          <form.Field name="password">
            {(field) => {
              const err = extractFieldError(field.state.meta.errors);
              return (
                <div className="space-y-2">
                  <PasswordInput
                    id="add-staff-password"
                    name={field.name}
                    label="Initial Password"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={field.handleChange}
                    autoComplete="new-password"
                    error={err}
                  />
                  <PasswordRequirements password={field.state.value} />
                </div>
              );
            }}
          </form.Field>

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
              Cancel
            </button>
            <form.Subscribe selector={(s) => s.isSubmitting}>
              {(submitting) => (
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-[#028187] px-5 py-2 text-xs font-semibold text-white hover:bg-[#02696e] disabled:opacity-50"
                >
                  {submitting ? "Creating..." : "Create User"}
                </button>
              )}
            </form.Subscribe>
          </div>
        </form>
      </div>
    </div>
  );
}

function UserDetailModal({
  target,
  onClose,
  onSaved,
}: {
  target: DirectoryUserRecord;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const isProtected = target.role === "superadmin";

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const initialRole = isProtected ? ("admin" as const) : target.role;

  const form = useForm({
    defaultValues: {
      role: initialRole,
      accountStatus: target.accountStatus,
      ageVerified: target.ageVerified,
      pharmacistLicenseId: target.pharmacistLicenseId ?? "",
      pharmacistLicenseVerified: target.pharmacistLicenseVerified,
    },
    validators: {
      onSubmit: userGovernanceFormSchema,
    },
    onSubmit: async ({ value }) => {
      if (isProtected) {
        onClose();
        return;
      }
      setErrorMessage(null);
      try {
        const parsed = userGovernanceFormSchema.parse(value);
        const normalizedLicense =
          parsed.pharmacistLicenseId === "" ? null : parsed.pharmacistLicenseId;

        const payload: {
          userId: string;
          role?: (typeof ASSIGNABLE_ROLES)[number];
          accountStatus?: (typeof ACCOUNT_STATUSES)[number];
          ageVerified?: boolean;
          pharmacistLicenseId?: string | null;
          pharmacistLicenseVerified?: boolean;
        } = { userId: target.id };

        if (parsed.role !== target.role) {
          payload.role = parsed.role;
        }
        if (parsed.accountStatus !== target.accountStatus) {
          payload.accountStatus = parsed.accountStatus;
        }
        if (parsed.role === "pharmacist") {
          if (normalizedLicense !== target.pharmacistLicenseId) {
            payload.pharmacistLicenseId = normalizedLicense;
          }
          if (
            parsed.pharmacistLicenseVerified !== target.pharmacistLicenseVerified
          ) {
            payload.pharmacistLicenseVerified = parsed.pharmacistLicenseVerified;
          }
        }

        if (Object.keys(payload).length === 1) {
          onClose();
          return;
        }

        await updateUserGovernanceFn({ data: payload });
        await onSaved(`Updated settings for ${target.name}.`);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to update user.",
        );
      }
    },
  });

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    e.stopPropagation();
    void form.handleSubmit();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-detail-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2
              id="user-detail-modal-title"
              className="text-lg font-bold text-slate-900"
            >
              {target.name}
            </h2>
            <p className="text-xs text-slate-500">{target.email}</p>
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

        <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-xs">
          <div>
            <dt className="text-slate-500">Mobile Number</dt>
            <dd className="font-semibold text-slate-900">
              {target.phoneNumber ?? "Not set"}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Email Verified</dt>
            <dd className="font-semibold text-slate-900">
              {target.emailVerified ? "Yes" : "No"}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Joined</dt>
            <dd className="font-semibold text-slate-900">
              {new Date(target.createdAt).toLocaleDateString()}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Completed / Active Deliveries</dt>
            <dd className="font-semibold text-slate-900">
              {target.deliveryCount}
            </dd>
          </div>
        </dl>

        {isProtected ? (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            Sole Superadmin account is protected and cannot be reassigned or suspended.
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <form.Field name="role">
                {(field) => (
                  <div>
                    <label
                      htmlFor={`modal-role-${target.id}`}
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Role
                    </label>
                    <select
                      id={`modal-role-${target.id}`}
                      value={field.state.value}
                      onChange={(e) =>
                        field.handleChange(
                          e.target.value as (typeof ASSIGNABLE_ROLES)[number],
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
                    >
                      {ASSIGNABLE_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {formatRoleLabel(role)}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </form.Field>

              <form.Field name="accountStatus">
                {(field) => (
                  <div>
                    <label
                      htmlFor={`modal-status-${target.id}`}
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Account Status
                    </label>
                    <select
                      id={`modal-status-${target.id}`}
                      value={field.state.value}
                      onChange={(e) =>
                        field.handleChange(
                          e.target.value as (typeof ACCOUNT_STATUSES)[number],
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
                    >
                      {ACCOUNT_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </form.Field>
            </div>

            <form.Subscribe selector={(s) => s.values.role}>
              {(selectedRole) =>
                selectedRole === "pharmacist" ? (
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <form.Field name="pharmacistLicenseId">
                      {(field) => {
                        const err = extractFieldError(field.state.meta.errors);
                        return (
                          <div>
                            <label
                              htmlFor={`modal-rx-id-${target.id}`}
                              className="block text-xs font-semibold text-slate-700"
                            >
                              Pharmacist License ID
                            </label>
                            <input
                              id={`modal-rx-id-${target.id}`}
                              type="text"
                              value={field.state.value}
                              onBlur={field.handleBlur}
                              onChange={(e) => field.handleChange(e.target.value)}
                              placeholder="PRC-0001234"
                              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
                            />
                            {err ? (
                              <p className="mt-1 text-xs text-rose-600">{err}</p>
                            ) : null}
                          </div>
                        );
                      }}
                    </form.Field>

                    <form.Field name="pharmacistLicenseVerified">
                      {(field) => (
                        <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                          <input
                            type="checkbox"
                            checked={field.state.value}
                            onChange={(e) =>
                              field.handleChange(e.target.checked)
                            }
                            className="h-4 w-4 rounded border-slate-300 text-[#028187]"
                          />
                          Pharmacist License Verified
                        </label>
                      )}
                    </form.Field>
                  </div>
                ) : null
              }
            </form.Subscribe>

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
              <form.Subscribe selector={(s) => s.isSubmitting}>
                {(submitting) => (
                  <button
                    type="submit"
                    disabled={submitting}
                    className="rounded-lg bg-[#028187] px-5 py-2 text-xs font-semibold text-white hover:bg-[#02696e] disabled:opacity-50"
                  >
                    {submitting ? "Saving..." : "Save Changes"}
                  </button>
                )}
              </form.Subscribe>
            </div>
          </form>
        )}

        {isProtected ? (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
