import { Link, createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { bootstrapSuperadminFn, getSetupStatusFn } from "@/server/functions/setup";

export const Route = createFileRoute("/setup")({
  loader: async () => {
    try {
      const status = await getSetupStatusFn();
      return { status, error: null as string | null };
    } catch (err) {
      return {
        status: null,
        error:
          err instanceof Error
            ? err.message
            : "Unable to inspect database setup status.",
      };
    }
  },
  component: SetupPage,
});

function SetupPage() {
  const { status, error } = Route.useLoaderData();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completedEmail, setCompletedEmail] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    try {
      const result = await bootstrapSuperadminFn({
        data: { name, email, password, setupToken },
      });
      setCompletedEmail(result.email);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Superadmin bootstrap failed.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (error) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
        <h1 className="text-lg font-semibold">Setup unavailable</h1>
        <p className="mt-2 text-xs">{error}</p>
      </div>
    );
  }

  if (completedEmail) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm space-y-4">
        <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
          Superadmin Created
        </span>
        <h1 className="text-xl font-bold text-slate-900">Verify your email to sign in</h1>
        <p className="text-sm text-slate-600">
          Superadmin account <strong>{completedEmail}</strong> was created and{" "}
          <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">/setup</code> is
          now permanently locked. Open the verification link sent to your inbox (or
          logged in the dev server console if <code className="text-xs">RESEND_API_KEY</code>{" "}
          is not set) before signing in.
        </p>
        <Link
          to="/auth"
          className="inline-flex rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          Go to Sign In
        </Link>
      </div>
    );
  }

  if (!status?.needsSetup) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
          Setup Locked
        </span>
        <h1 className="text-xl font-bold text-slate-900">
          Initial superadmin is already configured
        </h1>
        <p className="text-sm text-slate-600">
          Bootstrap is disabled because users already exist in the database.
        </p>
        <Link
          to="/auth"
          className="inline-flex rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          Go to Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
      <div>
        <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
          Superadmin Bootstrap
        </span>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          Create Initial Superadmin
        </h1>
        <p className="mt-1 text-xs text-slate-600">
          Available only when no superadmin exists in Neon and guarded by{" "}
          <code className="rounded bg-slate-100 px-1 py-0.5">SUPERADMIN_SETUP_TOKEN</code>.
        </p>
      </div>

      {!status.setupTokenConfigured ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          Set <code className="font-mono">SUPERADMIN_SETUP_TOKEN</code> (at least 32
          characters) in your <code className="font-mono">.env</code> and restart the
          server to enable setup.
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="setup-name" className="block text-xs font-semibold text-slate-700">
            Full name
          </label>
          <input
            id="setup-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            placeholder="Root Operator"
          />
        </div>

        <div>
          <label htmlFor="setup-email" className="block text-xs font-semibold text-slate-700">
            Email
          </label>
          <input
            id="setup-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            placeholder="admin@enjap.com"
          />
        </div>

        <div>
          <label htmlFor="setup-password" className="block text-xs font-semibold text-slate-700">
            Password (min 12 characters)
          </label>
          <input
            id="setup-password"
            type="password"
            required
            minLength={12}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="setup-token" className="block text-xs font-semibold text-slate-700">
            Setup token
          </label>
          <input
            id="setup-token"
            type="password"
            required
            minLength={32}
            value={setupToken}
            onChange={(e) => setSetupToken(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            placeholder="SUPERADMIN_SETUP_TOKEN from .env"
          />
        </div>

        {errorMessage ? (
          <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{errorMessage}</p>
        ) : null}

        <button
          type="submit"
          disabled={submitting || !status.setupTokenConfigured}
          className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
        >
          {submitting ? "Creating superadmin..." : "Bootstrap superadmin"}
        </button>
      </form>
    </div>
  );
}
