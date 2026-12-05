import { useForm } from "@tanstack/react-form";
import { createFileRoute } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordRequirements } from "@/components/ui/password-requirements";
import { authClient } from "@/lib/auth-client";
import {
  FIELD_LIMITS,
  extractFieldError,
  signInFormSchema,
  signUpFormSchema,
} from "@/lib/validation/auth";

export const Route = createFileRoute("/auth")({
  component: AuthPage,
});

function AuthPage() {
  const { data: session, isPending, refetch } = authClient.useSession();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [verificationEmailTarget, setVerificationEmailTarget] = useState<string | null>(
    null,
  );
  const [resending, setResending] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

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
      setResending(false);
    }
  }

  async function handleSignOut() {
    setErrorMessage(null);
    setInfoMessage(null);
    setSigningOut(true);
    try {
      await authClient.signOut();
      await refetch();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Sign-out failed.");
    } finally {
      setSigningOut(false);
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
          disabled={signingOut}
          onClick={handleSignOut}
          className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
        >
          {signingOut ? "Signing out..." : "Sign out"}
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

      {mode === "signin" ? (
        <SignInForm
          onSuccess={async () => {
            await refetch();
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
        <SignUpForm
          onSuccess={async (createdEmail) => {
            setErrorMessage(null);
            setInfoMessage(
              "Account created. Check your email (or dev console) to verify your address before signing in.",
            );
            setVerificationEmailTarget(createdEmail);
            await refetch();
          }}
          onError={(msg) => {
            setInfoMessage(null);
            setErrorMessage(msg);
          }}
        />
      )}

      {infoMessage ? (
        <p className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">{infoMessage}</p>
      ) : null}

      {errorMessage ? (
        <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{errorMessage}</p>
      ) : null}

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

      <p className="text-xs text-slate-500">
        New accounts default to <code className="font-mono">role: &quot;customer&quot;</code>{" "}
        server-side (<code className="font-mono">input: false</code> in Better Auth) and
        require email verification.
      </p>
    </div>
  );
}

function SignInForm({
  onSuccess,
  onError,
}: {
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
        onError(err instanceof Error ? err.message : "Authentication request failed.");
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
      <form.Field name="email">
        {(field) => {
          const fieldError = extractFieldError(field.state.meta.errors);
          return (
            <div>
              <label htmlFor="signin-email" className="block text-xs font-semibold text-slate-700">
                Email
              </label>
              <input
                id="signin-email"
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
                placeholder="you@example.com"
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
              id="signin-password"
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

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
          >
            {isSubmitting ? "Please wait..." : "Sign in"}
          </button>
        )}
      </form.Subscribe>
    </form>
  );
}

function SignUpForm({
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
      <form.Field name="name">
        {(field) => {
          const fieldError = extractFieldError(field.state.meta.errors);
          return (
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="signup-name" className="block text-xs font-semibold text-slate-700">
                  Full name
                </label>
                <span className="text-[11px] text-slate-400">
                  {field.state.value.length}/{FIELD_LIMITS.NAME_MAX}
                </span>
              </div>
              <input
                id="signup-name"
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
                placeholder="Alex Santos"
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
                <label htmlFor="signup-email" className="block text-xs font-semibold text-slate-700">
                  Email
                </label>
                <span className="text-[11px] text-slate-400">
                  {field.state.value.length}/{FIELD_LIMITS.EMAIL_MAX}
                </span>
              </div>
              <input
                id="signup-email"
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
                placeholder="you@example.com"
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
                id="signup-password"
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

      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
          >
            {isSubmitting ? "Creating account..." : "Create customer account"}
          </button>
        )}
      </form.Subscribe>
    </form>
  );
}
