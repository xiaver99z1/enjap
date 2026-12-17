import { useForm } from "@tanstack/react-form";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordRequirements } from "@/components/ui/password-requirements";
import { authClient } from "@/lib/auth-client";
import {
  emailMaxSchema,
  emailSchema,
  extractFieldError,
  fullNameLiveSchema,
  fullNameSchema,
  passwordMaxSchema,
  passwordSchema,
  signInFormSchema,
  signUpFormSchema,
} from "@/lib/validation/auth";
import { getLoginCaptchaStateFn } from "@/server/functions/captcha";
import {
  CaptchaField,
  type CaptchaSubmissionValue,
  buildCaptchaRequestHeaders,
} from "./captcha-field";
import { ForgotPasswordForm } from "./forgot-password-form";

type AuthModalMode = "signin" | "signup" | "forgot";

export function FrontAuthModal({
  open,
  logoUrl,
  siteName,
  socialProviders,
  onClose,
  onAuthenticated,
}: {
  open: boolean;
  logoUrl: string;
  siteName: string;
  socialProviders: {
    facebookEnabled: boolean;
    googleEnabled: boolean;
  };
  onClose: () => void;
  onAuthenticated: () => Promise<void>;
}) {
  const [mode, setMode] = useState<AuthModalMode>("signin");
  const [forgotInitialEmail, setForgotInitialEmail] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [verificationEmailTarget, setVerificationEmailTarget] = useState<
    string | null
  >(null);
  const [registrationCompletedEmail, setRegistrationCompletedEmail] = useState<
    string | null
  >(null);
  const [resending, setResending] = useState(false);
  const [socialBusy, setSocialBusy] = useState<"facebook" | "google" | null>(
    null,
  );

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  async function handleResendVerification() {
    const targetEmail = registrationCompletedEmail ?? verificationEmailTarget;
    if (!targetEmail) {
      setErrorMessage("Enter your email address first to resend verification.");
      return;
    }
    setErrorMessage(null);
    setInfoMessage(null);
    setResending(true);
    try {
      const res = await authClient.sendVerificationEmail({
        email: targetEmail,
        callbackURL: "/",
      });
      if (res.error) {
        setErrorMessage(
          res.error.message ?? "Failed to resend verification email.",
        );
        return;
      }
      setInfoMessage("Verification email sent. Please check your inbox.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Failed to resend verification email.",
      );
    } finally {
      setResending(false);
    }
  }

  async function handleSocialAuth(provider: "facebook" | "google") {
    setErrorMessage(null);
    setInfoMessage(null);
    if (provider === "facebook" && !socialProviders.facebookEnabled) {
      setErrorMessage(
        "Facebook sign-in is not configured yet. Add FACEBOOK_CLIENT_ID and FACEBOOK_CLIENT_SECRET in .env.",
      );
      return;
    }
    if (provider === "google" && !socialProviders.googleEnabled) {
      setErrorMessage(
        "Google sign-in is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.",
      );
      return;
    }

    setSocialBusy(provider);
    try {
      const callbackURL = `${window.location.pathname || "/"}${window.location.search || ""}`;
      const res = await authClient.signIn.social({
        provider,
        callbackURL,
      });
      if (res?.error) {
        setErrorMessage(
          res.error.message ?? `Failed to sign in with ${provider}.`,
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : `Social sign-in failed.`,
      );
    } finally {
      setSocialBusy(null);
    }
  }

  function switchMode(next: AuthModalMode) {
    setMode(next);
    setErrorMessage(null);
    setInfoMessage(null);
    setVerificationEmailTarget(null);
    setRegistrationCompletedEmail(null);
  }

  const showSocialButtons = mode === "signin" || (mode === "signup" && !registrationCompletedEmail);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Sign in"
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="flex items-center justify-between gap-3">
          <img
            src={logoUrl}
            alt={siteName}
            className="h-9 w-auto max-w-[160px] object-contain"
          />
          <button
            type="button"
            aria-label="Close sign in dialog"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ✕
          </button>
        </div>

        <div className="mt-5 flex rounded-lg bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => switchMode("signin")}
            className={`flex-1 rounded-md py-2 transition-colors ${
              mode === "signin"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600"
            }`}
          >
            Email Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode("signup")}
            className={`flex-1 rounded-md py-2 transition-colors ${
              mode === "signup"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600"
            }`}
          >
            Create Account
          </button>
        </div>

        <div className="mt-5">
          {mode === "forgot" ? (
            <ForgotPasswordForm
              initialEmail={forgotInitialEmail}
              redirectTo="/reset-password"
              submitButtonClassName="w-full rounded-lg bg-[#028187] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#02696e] disabled:opacity-50"
              onBackToSignIn={() => switchMode("signin")}
            />
          ) : mode === "signin" ? (
            <FrontSignInForm
              onForgotPassword={(typedEmail) => {
                setErrorMessage(null);
                setInfoMessage(null);
                setForgotInitialEmail(typedEmail);
                setMode("forgot");
              }}
              onSuccess={async () => {
                setErrorMessage(null);
                setInfoMessage(null);
                await onAuthenticated();
                onClose();
              }}
              onError={(msg, unverifiedEmail) => {
                setErrorMessage(msg);
                setInfoMessage(null);
                if (unverifiedEmail) {
                  setVerificationEmailTarget(unverifiedEmail);
                }
              }}
            />
          ) : registrationCompletedEmail ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900">
                <p className="font-semibold">
                  Account created. Please check your email and verify your address before signing in.
                </p>
              </div>

              <button
                type="button"
                disabled={resending}
                onClick={() => void handleResendVerification()}
                className="w-full rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {resending ? "Sending..." : "Resend verification email"}
              </button>

              <button
                type="button"
                onClick={() => switchMode("signin")}
                className="w-full rounded-lg bg-[#028187] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#02696e]"
              >
                Back to Email Sign In
              </button>
            </div>
          ) : (
            <FrontSignUpForm
              onSuccess={async (createdEmail) => {
                setErrorMessage(null);
                setInfoMessage(null);
                setRegistrationCompletedEmail(createdEmail);
                setVerificationEmailTarget(createdEmail);
              }}
              onError={(msg) => {
                setInfoMessage(null);
                setErrorMessage(msg);
              }}
            />
          )}
        </div>

        {showSocialButtons ? (
          <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-4">
            <p className="text-center text-[11px] font-medium text-slate-400">
              or continue with
            </p>
            <button
              type="button"
              disabled={socialBusy !== null}
              onClick={() => void handleSocialAuth("facebook")}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1877F2] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#166FE5] disabled:opacity-50"
            >
              <FacebookIcon />
              <span>
                {socialBusy === "facebook"
                  ? "Connecting to Facebook..."
                  : mode === "signup"
                    ? "Sign up with Facebook"
                    : "Continue with Facebook"}
              </span>
            </button>

            {socialProviders.googleEnabled ? (
              <button
                type="button"
                disabled={socialBusy !== null}
                onClick={() => void handleSocialAuth("google")}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                <span>
                  {socialBusy === "google"
                    ? "Connecting to Google..."
                    : mode === "signup"
                      ? "Sign up with Google"
                      : "Continue with Google"}
                </span>
              </button>
            ) : null}
          </div>
        ) : null}

        {infoMessage ? (
          <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
            {infoMessage}
          </p>
        ) : null}

        {errorMessage ? (
          <p className="mt-4 rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
            {errorMessage}
          </p>
        ) : null}

        {verificationEmailTarget && !registrationCompletedEmail ? (
          <button
            type="button"
            disabled={resending}
            onClick={() => void handleResendVerification()}
            className="mt-3 w-full rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {resending ? "Sending..." : "Resend verification email"}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function FrontSignInForm({
  onForgotPassword,
  onSuccess,
  onError,
}: {
  onForgotPassword: (email: string) => void;
  onSuccess: () => Promise<void>;
  onError: (message: string, unverifiedEmail?: string) => void;
}) {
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
      try {
        const parsed = signInFormSchema.parse(value);
        const state = await getLoginCaptchaStateFn({
          data: { email: parsed.email },
        });
        const needsCaptcha = captchaRequired || state.required;
        if (state.required && !captchaRequired) {
          setCaptchaRequired(true);
          onError(
            "CAPTCHA verification is required after 3 failed sign-in attempts.",
          );
          return;
        }

        const headers = needsCaptcha
          ? buildCaptchaRequestHeaders(captchaValue)
          : {};
        if (needsCaptcha && Object.keys(headers).length === 0) {
          onError("Please complete the CAPTCHA verification.");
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
            onError(
              "Please verify your email address before signing in.",
              parsed.email,
            );
          } else {
            onError(res.error.message ?? "Sign-in failed.");
          }
          return;
        }

        await onSuccess();
      } catch (err) {
        onError(
          err instanceof Error ? err.message : "Authentication request failed.",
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
                htmlFor="front-signin-email"
                className="block text-xs font-semibold text-slate-700"
              >
                Email
              </label>
              <input
                id="front-signin-email"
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
                id="front-signin-password"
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
                  onClick={() => onForgotPassword(form.getFieldValue("email"))}
                  className="text-xs font-medium text-[#028187] hover:underline"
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

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-[#028187] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#02696e] disabled:opacity-50"
          >
            {isSubmitting ? "Signing in..." : "Sign in"}
          </button>
        )}
      </form.Subscribe>
    </form>
  );
}

