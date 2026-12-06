import { useForm } from "@tanstack/react-form";
import { Link, createFileRoute, redirect } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordRequirements } from "@/components/ui/password-requirements";
import {
  FIELD_LIMITS,
  bootstrapSuperadminSchema,
  extractFieldError,
} from "@/lib/validation/auth";
import { bootstrapSuperadminFn, getSetupStatusFn } from "@/server/functions/setup";

export const Route = createFileRoute("/admin/setup")({
  beforeLoad: async () => {
    let status: { needsSetup: boolean; setupTokenConfigured: boolean } | null = null;
    let error: string | null = null;

    try {
      status = await getSetupStatusFn();
    } catch (err) {
      error =
        err instanceof Error
          ? err.message
          : "Unable to inspect database setup status.";
    }

    if (status && !status.needsSetup) {
      throw redirect({ to: "/admin/login" });
    }

    return { status, error };
  },
  loader: ({ context }) => ({
    status: context.status,
    error: context.error,
  }),
  component: AdminSetupPage,
});

function AdminSetupPage() {
  const { status, error } = Route.useLoaderData();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completedEmail, setCompletedEmail] = useState<string | null>(null);

  const form = useForm({
    defaultValues: {
      name: "",
      email: "",
      password: "",
      setupToken: "",
    },
    validators: {
      onSubmit: bootstrapSuperadminSchema,
    },
    onSubmit: async ({ value }) => {
      setErrorMessage(null);
      try {
        const result = await bootstrapSuperadminFn({
          data: bootstrapSuperadminSchema.parse(value),
        });
        setCompletedEmail(result.email);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Superadmin bootstrap failed.",
        );
      }
    },
  });

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    void form.handleSubmit();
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
          <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">/admin/setup</code>{" "}
          is now permanently locked. Open the verification link sent to your inbox (or
          logged in the dev server console if no SMTP/Resend transport is configured)
          before signing in.
        </p>
        <Link
          to="/admin/login"
          className="inline-flex rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          Go to Admin Login
        </Link>
      </div>
    );
  }

  const setupTokenConfigured = status?.setupTokenConfigured ?? false;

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

      {!setupTokenConfigured ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          Set <code className="font-mono">SUPERADMIN_SETUP_TOKEN</code> (at least{" "}
          {FIELD_LIMITS.SETUP_TOKEN_MIN} characters) in your{" "}
          <code className="font-mono">.env</code> or Vercel Environment Variables to
          enable setup.
        </div>
      ) : null}

      <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
        <form.Field name="name">
          {(field) => {
            const fieldError = extractFieldError(field.state.meta.errors);
            return (
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setup-name"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Full name
                  </label>
                  <span className="text-[11px] text-slate-400">
                    {field.state.value.length}/{FIELD_LIMITS.NAME_MAX}
                  </span>
                </div>
                <input
                  id="setup-name"
                  name={field.name}
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.NAME_MAX}
                  autoComplete="name"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  aria-invalid={Boolean(fieldError)}
                  className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                    fieldError
                      ? "border-rose-400 focus:border-rose-600"
                      : "border-slate-300 focus:border-emerald-600"
                  }`}
                  placeholder="Root Operator"
                />
                {fieldError ? (
                  <p className="mt-1 text-xs text-rose-600">{fieldError}</p>
                ) : null}
              </div>
            );
          }}
        </form.Field>

        <form.Field name="email">
          {(field) => {
            const fieldError = extractFieldError(field.state.meta.errors);
            return (
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="setup-email"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Email
                  </label>
                  <span className="text-[11px] text-slate-400">
                    {field.state.value.length}/{FIELD_LIMITS.EMAIL_MAX}
                  </span>
                </div>
                <input
                  id="setup-email"
                  name={field.name}
                  type="email"
                  required
                  maxLength={FIELD_LIMITS.EMAIL_MAX}
                  autoComplete="email"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                  aria-invalid={Boolean(fieldError)}
                  className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                    fieldError
                      ? "border-rose-400 focus:border-rose-600"
                      : "border-slate-300 focus:border-emerald-600"
                  }`}
                  placeholder="admin@enjap.com"
                />
                {fieldError ? (
                  <p className="mt-1 text-xs text-rose-600">{fieldError}</p>
                ) : null}
              </div>
            );
          }}
        </form.Field>

        <form.Field name="password">
          {(field) => {
            const fieldError = extractFieldError(field.state.meta.errors);
            return (
              <div>
                <PasswordInput
                  id="setup-password"
                  name={field.name}
                  label={`Password (${FIELD_LIMITS.PASSWORD_MIN}–${FIELD_LIMITS.PASSWORD_MAX} characters)`}
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={field.handleChange}
                  maxLength={FIELD_LIMITS.PASSWORD_MAX}
                  autoComplete="new-password"
                  placeholder="Create a strong password"
                  error={fieldError}
                />
                <PasswordRequirements password={field.state.value} />
              </div>
            );
          }}
        </form.Field>

        <form.Field name="setupToken">
          {(field) => {
            const fieldError = extractFieldError(field.state.meta.errors);
            return (
              <PasswordInput
                id="setup-token"
                name={field.name}
                label={`Setup token (${FIELD_LIMITS.SETUP_TOKEN_MIN}–${FIELD_LIMITS.SETUP_TOKEN_MAX} characters)`}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={field.handleChange}
                maxLength={FIELD_LIMITS.SETUP_TOKEN_MAX}
                autoComplete="off"
                placeholder="SUPERADMIN_SETUP_TOKEN from .env"
                error={fieldError}
                showLabel="Show setup token"
                hideLabel="Hide setup token"
              />
            );
          }}
        </form.Field>

        {errorMessage ? (
          <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{errorMessage}</p>
        ) : null}

        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <button
              type="submit"
              disabled={isSubmitting || !setupTokenConfigured}
              className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
            >
              {isSubmitting ? "Creating superadmin..." : "Bootstrap superadmin"}
            </button>
          )}
        </form.Subscribe>
      </form>
    </div>
  );
}
