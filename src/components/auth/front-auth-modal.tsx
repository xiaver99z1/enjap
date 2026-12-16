import { useForm } from "@tanstack/react-form";
import { type FormEvent, useEffect, useState } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordRequirements } from "@/components/ui/password-requirements";
import { authClient } from "@/lib/auth-client";
import {
  emailMaxSchema,
  emailSchema,
  extractFieldError,
  fullNameLiveSchema,
  fullNameSchema,
  otpCodeSchema,
  passwordMaxSchema,
  passwordSchema,
  phoneNumberSchema,
  signInFormSchema,
  signUpFormSchema,
} from "@/lib/validation/auth";
import { ForgotPasswordForm } from "./forgot-password-form";

type AuthModalMode = "signin" | "signup" | "mobile" | "forgot";

export function FrontAuthModal({
  open,
  logoUrl,
  siteName,
  onClose,
  onAuthenticated,
}: {
  open: boolean;
  logoUrl: string;
  siteName: string;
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
  const [resending, setResending] = useState(false);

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
    if (!verificationEmailTarget) {
      setErrorMessage("Enter your email address first to resend verification.");
      return;
    }
    setErrorMessage(null);
    setInfoMessage(null);
    setResending(true);
    try {
      const res = await authClient.sendVerificationEmail({
        email: verificationEmailTarget,
        callbackURL: "/",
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

  function switchMode(next: AuthModalMode) {
    setMode(next);
    setErrorMessage(null);
    setInfoMessage(null);
    setVerificationEmailTarget(null);
  }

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
            onClick={() => switchMode("mobile")}
            className={`flex-1 rounded-md py-2 transition-colors ${
              mode === "mobile"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600"
            }`}
          >
            Mobile OTP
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
          ) : mode === "mobile" ? (
            <MobileOtpForm
              onOtpSent={(normalizedPhone) => {
                setErrorMessage(null);
                setInfoMessage(
                  `Verification code sent to ${normalizedPhone}. Enter the 6-digit OTP below.`,
                );
              }}
              onSuccess={async () => {
                setErrorMessage(null);
                setInfoMessage(null);
                await onAuthenticated();
                onClose();
              }}
              onError={(msg) => {
                setInfoMessage(null);
                setErrorMessage(msg);
              }}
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
          ) : (
            <FrontSignUpForm
              onSuccess={async (createdEmail) => {
                setErrorMessage(null);
                setInfoMessage(
                  "Account created. Please check your email and verify your address before signing in.",
                );
                setVerificationEmailTarget(createdEmail);
              }}
              onError={(msg) => {
                setInfoMessage(null);
                setErrorMessage(msg);
              }}
            />
          )}
        </div>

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

        {verificationEmailTarget ? (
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

function MobileOtpForm({
  onOtpSent,
  onSuccess,
  onError,
}: {
  onOtpSent: (normalizedPhone: string) => void;
  onSuccess: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [phoneInput, setPhoneInput] = useState("");
  const [fullNameInput, setFullNameInput] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);

  async function handleSendOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedPhone = phoneNumberSchema.safeParse(phoneInput);
    if (!parsedPhone.success) {
      onError(
        parsedPhone.error.issues[0]?.message ?? "Enter a valid mobile number.",
      );
      return;
    }

    if (fullNameInput.trim().length > 0) {
      const parsedName = fullNameSchema.safeParse(fullNameInput);
      if (!parsedName.success) {
        onError(
          parsedName.error.issues[0]?.message ?? "Enter a valid full name.",
        );
        return;
      }
    }

    setSendingOtp(true);
    try {
      const res = await authClient.phoneNumber.sendOtp({
        phoneNumber: parsedPhone.data,
      });
      if (res.error) {
        onError(res.error.message ?? "Failed to send SMS OTP.");
        return;
      }
      setOtpSentTo(parsedPhone.data);
      onOtpSent(parsedPhone.data);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to send SMS OTP.");
    } finally {
      setSendingOtp(false);
    }
  }

  async function handleVerifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!otpSentTo) {
      onError("Send an OTP code first.");
      return;
    }

    const parsedOtp = otpCodeSchema.safeParse(otpInput);
    if (!parsedOtp.success) {
      onError(parsedOtp.error.issues[0]?.message ?? "Enter the 6-digit OTP code.");
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await authClient.phoneNumber.verify({
        phoneNumber: otpSentTo,
        code: parsedOtp.data,
      });
      if (res.error) {
        onError(res.error.message ?? "Invalid or expired OTP code.");
        return;
      }

      const trimmedName = fullNameInput.trim();
      if (trimmedName.length >= 2) {
        const currentUserName = res.data?.user?.name ?? "";
        if (
          !currentUserName ||
          currentUserName === "Enjap Customer" ||
          currentUserName.startsWith("Customer ")
        ) {
          const nameRes = await authClient.updateUser({ name: trimmedName });
          if (nameRes?.error) {
            onError(
              nameRes.error.message ??
                "Signed in, but could not update your display name.",
            );
            return;
          }
        }
      }

      await onSuccess();
    } catch (err) {
      onError(err instanceof Error ? err.message : "OTP verification failed.");
    } finally {
      setVerifyingOtp(false);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={(e) => void handleSendOtp(e)} noValidate className="space-y-3">
        <div>
          <label
            htmlFor="mobile-otp-phone"
            className="block text-xs font-semibold text-slate-700"
          >
            Mobile Number
          </label>
          <input
            id="mobile-otp-phone"
            type="tel"
            required
            autoComplete="tel"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            placeholder="09171234567 or +639171234567"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="mobile-otp-name"
            className="block text-xs font-semibold text-slate-700"
          >
            Full Name (optional for new mobile registration)
          </label>
          <input
            id="mobile-otp-name"
            type="text"
            autoComplete="name"
            value={fullNameInput}
            onChange={(e) => setFullNameInput(e.target.value)}
            placeholder="Juan Dela Cruz"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={sendingOtp}
          className="w-full rounded-lg border border-[#028187] bg-teal-50 px-4 py-2 text-xs font-semibold text-[#028187] transition-colors hover:bg-teal-100 disabled:opacity-50"
        >
          {sendingOtp
            ? "Sending OTP..."
            : otpSentTo
              ? "Resend OTP Code"
              : "Send OTP Code"}
        </button>
      </form>

      {otpSentTo ? (
        <form
          onSubmit={(e) => void handleVerifyOtp(e)}
          noValidate
          className="space-y-3 border-t border-slate-200 pt-4"
        >
          <div>
            <label
              htmlFor="mobile-otp-code"
              className="block text-xs font-semibold text-slate-700"
            >
              6-Digit OTP Code
            </label>
            <input
              id="mobile-otp-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value)}
              placeholder="123456"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-center text-base font-semibold tracking-widest focus:border-[#028187] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={verifyingOtp}
            className="w-full rounded-lg bg-[#028187] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#02696e] disabled:opacity-50"
          >
            {verifyingOtp ? "Verifying..." : "Verify OTP & Sign In"}
          </button>
        </form>
      ) : null}
    </div>
  );
}

function FrontSignInForm({
  onForgotPassword,
  onSuccess,
  onError,
}: {
  onForgotPassword: (typedEmail: string) => void;
  onSuccess: () => Promise<void>;
  onError: (message: string, unverifiedEmail?: string) => void;
}) {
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
        const res = await authClient.signIn.email({
          email: parsed.email,
          password: parsed.password,
        });
        if (res.error) {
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
        const res = await authClient.signUp.email({
          name: parsed.name,
          email: parsed.email,
          password: parsed.password,
        });
        if (res.error) {
          onError(res.error.message ?? "Sign-up failed.");
          return;
        }
        await onSuccess(parsed.email);
      } catch (err) {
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