function FrontSignUpForm({
  onSuccess,
  onError,
}: {
  onSuccess: (email: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const [captchaValue, setCaptchaValue] = useState<CaptchaSubmissionValue | null>(
    null,
  );
  const [captchaRefreshSignal, setCaptchaRefreshSignal] = useState(0);

  const form = useForm({
    defaultValues: {
      name: "",
      email: "",
      password: "",
    },
    validators: {
      onSubmit: signUpFormSchema,
    },
    onSubmit: async ({ value }) => {
      try {
        const parsed = signUpFormSchema.parse(value);
        const headers = buildCaptchaRequestHeaders(captchaValue);
        if (Object.keys(headers).length === 0) {
          onError("Please complete the CAPTCHA verification.");
          return;
        }

        const res = await authClient.signUp.email(
          {
            name: parsed.name,
            email: parsed.email,
            password: parsed.password,
          },
          { headers },
        );
        if (res.error) {
          setCaptchaRefreshSignal((n) => n + 1);
          onError(res.error.message ?? "Sign-up failed.");
          return;
        }
        await onSuccess(parsed.email);
      } catch (err) {
        setCaptchaRefreshSignal((n) => n + 1);
        onError(err instanceof Error ? err.message : "Sign-up request failed.");
      }
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    void form.handleSubmit();
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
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
                htmlFor="front-signup-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Full name
              </label>
              <input
                id="front-signup-name"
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
                    : "border-slate-300 focus:border-[#028187]"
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
                htmlFor="front-signup-email"
                className="block text-xs font-semibold text-slate-700"
              >
                Email
              </label>
              <input
                id="front-signup-email"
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
                id="front-signup-password"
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

      <CaptchaField
        refreshSignal={captchaRefreshSignal}
        onChange={setCaptchaValue}
      />

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-[#028187] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#02696e] disabled:opacity-50"
          >
            {isSubmitting ? "Creating account..." : "Create account"}
          </button>
        )}
      </form.Subscribe>
    </form>
  );
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4">
      <path d="M22 12.07C22 6.48 17.52 2 12 2S2 6.48 2 12.07c0 4.99 3.66 9.13 8.44 9.88v-6.99H7.9v-2.89h2.54V9.85c0-2.51 1.49-3.9 3.78-3.9 1.09 0 2.23.2 2.23.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.44 2.89h-2.34v6.99C18.34 21.2 22 17.06 22 12.07z" />
    </svg>
  );
}
