import { useForm } from "@tanstack/react-form";
import { type FormEvent, useState } from "react";
import { authClient } from "@/lib/auth-client";
import {
  emailMaxSchema,
  emailSchema,
  extractFieldError,
  forgotPasswordFormSchema,
} from "@/lib/validation/auth";

export function ForgotPasswordForm({
  initialEmail = "",
  redirectTo,
  onBackToSignIn,
  submitButtonClassName = "w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50",
}: {
  initialEmail?: string;
  redirectTo: string;
  onBackToSignIn: () => void;
  submitButtonClassName?: string;
}) {
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const form = useForm({
    defaultValues: {
      email: initialEmail,
    },
    validators: {
      onSubmit: forgotPasswordFormSchema,
    },
    onSubmit: async ({ value }) => {
      setInfoMessage(null);
      setErrorMessage(null);
      try {
        const parsed = forgotPasswordFormSchema.parse(value);
        const res = await authClient.requestPasswordReset({
          email: parsed.email,
          redirectTo,
        });
        if (res.error) {
          setErrorMessage(
            res.error.message ?? "Unable to send password reset email.",
          );
          return;
        }
        setInfoMessage(
          "If an account exists for that email, a password reset link has been sent.",
        );
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Failed to request password reset.",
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
    <div className="space-y-4">
      <p className="text-xs text-slate-600">
        Enter your account email address and we will send you a password reset link.
      </p>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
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
                  htmlFor="forgot-password-email"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Email Address
                </label>
                <input
                  id="forgot-password-email"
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
                      : "border-slate-300 focus:border-[#028187]"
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

        {infoMessage ? (
          <p className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
            {infoMessage}
          </p>
        ) : null}

        {errorMessage ? (
          <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
            {errorMessage}
          </p>
        ) : null}

        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(isSubmitting) => (
            <button
              type="submit"
              disabled={isSubmitting}
              className={submitButtonClassName}
            >
              {isSubmitting ? "Sending link..." : "Send Reset Link"}
            </button>
          )}
        </form.Subscribe>
      </form>

      <button
        type="button"
        onClick={onBackToSignIn}
        className="w-full text-center text-xs font-medium text-slate-600 hover:text-slate-900"
      >
        ← Back to sign in
      </button>
    </div>
  );
}
