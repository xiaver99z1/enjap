import { useForm } from "@tanstack/react-form";
import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import {
  ACCOUNT_STATUSES,
  ASSIGNABLE_ROLES,
  USER_GOVERNANCE_LIMITS,
  userGovernanceFormSchema,
} from "@/lib/validation/users";
import { extractFieldError } from "@/lib/validation/auth";
import { getCurrentSubjectFn } from "@/server/functions/session";
import { listUsersFn, updateUserGovernanceFn } from "@/server/functions/users";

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

type ListedUser = Awaited<ReturnType<typeof listUsersFn>>[number];

function AdminUsersPage() {
  const { users } = Route.useLoaderData();
  const router = useRouter();
  const [editingUserId, setEditingUserId] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link to="/admin" className="text-xs font-semibold text-emerald-700 hover:underline">
            ← Back to Admin Portal
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            User &amp; ABAC Management
          </h1>
          <p className="text-xs text-slate-600">
            Superadmin-only console to assign user roles, account status, age
            verification, and pharmacist license verification.
          </p>
        </div>
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          {users.length} {users.length === 1 ? "user" : "users"}
        </span>
      </div>

      <div className="space-y-4">
        {users.map((u) => (
          <div
            key={u.id}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-slate-900">{u.name}</h2>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                    {u.role}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      u.accountStatus === "active"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {u.accountStatus}
                  </span>
                </div>
                <p className="text-xs text-slate-600">{u.email}</p>
                <p className="text-xs text-slate-500">
                  Email Verified: {u.emailVerified ? "Yes" : "No"} · Age Verified:{" "}
                  {u.ageVerified ? "Yes" : "No"} · Pharmacist License:{" "}
                  {u.pharmacistLicenseId ? u.pharmacistLicenseId : "None"} (
                  {u.pharmacistLicenseVerified ? "Verified" : "Unverified"})
                </p>
              </div>

              {u.role === "superadmin" ? (
                <span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800">
                  Sole Superadmin (Protected)
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setEditingUserId((prev) => (prev === u.id ? null : u.id))
                  }
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {editingUserId === u.id ? "Close" : "Assign ABAC / Role"}
                </button>
              )}
            </div>

            {editingUserId === u.id && u.role !== "superadmin" ? (
              <UserGovernanceEditor
                target={u}
                onSaved={async () => {
                  setEditingUserId((prev) => (prev === u.id ? null : prev));
                  await router.invalidate();
                }}
              />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function UserGovernanceEditor({
  target,
  onSaved,
}: {
  target: ListedUser;
  onSaved: () => Promise<void>;
}) {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const initialRole =
    target.role === "superadmin" ? ("customer" as const) : target.role;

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
        if (parsed.ageVerified !== target.ageVerified) {
          payload.ageVerified = parsed.ageVerified;
        }
        if (normalizedLicense !== target.pharmacistLicenseId) {
          payload.pharmacistLicenseId = normalizedLicense;
        }
        if (parsed.pharmacistLicenseVerified !== target.pharmacistLicenseVerified) {
          payload.pharmacistLicenseVerified = parsed.pharmacistLicenseVerified;
        }

        if (Object.keys(payload).length === 1) {
          await onSaved();
          return;
        }

        await updateUserGovernanceFn({ data: payload });
        await onSaved();
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to update user ABAC attributes.",
        );
      }
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    void form.handleSubmit();
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mt-4 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2"
    >
      <form.Field name="role">
        {(field) => (
          <div>
            <label
              htmlFor={`role-${target.id}`}
              className="block text-xs font-semibold text-slate-700"
            >
              ABAC Role
            </label>
            <select
              id={`role-${target.id}`}
              name={field.name}
              value={field.state.value}
              onChange={(e) =>
                field.handleChange(
                  e.target.value as (typeof ASSIGNABLE_ROLES)[number],
                )
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            >
              {ASSIGNABLE_ROLES.map((role) => (
                <option key={role} value={role}>
                  {role}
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
              htmlFor={`status-${target.id}`}
              className="block text-xs font-semibold text-slate-700"
            >
              Account Status
            </label>
            <select
              id={`status-${target.id}`}
              name={field.name}
              value={field.state.value}
              onChange={(e) =>
                field.handleChange(
                  e.target.value as (typeof ACCOUNT_STATUSES)[number],
                )
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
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

      <form.Field name="pharmacistLicenseId">
        {(field) => {
          const fieldError = extractFieldError(field.state.meta.errors);
          return (
            <div>
              <label
                htmlFor={`license-${target.id}`}
                className="block text-xs font-semibold text-slate-700"
              >
                Pharmacist License ID (optional)
              </label>
              <input
                id={`license-${target.id}`}
                name={field.name}
                type="text"
                maxLength={USER_GOVERNANCE_LIMITS.LICENSE_ID_MAX}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => field.handleChange(e.target.value)}
                placeholder="PRC-0001234"
                className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                  fieldError
                    ? "border-rose-400 focus:border-rose-600"
                    : "border-slate-300 focus:border-emerald-600"
                }`}
              />
              {fieldError ? (
                <p className="mt-1 text-xs text-rose-600">{fieldError}</p>
              ) : null}
            </div>
          );
        }}
      </form.Field>

      <div className="flex flex-col justify-center gap-2 pt-2">
        <form.Field name="ageVerified">
          {(field) => (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={field.state.value}
                onChange={(e) => field.handleChange(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600"
              />
              <span>Age Verified (required for age-restricted medicine)</span>
            </label>
          )}
        </form.Field>

        <form.Field name="pharmacistLicenseVerified">
          {(field) => (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={field.state.value}
                onChange={(e) => field.handleChange(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600"
              />
              <span>Pharmacist License Verified (allows Rx approval)</span>
            </label>
          )}
        </form.Field>
      </div>

      {errorMessage ? (
        <p className="sm:col-span-2 rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
          {errorMessage}
        </p>
      ) : null}

      <div className="sm:col-span-2 flex justify-end">
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {isSubmitting ? "Saving..." : "Save ABAC Changes"}
            </button>
          )}
        </form.Subscribe>
      </div>
    </form>
  );
}
