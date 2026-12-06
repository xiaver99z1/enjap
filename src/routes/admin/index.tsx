import { Link, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { getCurrentSubjectFn } from "@/server/functions/session";

export const Route = createFileRoute("/admin/")({
  beforeLoad: async () => {
    const subject = await getCurrentSubjectFn();
    if (!subject || subject.role === "customer") {
      throw redirect({ to: "/admin/login" });
    }
    return { subject };
  },
  loader: ({ context }) => ({ subject: context.subject }),
  component: AdminDashboardPage,
});

function AdminDashboardPage() {
  const { subject } = Route.useLoaderData();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  async function handleSignOut() {
    setSignOutError(null);
    setSigningOut(true);
    try {
      const res = await authClient.signOut();
      if (res?.error) {
        setSignOutError(res.error.message ?? "Sign-out failed.");
        return;
      }
      await navigate({ to: "/admin/login" });
    } catch (err) {
      setSignOutError(err instanceof Error ? err.message : "Sign-out failed.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <span className="inline-flex rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
            Admin &amp; Operations Portal
          </span>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Role: {subject.role}
          </h1>
          <p className="text-xs text-slate-600">
            Status: {subject.accountStatus} · Email Verified:{" "}
            {subject.emailVerified ? "Yes" : "No"} · Pharmacist License:{" "}
            {subject.pharmacistLicenseVerified ? "Verified" : "Unverified"}
          </p>
        </div>

        <button
          type="button"
          disabled={signingOut}
          onClick={handleSignOut}
          className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {signingOut ? "Signing out..." : "Sign out"}
        </button>
      </div>

      {signOutError ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          {signOutError}
        </p>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {subject.role === "superadmin" ? (
          <div className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm space-y-3">
            <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
              Superadmin Exclusive
            </span>
            <h2 className="text-lg font-semibold text-slate-900">
              User &amp; ABAC Governance
            </h2>
            <p className="text-sm text-slate-600">
              View all registered accounts, assign ABAC roles (admin, pharmacist,
              inventory_manager, support, customer), manage account status, and verify
              age or pharmacist licenses.
            </p>
            <Link
              to="/admin/users"
              className="inline-flex rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Open User Management →
            </Link>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6 space-y-2">
            <span className="inline-flex rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              Restricted
            </span>
            <h2 className="text-lg font-semibold text-slate-900">User Management</h2>
            <p className="text-sm text-slate-600">
              Only <code className="font-mono">superadmin</code> may view the user
              directory and assign ABAC roles or verification attributes.
            </p>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
          <span className="inline-flex rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700">
            ABAC Policy Active
          </span>
          <h2 className="text-lg font-semibold text-slate-900">
            Role Capabilities Summary
          </h2>
          <ul className="space-y-1.5 text-xs text-slate-600">
            <li>
              • <strong>superadmin</strong>: Exclusive user governance &amp; ABAC role
              assignment, catalog/inventory/order operations (cannot approve medical
              prescriptions).
            </li>
            <li>
              • <strong>admin</strong>: Catalog, inventory, order fulfillment/refunds
              (no user management).
            </li>
            <li>
              • <strong>pharmacist</strong> (license-verified): Medicine catalog &amp;
              prescription approvals.
            </li>
            <li>
              • <strong>inventory_manager</strong>: Food/office catalog, stock, and
              order fulfillment.
            </li>
            <li>
              • <strong>support</strong>: Order lookup and refunds.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
