import { useForm } from "@tanstack/react-form";
import {
  createFileRoute,
  redirect,
  useLoaderData,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { type FormEvent, useCallback, useState } from "react";
import {
  CaptchaField,
  type CaptchaSubmissionValue,
  buildCaptchaRequestHeaders,
} from "@/components/auth/captcha-field";
import { CenteredAuthShell } from "@/components/auth/centered-auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { PasswordInput } from "@/components/ui/password-input";
import { authClient } from "@/lib/auth-client";
import {
  emailMaxSchema,
  emailSchema,
  extractFieldError,
  passwordMaxSchema,
  signInFormSchema,
} from "@/lib/validation/auth";
import { getLoginCaptchaStateFn } from "@/server/functions/captcha";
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
  const { branding } = useLoaderData({ from: "__root__" });
  const router = useRouter();
  const navigate = useNavigate();
  const { refetch } = authClient.useSession();
  const [errorMessage, setErrorMessage] = useState<string | null>(
    existingSubject?.role === "customer"
      ? "This login is restricted to staff and administrator accounts."
      : null,
  );
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [verificationEmailTarget, setVerificationEmailTarget] = useState<string | null>(
    null,
  );
  const [resending, setResending] = useState(false);
  const [viewMode, setViewMode] = useState<"signin" | "forgot">("signin");
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaValue, setCaptchaValue] = useState<CaptchaSubmissionValue | null>(
    null,
  );
  const [captchaRefreshSignal, setCaptchaRefreshSignal] = useState(0);

  const checkCaptchaState = useCallback(async (email: string) => {
    const trimmed = email.trim();
    if (!trimmed) {
      return;
    }
    try {
      const state = await getLoginCaptchaStateFn({ data: { email: trimmed } });
      setCaptchaRequired(state.required);
    } catch (err) {
      console.error("Failed to check login CAPTCHA requirement:", err);
    }
  }, []);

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
        const state = await getLoginCaptchaStateFn({
          data: { email: parsed.email },
        });
        const needsCaptcha = captchaRequired || state.required;
        if (state.required && !captchaRequired) {
          setCaptchaRequired(true);
          setErrorMessage(
            "CAPTCHA verification is required after 3 failed sign-in attempts.",
          );
          return;
        }

        const headers = needsCaptcha
          ? buildCaptchaRequestHeaders(captchaValue)
          : {};
        if (needsCaptcha && Object.keys(headers).length === 0) {
          setErrorMessage("Please complete the CAPTCHA verification.");
          return;
        }

        const res = await authClient.signIn.email(
          {
            email: parsed.email,
            password: parsed.password,
          },
          { headers },
        );
        if (res.error) {
          const nextState = await getLoginCaptchaStateFn({
            data: { email: parsed.email },
          }).catch(() => ({ required: needsCaptcha, failedCount: 0 }));
          setCaptchaRequired(nextState.required);
          if (nextState.required) {
            setCaptchaRefreshSignal((n) => n + 1);
          }

          if (res.error.status === 403) {
            setVerificationEmailTarget(parsed.email);
            setErrorMessage(
              "Please verify your email address before signing in.",
            );
          } else {
            setErrorMessage(res.error.message ?? "Sign-in failed.");
          }
          return;
        }

        const subject = await getCurrentSubjectFn();
        if (!subject || subject.role === "customer") {
          await authClient.signOut();
          setErrorMessage(
            "Access denied: customer accounts cannot sign in here.",
          );
          return;
        }

        await refetch();
        await navigate({
          to: subject.role === "rider" ? "/admin/deliveries" : "/admin",
          replace: true,
        });
        await router.invalidate();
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
      setInfoMessage("Verification email sent. Please check your inbox.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to resend verification email.",
      );
    } finally {
      setResending(false);
    }
  }

  return (
    <CenteredAuthShell branding={branding} maxWidthClassName="max-w-sm">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
        <h1 className="text-center text-lg font-semibold text-slate-900">
          {viewMode === "forgot" ? "Forgot Password" : "Admin Sign In"}
        </h1>

        {viewMode === "forgot" ? (
          <ForgotPasswordForm
            initialEmail={form.getFieldValue("email")}
            redirectTo="/reset-password?from=admin"
            onBackToSignIn={() => {
              setViewMode("signin");
              setErrorMessage(null);
              setInfoMessage(null);
            }}
          />
        ) : (
          <>
            <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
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
                        htmlFor="admin-login-email"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Email Address
                      </label>
                      <input
                        id="admin-login-email"
                        name={field.name}
                        type="email"
                        required
                        autoComplete="email"
                        value={field.state.value}
                        onBlur={() => {
                          field.handleBlur();
                          void checkCaptchaState(field.state.value);
                        }}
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
                }}
              >
                {(field) => {
                  const fieldError = extractFieldError(field.state.meta.errors);
                  return (
                    <div className="space-y-1.5">
                      <PasswordInput
                        id="admin-login-password"
                        name={field.name}
                        label="Password"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={field.handleChange}
                        autoComplete="current-password"
                        placeholder="Enter password"
                        error={fieldError}
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setErrorMessage(null);
                            setInfoMessage(null);
                            setViewMode("forgot");
                          }}
                          className="text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
                        >
                          Forgot password?
                        </button>
                      </div>
                    </div>
                  );
                }}
              </form.Field>

              {captchaRequired ? (
                <CaptchaField
                  refreshSignal={captchaRefreshSignal}
                  onChange={setCaptchaValue}
                />
              ) : null}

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
                    className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {isSubmitting ? "Signing in..." : "Log In"}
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
          </>
        )}
      </div>
    </CenteredAuthShell>
  );
}
