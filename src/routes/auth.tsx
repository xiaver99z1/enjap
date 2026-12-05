import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";

export const Route = createFileRoute("/auth")({
  component: AuthPage,
});

function AuthPage() {
  const { data: session, isPending, refetch } = authClient.useSession();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [needsVerificationEmail, setNeedsVerificationEmail] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);
    setNeedsVerificationEmail(false);
    setSubmitting(true);

    try {
      if (mode === "signup") {
        const res = await authClient.signUp.email({
          name,
          email,
          password,
        });
        if (res.error) {
          setErrorMessage(res.error.message ?? "Sign-up failed.");
          return;
        }
        setInfoMessage(
          "Account created. Check your email (or dev console) to verify your address before signing in.",
        );
        setNeedsVerificationEmail(true);
      } else {
        const res = await authClient.signIn.email({
          email,
          password,
        });
        if (res.error) {
          if (res.error.status === 403) {
            setNeedsVerificationEmail(true);
            setErrorMessage(
              "Please verify your email address before signing in.",
            );
          } else {
            setErrorMessage(res.error.message ?? "Sign-in failed.");
          }
          return;
        }
      }
      await refetch();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Authentication request failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendVerification() {
    if (!email) {
      setErrorMessage("Enter your email address first to resend verification.");
      return;
    }
    setErrorMessage(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      const res = await authClient.sendVerificationEmail({
        email,
        callbackURL: "/auth",
      });
      if (res.error) {
        setErrorMessage(res.error.message ?? "Failed to resend verification email.");
        return;
      }
      setInfoMessage("Verification email sent. Check your inbox (or dev server console).");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to resend verification email.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSignOut() {
    setErrorMessage(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      await authClient.signOut();
      await refetch();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Sign-out failed.");
    } finally {
      setSubmitting(false);
    }
  }

  if (isPending) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
        Checking session...
      </div>
    );
  }

  if (session?.user) {
    const user = session.user;
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
        <div>
          <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
            Authenticated via Better Auth
          </span>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{user.name}</h1>
          <p className="text-sm text-slate-600">{user.email}</p>
        </div>

        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
          <div>
            <dt className="text-slate-500">ABAC Role</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">{user.role}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Account Status</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">{user.accountStatus}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Email Verified</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {user.emailVerified ? "Yes" : "No"}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Age Verified</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {user.ageVerified ? "Yes" : "No"}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Pharmacist License</dt>
            <dd className="mt-0.5 font-semibold text-slate-900">
              {user.pharmacistLicenseVerified ? "Verified" : "Unverified"}
            </dd>
          </div>
        </dl>

        {errorMessage ? (
          <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{errorMessage}</p>
        ) : null}

        <button
          type="button"
          disabled={submitting}
          onClick={handleSignOut}
          className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
        >
          {submitting ? "Signing out..." : "Sign out"}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
      <div className="flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
        <button
          type="button"
          onClick={() => {
            setMode("signin");
            setErrorMessage(null);
            setInfoMessage(null);
          }}
          className={`flex-1 rounded-md py-2 transition-colors ${
            mode === "signin" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("signup");
            setErrorMessage(null);
            setInfoMessage(null);
          }}
          className={`flex-1 rounded-md py-2 transition-colors ${
            mode === "signup" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
          }`}
        >
          Create account
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === "signup" ? (
          <div>
            <label htmlFor="name" className="block text-xs font-semibold text-slate-700">
              Full name
            </label>
            <input
              id="name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
              placeholder="Alex Santos"
            />
          </div>
        ) : null}

        <div>
          <label htmlFor="email" className="block text-xs font-semibold text-slate-700">
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            placeholder="you@example.com"
          />
        </div>

        <div>
          <label htmlFor="password" className="block text-xs font-semibold text-slate-700">
            Password
          </label>
          <input
            id="password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-600 focus:outline-none"
            placeholder="At least 8 characters"
          />
        </div>

        {infoMessage ? (
          <p className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">{infoMessage}</p>
        ) : null}

        {errorMessage ? (
          <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{errorMessage}</p>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
        >
          {submitting
            ? "Please wait..."
            : mode === "signup"
              ? "Create customer account"
              : "Sign in"}
        </button>
      </form>

      {needsVerificationEmail ? (
        <button
          type="button"
          disabled={submitting}
          onClick={handleResendVerification}
          className="w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          Resend verification email
        </button>
      ) : null}

      <p className="text-xs text-slate-500">
        New accounts default to <code className="font-mono">role: &quot;customer&quot;</code>{" "}
        server-side (<code className="font-mono">input: false</code> in Better Auth) and
        require email verification.
      </p>
    </div>
  );
}
