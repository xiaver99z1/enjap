import { useForm } from "@tanstack/react-form";
import { useRouter } from "@tanstack/react-router";
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordRequirements } from "@/components/ui/password-requirements";
import { authClient } from "@/lib/auth-client";
import { processAvatarFile } from "@/lib/image/avatar";
import {
  extractFieldError,
  fullNameLiveSchema,
  fullNameSchema,
  passwordMaxSchema,
  passwordSchema,
  signInPasswordSchema,
} from "@/lib/validation/auth";
import { profileDraftSchema, profileUpdateSchema } from "@/lib/validation/profile";
import { type UserProfileRecord, updateMyProfileFn } from "@/server/functions/profile";

function formatKilobytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function getInitial(name: string, email: string): string {
  const source = name.trim() || email.trim() || "U";
  return source.charAt(0).toUpperCase();
}

export function ProfileSettings({ profile }: { profile: UserProfileRecord }) {
  const router = useRouter();
  const { refetch } = authClient.useSession();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [savedBaseline, setSavedBaseline] = useState({
    name: profile.name,
    image: profile.image,
  });

  useEffect(() => {
    setSavedBaseline({ name: profile.name, image: profile.image });
  }, [profile.name, profile.image]);

  const [avatarMeta, setAvatarMeta] = useState<{
    width: number;
    height: number;
    approxBytes: number;
  } | null>(null);
  const [processingImage, setProcessingImage] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);

  const form = useForm({
    defaultValues: {
      name: profile.name,
      image: profile.image as string | null,
      newPassword: "",
      confirmNewPassword: "",
    },
    validators: {
      onSubmit: profileDraftSchema,
    },
    onSubmit: async ({ value }) => {
      setFormError(null);
      setSuccessMessage(null);

      const parsed = profileDraftSchema.parse(value);
      const nameChanged = parsed.name !== savedBaseline.name;
      const imageChanged = parsed.image !== savedBaseline.image;
      const passwordChanged = parsed.newPassword.length > 0;

      if (!nameChanged && !imageChanged && !passwordChanged) {
        setFormError("No changes detected yet.");
        return;
      }

      setConfirmModalOpen(true);
    },
  });

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    void form.handleSubmit();
  }

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }

    setAvatarError(null);
    setFormError(null);
    setSuccessMessage(null);
    setProcessingImage(true);

    try {
      const processed = await processAvatarFile(file);
      form.setFieldValue("image", processed.dataUrl);
      setAvatarMeta({
        width: processed.width,
        height: processed.height,
        approxBytes: processed.approxBytes,
      });
    } catch (err) {
      setAvatarError(
        err instanceof Error ? err.message : "Failed to process selected image.",
      );
    } finally {
      setProcessingImage(false);
    }
  }

  function handleRemoveAvatar() {
    setAvatarError(null);
    setSuccessMessage(null);
    setAvatarMeta(null);
    form.setFieldValue("image", null);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Profile</h1>
        <p className="mt-1 text-sm text-slate-600">
          Update your profile photo, full name, or password.
        </p>
      </div>

      <form
        onSubmit={handleFormSubmit}
        noValidate
        className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
      >
        <form.Subscribe
          selector={(state) => ({
            name: state.values.name,
            image: state.values.image,
            newPassword: state.values.newPassword,
          })}
        >
          {({ name, image }) => {
            const initial = getInitial(name, profile.email);
            return (
              <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-4">
                  {image ? (
                    <img
                      src={image}
                      alt={name || profile.email}
                      className="h-20 w-20 shrink-0 rounded-full object-cover ring-2 ring-slate-200"
                    />
                  ) : (
                    <span className="inline-flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-[#028187] text-2xl font-bold text-white">
                      {initial}
                    </span>
                  )}

                  <div className="min-w-0">
                    <p className="truncate text-base font-semibold text-slate-900">
                      {name.trim() || profile.name}
                    </p>
                    <p className="truncate text-xs text-slate-500">{profile.email}</p>
                    {avatarMeta ? (
                      <p className="mt-1 text-xs font-medium text-emerald-700">
                        Cropped & optimized ({avatarMeta.width}×{avatarMeta.height},{" "}
                        {formatKilobytes(avatarMeta.approxBytes)})
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={(e) => void handleAvatarChange(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={processingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
                  >
                    {processingImage ? "Processing image..." : "Change photo"}
                  </button>
                  {image ? (
                    <button
                      type="button"
                      disabled={processingImage}
                      onClick={handleRemoveAvatar}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
              </div>
            );
          }}
        </form.Subscribe>

        {avatarError ? (
          <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{avatarError}</p>
        ) : null}

        <div className="grid gap-5 md:grid-cols-2">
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
                    htmlFor="profile-full-name"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Full name
                  </label>
                  <input
                    id="profile-full-name"
                    name={field.name}
                    type="text"
                    required
                    autoComplete="name"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                    aria-invalid={Boolean(fieldError)}
                    placeholder="Enter your full name"
                    className={`mt-1 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                      fieldError
                        ? "border-rose-400 focus:border-rose-600"
                        : "border-slate-300 focus:border-[#028187]"
                    }`}
                  />
                  {fieldError ? (
                    <p className="mt-1 text-xs text-rose-600">{fieldError}</p>
                  ) : null}
                </div>
              );
            }}
          </form.Field>

          <div>
            <label
              htmlFor="profile-email"
              className="block text-xs font-semibold text-slate-700"
            >
              Email address
            </label>
            <input
              id="profile-email"
              type="email"
              value={profile.email}
              disabled
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
            />
          </div>
        </div>

        <div className="space-y-4 border-t border-slate-200 pt-5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Change password</h2>
            <p className="text-xs text-slate-500">
              Leave blank if you only want to update your name or photo.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <form.Field
              name="newPassword"
              validators={{
                onChange: passwordMaxSchema,
                onBlur: ({ value }) => {
                  if (!value) {
                    return undefined;
                  }
                  const parsed = passwordSchema.safeParse(value);
                  return parsed.success
                    ? undefined
                    : parsed.error.issues[0]?.message;
                },
              }}
            >
              {(field) => {
                const fieldError = extractFieldError(field.state.meta.errors);
                return (
                  <div>
                    <PasswordInput
                      id="profile-new-password"
                      name={field.name}
                      label="New password"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={field.handleChange}
                      autoComplete="new-password"
                      placeholder="Enter new password"
                      error={fieldError}
                    />
                    {field.state.value.length > 0 ? (
                      <PasswordRequirements password={field.state.value} />
                    ) : null}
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
                  if (!value && !pw) {
                    return undefined;
                  }
                  if (pw && value !== pw) {
                    return "New passwords do not match.";
                  }
                  if (!pw && value) {
                    return "Enter a new password first.";
                  }
                  return undefined;
                },
              }}
            >
              {(field) => {
                const fieldError = extractFieldError(field.state.meta.errors);
                return (
                  <PasswordInput
                    id="profile-confirm-new-password"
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
          </div>
        </div>

        {formError ? (
          <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{formError}</p>
        ) : null}

        {successMessage ? (
          <p className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
            {successMessage}
          </p>
        ) : null}

        <form.Subscribe
          selector={(state) => ({
            values: state.values,
            isSubmitting: state.isSubmitting,
          })}
        >
          {({ values, isSubmitting }) => {
            const hasChanges =
              values.name.trim() !== savedBaseline.name ||
              values.image !== savedBaseline.image ||
              values.newPassword.length > 0 ||
              values.confirmNewPassword.length > 0;

            return (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!hasChanges || processingImage || isSubmitting}
                  className="rounded-lg bg-[#028187] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#02696e] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Save changes
                </button>
              </div>
            );
          }}
        </form.Subscribe>
      </form>

      {confirmModalOpen ? (
        <ConfirmPasswordModal
          pendingChanges={[
            ...(form.getFieldValue("name").trim() !== savedBaseline.name
              ? ["Full name"]
              : []),
            ...(form.getFieldValue("image") !== savedBaseline.image
              ? ["Profile photo"]
              : []),
            ...(form.getFieldValue("newPassword").length > 0 ? ["Password"] : []),
          ]}
          onClose={() => setConfirmModalOpen(false)}
          onConfirm={async (currentPassword) => {
            const draft = profileDraftSchema.parse(form.state.values);
            const payload = profileUpdateSchema.parse({
              ...draft,
              currentPassword,
            });
            const updated = await updateMyProfileFn({ data: payload });
            setSavedBaseline({
              name: updated.name,
              image: updated.image,
            });
            form.setFieldValue("name", updated.name);
            form.setFieldValue("image", updated.image);
            form.setFieldValue("newPassword", "");
            form.setFieldValue("confirmNewPassword", "");
            setAvatarMeta(null);
            setConfirmModalOpen(false);
            setSuccessMessage("Profile updated successfully.");
            await Promise.all([refetch(), router.invalidate()]);
          }}
        />
      ) : null}
    </div>
  );
}

function ConfirmPasswordModal({
  pendingChanges,
  onClose,
  onConfirm,
}: {
  pendingChanges: string[];
  onClose: () => void;
  onConfirm: (currentPassword: string) => Promise<void>;
}) {
  const [modalError, setModalError] = useState<string | null>(null);

  const confirmForm = useForm({
    defaultValues: {
      currentPassword: "",
    },
    onSubmit: async ({ value }) => {
      setModalError(null);
      const parsed = signInPasswordSchema.safeParse(value.currentPassword);
      if (!parsed.success) {
        setModalError(
          parsed.error.issues[0]?.message ?? "Current password is required.",
        );
        return;
      }

      try {
        await onConfirm(parsed.data);
      } catch (err) {
        setModalError(
          err instanceof Error ? err.message : "Failed to confirm password.",
        );
      }
    },
  });

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !confirmForm.state.isSubmitting) {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    const timer = window.setTimeout(() => {
      document.getElementById("confirm-current-password")?.focus();
    }, 0);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      window.clearTimeout(timer);
    };
  }, [confirmForm.state.isSubmitting, onClose]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    void confirmForm.handleSubmit();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !confirmForm.state.isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-password-title"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="confirm-password-title"
              className="text-lg font-bold text-slate-900"
            >
              Confirm your password
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Enter your current password to save these profile changes.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close confirmation modal"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ✕
          </button>
        </div>

        {pendingChanges.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {pendingChanges.map((label) => (
              <span
                key={label}
                className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#028187]"
              >
                {label}
              </span>
            ))}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-4">
          <confirmForm.Field
            name="currentPassword"
            validators={{
              onChange: passwordMaxSchema,
            }}
          >
            {(field) => {
              const fieldError = extractFieldError(field.state.meta.errors);
              return (
                <PasswordInput
                  id="confirm-current-password"
                  name={field.name}
                  label="Current password"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={field.handleChange}
                  autoComplete="current-password"
                  placeholder="Enter current password"
                  error={fieldError}
                />
              );
            }}
          </confirmForm.Field>

          {modalError ? (
            <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
              {modalError}
            </p>
          ) : null}

          <confirmForm.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={onClose}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-lg bg-[#028187] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#02696e] disabled:opacity-50"
                >
                  {isSubmitting ? "Saving..." : "Confirm & Save"}
                </button>
              </div>
            )}
          </confirmForm.Subscribe>
        </form>
      </div>
    </div>
  );
}
