import { useForm } from "@tanstack/react-form";
import { Link, createFileRoute, redirect, useLoaderData } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordRequirements } from "@/components/ui/password-requirements";
import {
  bootstrapSuperadminSchema,
  emailMaxSchema,
  emailSchema,
  extractFieldError,
  fullNameLiveSchema,
  fullNameSchema,
  passwordMaxSchema,
  passwordSchema,
  setupTokenMaxSchema,
  setupTokenSchema,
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
          : "Unable to check setup status.";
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
  const { branding } = useLoaderData({ from: "__root__" });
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
          err instanceof Error ? err.message : "Superadmin setup failed.",
        );
      }
    },
  });

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    void form.handleSubmit();
  }

  const setupTokenConfigured = status?.setupTokenConfigured ?? false;

  return (
    <div className="w-full max-w-md space-y-6">
      <div className="flex justify-center">
        <Link to="/" aria-label={branding.siteName}>
          <img
            src={branding.logoUrl}
            alt={branding.siteName}
            className="h-14 w-auto max-w-[240px] object-contain"
          />
        </Link>
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900">
          <h1 className="text-lg font-semibold">Setup unavailable</h1>
          <p className="mt-2 text-xs">{error}</p>
        </div>
      ) : completedEmail ? (
        <div className="rounded-xl border border-emerald-200 bg-white p-6 shadow-sm space-y-4">
          <h1 className="text-xl font-bold text-slate-900">Verify your email</h1>
          <p className="text-sm text-slate-600">
            Account <strong>{completedEmail}</strong> has been created. Please check
            your email and click the verification link before signing in.
          </p>
          <Link
            to="/admin/login"
            className="inline-flex rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Go to Admin Login
          </Link>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <h1 className="text-center text-xl font-bold text-slate-900">
            Create Initial Superadmin
          </h1>

          {!setupTokenConfigured ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Setup is currently disabled. Configure a setup token on the server to
              continue.
            </div>
          ) : null}

          <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
            <form.Field
              name="name"
              validators={{
                onChange: fullNameLiveSchema,
                onBlur: fullNameSchema,
              }}
            >
              {(field) => {
                const fieldError = extractFieldError(field.state.meta.errors);
                return (
                  <div>
                    <label
                      htmlFor="setup-name"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Full name
                    </label>
                    <input
                      id="setup-name"
                      name={field.name}
                      type="text"
                      required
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
                      placeholder="Enter your full name"
                    />
                    {fieldError ? (
                      <p className="mt-1 text-xs text-rose-600">{fieldError}</p>
                    ) : null}
                  </div>
                );
              }}
            </form.Field>

            <form.Field
              name="email"
              validators={{
                onChange: emailMaxSchema,
                onBlur: emailSchema,
              }}
            >
              {(field) => {
                const fieldError = extractFieldError(field.state.meta.errors);
                return (
                  <div>
                    <label
                      htmlFor="setup-email"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Email
                    </label>
                    <input
                      id="setup-email"
                      name={field.name}
                      type="email"
                      required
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
                      placeholder="you@example.com"
                    />
                    {fieldError ? (
                      <p className="mt-1 text-xs text-rose-600">{fieldError}</p>
                    ) : null}
                  </div>
                );
              }}
            </form.Field>

            <form.Field
              name="password"
              validators={{
                onChange: passwordMaxSchema,
                onBlur: passwordSchema,
              }}
            >
              {(field) => {
                const fieldError = extractFieldError(field.state.meta.errors);
                return (
                  <div>
                    <PasswordInput
                      id="setup-password"
                      name={field.name}
                      label="Password"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                      autoComplete="new-password"
                      placeholder="Enter password"
                      error={fieldError}
                    />
                    <PasswordRequirements password={field.state.value} />
                  </div>
                );
              }}
            </form.Field>

            <form.Field
              name="setupToken"
              validators={{
                onChange: setupTokenMaxSchema,
                onBlur: setupTokenSchema,
              }}
            >
              {(field) => {
                const fieldError = extractFieldError(field.state.meta.errors);
                return (
                  <PasswordInput
                    id="setup-token"
                    name={field.name}
                    label="Setup token"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={field.handleChange}
                    autoComplete="off"
                    placeholder="Enter setup token"
                    error={fieldError}
                    showLabel="Show setup token"
                    hideLabel="Hide setup token"
                  />
                );
              }}
            </form.Field>

            {errorMessage ? (
              <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
                {errorMessage}
              </p>
            ) : null}

            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) => (
                <button
                  type="submit"
                  disabled={isSubmitting || !setupTokenConfigured}
                  className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                >
                  {isSubmitting ? "Creating account..." : "Create superadmin"}
                </button>
              )}
            </form.Subscribe>
          </form>
        </div>
      )}

      <div className="text-center">
        <Link to="/" className="text-xs text-slate-500 hover:text-slate-800">
          ← Go to {branding.siteName}
        </Link>
      </div>
    </div>
  );
}
