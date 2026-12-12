import { useForm } from "@tanstack/react-form";
import { Link, createFileRoute, useLoaderData } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { z } from "zod";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordRequirements } from "@/components/ui/password-requirements";
import { authClient } from "@/lib/auth-client";
import {
  extractFieldError,
  passwordMaxSchema,
  passwordSchema,
  resetPasswordFormSchema,
} from "@/lib/validation/auth";

const resetPasswordSearchSchema = z.object({
  token: z.string().optional(),
  error: z.string().optional(),
  from: z.string().optional(),
});

export const Route = createFileRoute("/reset-password")({
  validateSearch: (search) => resetPasswordSearchSchema.parse(search),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { token, error, from } = Route.useSearch();
  const { branding } = useLoaderData({ from: "__root__" });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState(false);

  const returnToAdmin = from === "admin";
  const hasInvalidToken = error === "INVALID_TOKEN" || !token;

  const form = useForm({
    defaultValues: {
      newPassword: "",
      confirmNewPassword: "",
    },
    validators: {
      onSubmit: resetPasswordFormSchema,
    },
    onSubmit: async ({ value }) => {
      if (!token) {
        setErrorMessage("Reset token is missing or invalid.");
        return;
      }
      setErrorMessage(null);
      try {
        const parsed = resetPasswordFormSchema.parse(value);
        const res = await authClient.resetPassword({
          newPassword: parsed.newPassword,
          token,
        });
        if (res.error) {
          setErrorMessage(res.error.message ?? "Failed to reset password.");
          return;
        }
        setResetSuccess(true);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to reset password.",
        );
      }
    },
  });

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    void form.handleSubmit();
  }

  return (
    <div className="w-full max-w-sm space-y-6">
      <div className="flex justify-center">
        <Link to="/" aria-label={branding.siteName}>
          <img
            src={branding.logoUrl}
            alt={branding.siteName}
            className="h-14 w-auto max-w-[240px] object-contain"
          />
        </Link>
      </div>

      <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-center text-lg font-semibold text-slate-900">
          Reset Password
        </h1>

        {resetSuccess ? (
          <div className="space-y-4">
            <p className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
              Your password has been reset. You can now sign in with your new password.
            </p>
            <Link
              to={returnToAdmin ? "/admin/login" : "/"}
              className="block w-full rounded-lg bg-[#028187] px-4 py-2.5 text-center text-sm font-semibold text-white transition-colors hover:bg-[#02696e]"
            >
              {returnToAdmin ? "Go to Admin Sign In" : `Back to ${branding.siteName}`}
            </Link>
          </div>
        ) : hasInvalidToken ? (
          <div className="space-y-4">
            <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
              This password reset link is invalid or has expired. Please request a new one.
            </p>
            <Link
              to={returnToAdmin ? "/admin/login" : "/"}
              className="block w-full rounded-lg border border-slate-300 px-4 py-2.5 text-center text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {returnToAdmin ? "Back to Admin Sign In" : `Back to ${branding.siteName}`}
            </Link>
          </div>
        ) : (
          <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
            <form.Field
              name="newPassword"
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
                      id="reset-new-password"
                      name={field.name}
                      label="New password"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                      autoComplete="new-password"
                      placeholder="Enter new password"
                      error={fieldError}
                    />
                    <PasswordRequirements password={field.state.value} />
                  </div>
                );
              }}
            </form.Field>

            <form.Field
              name="confirmNewPassword"
              validators={{
                onChangeListenTo: ["newPassword"],
                onChange: ({ value, fieldApi }) => {
                  const pw = fieldApi.form.getFieldValue("newPassword");
                  if (!value) {
                    return "Please confirm your new password.";
                  }
                  return value === pw ? undefined : "Passwords do not match.";
                },
              }}
            >
              {(field) => {
                const fieldError = extractFieldError(field.state.meta.errors);
                return (
                  <PasswordInput
                    id="reset-confirm-password"
                    name={field.name}
                    label="Confirm new password"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={field.handleChange}
                    autoComplete="new-password"
                    placeholder="Re-enter new password"
                    error={fieldError}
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
                  disabled={isSubmitting}
                  className="w-full rounded-lg bg-[#028187] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#02696e] disabled:opacity-50"
                >
                  {isSubmitting ? "Resetting..." : "Set New Password"}
                </button>
              )}
            </form.Subscribe>
          </form>
        )}
      </div>

      <div className="text-center">
        <Link
          to={returnToAdmin ? "/admin/login" : "/"}
          className="text-xs text-slate-500 hover:text-slate-800"
        >
          ← Go to {branding.siteName}
        </Link>
      </div>
    </div>
  );
}
