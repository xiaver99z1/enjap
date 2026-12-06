import { useForm } from "@tanstack/react-form";
import { Link, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import { authClient } from "@/lib/auth-client";
import {
  FIELD_LIMITS,
  extractFieldError,
  signInFormSchema,
} from "@/lib/validation/auth";
import { getCurrentSubjectFn } from "@/server/functions/session";

export const Route = createFileRoute("/admin/login")({
  beforeLoad: async () => {
    const subject = await getCurrentSubjectFn();
    if (subject && subject.role !== "customer") {
      throw redirect({ to: "/admin" });
    }
    return { existingSubject: subject };
  },
  loader: ({ context }) => ({ existingSubject: context.existingSubject }),
  component: AdminLoginPage,
});

function AdminLoginPage() {
  const { existingSubject } = Route.useLoaderData();
  const navigate = useNavigate();
  const [errorMessage, setErrorMessage] = useState<string | null>(
    existingSubject?.role === "customer"
      ? "Customer accounts cannot access the staff/admin portal. Sign in with an administrator or staff account."
      : null,
  );
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [verificationEmailTarget, setVerificationEmailTarget] = useState<string | null>(
    null,
  );
  const [resending, setResending] = useState(false);

  const form = useForm({
    defaultValues: {
      email: "",
      password: "",
    },
    validators: {
      onSubmit: signInFormSchema,
    },
    onSubmit: async ({ value }) => {
      setErrorMessage(null);
      setInfoMessage(null);
      setVerificationEmailTarget(null);

      try {
        const parsed = signInFormSchema.parse(value);
        const res = await authClient.signIn.email({
          email: parsed.email,
          password: parsed.password,
        });
        if (res.error) {
          if (res.error.status === 403) {
            setVerificationEmailTarget(parsed.email);
            setErrorMessage(
              "Please verify your email address before signing into the admin portal.",
            );
          } else {
            setErrorMessage(res.error.message ?? "Admin sign-in failed.");
          }
          return;
        }

        const subject = await getCurrentSubjectFn();
        if (!subject || subject.role === "customer") {
          await authClient.signOut();
          setErrorMessage(
            "Access denied: customer accounts cannot sign in at /admin/login.",
          );
          return;
        }

        await navigate({ to: "/admin" });
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Authentication request failed.",
        );
      }
    },
  });

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    void form.handleSubmit();
  }

  async function handleResendVerification() {
    if (!verificationEmailTarget) {
      return;
    }
    setErrorMessage(null);
    setInfoMessage(null);
    setResending(true);
    try {
      const res = await authClient.sendVerificationEmail({
        email: verificationEmailTarget,
        callbackURL: "/admin/login",
      });
      if (res.error) {
        setErrorMessage(res.error.message ?? "Failed to resend verification email.");
        return;
      }
      setInfoMessage("Verification email sent. Check your inbox.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to resend verification email.",
      );
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
      <div>
        <span className="inline-flex rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
          Staff &amp; Admin Portal
        </span>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Admin Sign In</h1>
        <p className="mt-1 text-xs text-slate-600">
          Sign in with your verified <code className="font-mono">superadmin</code> or
          staff account. Customers should use{" "}
          <Link to="/auth" className="font-semibold text-emerald-700 hover:underline">
            /auth
          </Link>
          .
        </p>
      </div>

      <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
        <form.Field name="email">
          {(field) => {
            const fieldError = extractFieldError(field.state.meta.errors);
            return (
              <div>
                <label
                  htmlFor="admin-login-email"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Work Email
                </label>
                <input
                  id="admin-login-email"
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
              <PasswordInput
                id="admin-login-password"
                name={field.name}
                label="Password"
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={field.handleChange}
                maxLength={FIELD_LIMITS.PASSWORD_MAX}
                autoComplete="current-password"
                placeholder="Enter your password"
                error={fieldError}
              />
            );
          }}
        </form.Field>

        {infoMessage ? (
          <p className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
            {infoMessage}
          </p>
        ) : null}

        {errorMessage ? (
          <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{errorMessage}</p>
        ) : null}

        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
            >
              {isSubmitting ? "Signing in..." : "Sign in to Admin Portal"}
            </button>
          )}
        </form.Subscribe>
      </form>

      {verificationEmailTarget ? (
        <button
          type="button"
          disabled={resending}
          onClick={handleResendVerification}
          className="w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {resending ? "Sending..." : "Resend verification email"}
        </button>
      ) : null}
    </div>
  );
}
