import { useForm } from "@tanstack/react-form";
import { Link, useRouter } from "@tanstack/react-router";
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";
import {
  OrderTrackingStepper,
  getOrderStatusMeta,
} from "@/components/orders/order-tracking-stepper";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordRequirements } from "@/components/ui/password-requirements";
import { authClient } from "@/lib/auth-client";
import { processAvatarFile } from "@/lib/image/avatar";
import {
  extractFieldError,
  fullNameLiveSchema,
  fullNameSchema,
  otpCodeSchema,
  passwordMaxSchema,
  passwordSchema,
  phoneNumberSchema,
  signInPasswordSchema,
} from "@/lib/validation/auth";
import { profileDraftSchema, profileUpdateSchema } from "@/lib/validation/profile";
import type { OrderHistoryEntry } from "@/server/functions/orders";
import {
  type UserProfileRecord,
  updateDeliveryInfoFn,
  updateMyProfileFn,
} from "@/server/functions/profile";

function formatKilobytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function getInitial(name: string, email: string): string {
  const source = name.trim() || email.trim() || "U";
  return source.charAt(0).toUpperCase();
}

export function ProfileSettings({
  profile,
  orders,
}: {
  profile: UserProfileRecord;
  orders?: OrderHistoryEntry[];
}) {
  const router = useRouter();
  const { refetch } = authClient.useSession();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [savedBaseline, setSavedBaseline] = useState({
    name: profile.name,
    image: profile.image,
    hasPassword: profile.hasPassword,
  });

  useEffect(() => {
    setSavedBaseline({
      name: profile.name,
      image: profile.image,
      hasPassword: profile.hasPassword,
    });
  }, [profile.name, profile.image, profile.hasPassword]);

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

      if (savedBaseline.hasPassword) {
        setConfirmModalOpen(true);
        return;
      }

      try {
        const updated = await updateMyProfileFn({
          data: profileUpdateSchema.parse(parsed),
        });
        setSavedBaseline({
          name: updated.name,
          image: updated.image,
          hasPassword: updated.hasPassword,
        });
        form.setFieldValue("name", updated.name);
        form.setFieldValue("image", updated.image);
        form.setFieldValue("newPassword", "");
        form.setFieldValue("confirmNewPassword", "");
        setAvatarMeta(null);
        setSuccessMessage("Profile updated successfully.");
        await Promise.all([refetch(), router.invalidate()]);
      } catch (err) {
        setFormError(
          err instanceof Error ? err.message : "Failed to update profile.",
        );
      }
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
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Profile &amp; Account
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your photo, full name, password, mobile number, and delivery address.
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
                    <p className="truncate text-xs text-slate-500">
                      {profile.phoneNumber ?? profile.email}
                    </p>
                    {avatarMeta ? (
                      <p className="mt-1 text-xs font-medium text-emerald-700">
                        Cropped &amp; optimized ({avatarMeta.width}×{avatarMeta.height},{" "}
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
            <h2 className="text-sm font-semibold text-slate-900">
              {savedBaseline.hasPassword ? "Change password" : "Set account password"}
            </h2>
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

      <MobileAndAddressSection
        profile={profile}
        onUpdated={async () => {
          await Promise.all([refetch(), router.invalidate()]);
        }}
      />

      {orders ? <TransactionHistorySection orders={orders} /> : null}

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
              hasPassword: updated.hasPassword,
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

function MobileAndAddressSection({
  profile,
  onUpdated,
}: {
  profile: UserProfileRecord;
  onUpdated: () => Promise<void>;
}) {
  const [phoneInput, setPhoneInput] = useState(profile.phoneNumber ?? "");
  const [otpInput, setOtpInput] = useState("");
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [phoneMsg, setPhoneMsg] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);

  const [deliveryAddress, setDeliveryAddress] = useState(
    profile.deliveryAddress ?? "",
  );
  const [deliveryNotes, setDeliveryNotes] = useState(
    profile.deliveryNotes ?? "",
  );
  const [latText, setLatText] = useState(
    profile.latitude !== null ? String(profile.latitude) : "",
  );
  const [lngText, setLngText] = useState(
    profile.longitude !== null ? String(profile.longitude) : "",
  );
  const [locating, setLocating] = useState(false);
  const [savingDelivery, setSavingDelivery] = useState(false);
  const [deliveryMsg, setDeliveryMsg] = useState<string | null>(null);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);

  async function handleSendOtp() {
    setPhoneError(null);
    setPhoneMsg(null);
    const parsed = phoneNumberSchema.safeParse(phoneInput);
    if (!parsed.success) {
      setPhoneError(parsed.error.issues[0]?.message ?? "Enter a valid mobile number.");
      return;
    }

    if (
      profile.phoneNumberVerified &&
      profile.phoneNumber === parsed.data
    ) {
      setPhoneMsg("This mobile number is already verified on your account.");
      return;
    }

    setSendingOtp(true);
    try {
      const res = await authClient.phoneNumber.sendOtp({
        phoneNumber: parsed.data,
      });
      if (res.error) {
        setPhoneError(res.error.message ?? "Failed to send OTP.");
        return;
      }
      setOtpSentTo(parsed.data);
      setPhoneMsg(`OTP sent to ${parsed.data}. Enter the 6-digit code to verify.`);
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : "Failed to send OTP.");
    } finally {
      setSendingOtp(false);
    }
  }

  async function handleVerifyPhoneOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPhoneError(null);
    setPhoneMsg(null);
    if (!otpSentTo) {
      setPhoneError("Send an OTP code first.");
      return;
    }
    const parsedOtp = otpCodeSchema.safeParse(otpInput);
    if (!parsedOtp.success) {
      setPhoneError(parsedOtp.error.issues[0]?.message ?? "Enter the 6-digit OTP.");
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await authClient.phoneNumber.verify({
        phoneNumber: otpSentTo,
        code: parsedOtp.data,
        updatePhoneNumber: true,
        disableSession: true,
      });
      if (res.error) {
        const rawMsg = res.error.message ?? "Invalid OTP code.";
        if (
          rawMsg.toLowerCase().includes("already") ||
          rawMsg.toLowerCase().includes("unique") ||
          rawMsg.toLowerCase().includes("duplicate")
        ) {
          setPhoneError("That mobile number is already registered to another account.");
        } else {
          setPhoneError(rawMsg);
        }
        return;
      }
      setOtpSentTo(null);
      setOtpInput("");
      setPhoneInput(otpSentTo);
      setPhoneMsg("Mobile number registered and verified.");
      await onUpdated();
    } catch (err) {
      const rawMsg =
        err instanceof Error ? err.message : "Failed to verify mobile OTP.";
      setPhoneError(
        rawMsg.toLowerCase().includes("unique") ||
          rawMsg.toLowerCase().includes("duplicate")
          ? "That mobile number is already registered to another account."
          : rawMsg,
      );
    } finally {
      setVerifyingOtp(false);
    }
  }

  function handlePinLocation() {
    setDeliveryError(null);
    if (!navigator.geolocation) {
      setDeliveryError("Geolocation is not supported in this browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setLatText(String(lat));
        setLngText(String(lng));
        if (!deliveryAddress.trim()) {
          setDeliveryAddress(`Pinned delivery location (${lat}, ${lng})`);
        }
        setLocating(false);
      },
      (err) => {
        setDeliveryError(err.message || "Unable to fetch location.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  async function handleSaveDelivery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeliveryError(null);
    setDeliveryMsg(null);
    setSavingDelivery(true);

    try {
      const lat = latText.trim().length > 0 ? Number(latText) : null;
      const lng = lngText.trim().length > 0 ? Number(lngText) : null;
      if (lat !== null && (!Number.isFinite(lat) || lat < -90 || lat > 90)) {
        throw new Error("Latitude must be between -90 and 90.");
      }
      if (lng !== null && (!Number.isFinite(lng) || lng < -180 || lng > 180)) {
        throw new Error("Longitude must be between -180 and 180.");
      }
      if ((lat === null) !== (lng === null)) {
        throw new Error("Enter both latitude and longitude, or leave both blank.");
      }

      await updateDeliveryInfoFn({
        data: {
          deliveryAddress: deliveryAddress.trim() || null,
          deliveryNotes: deliveryNotes.trim() || null,
          latitude: lat,
          longitude: lng,
        },
      });
      setDeliveryMsg("Delivery address and location saved.");
      await onUpdated();
    } catch (err) {
      setDeliveryError(
        err instanceof Error ? err.message : "Failed to save delivery info.",
      );
    } finally {
      setSavingDelivery(false);
    }
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Mobile Number</h2>
            <p className="text-xs text-slate-500">
              Used for SMS OTP login and rider contact.
            </p>
          </div>
          {profile.phoneNumberVerified ? (
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              Verified
            </span>
          ) : null}
        </div>

        <div className="space-y-3">
          <input
            type="tel"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            placeholder="09171234567 or +639171234567"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
          />
          <button
            type="button"
            disabled={sendingOtp}
            onClick={() => void handleSendOtp()}
            className="rounded-lg border border-[#028187] bg-teal-50 px-3.5 py-2 text-xs font-semibold text-[#028187] hover:bg-teal-100 disabled:opacity-50"
          >
            {sendingOtp ? "Sending OTP..." : otpSentTo ? "Resend OTP" : "Send Verification OTP"}
          </button>
        </div>

        {otpSentTo ? (
          <form onSubmit={(e) => void handleVerifyPhoneOtp(e)} className="flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value)}
              placeholder="6-digit OTP"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold tracking-widest focus:border-[#028187] focus:outline-none"
            />
            <button
              type="submit"
              disabled={verifyingOtp}
              className="rounded-lg bg-[#028187] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#02696e] disabled:opacity-50"
            >
              {verifyingOtp ? "Verifying..." : "Verify"}
            </button>
          </form>
        ) : null}

        {phoneMsg ? (
          <p className="rounded-lg bg-emerald-50 p-2.5 text-xs text-emerald-800">{phoneMsg}</p>
        ) : null}
        {phoneError ? (
          <p className="rounded-lg bg-rose-50 p-2.5 text-xs text-rose-700">{phoneError}</p>
        ) : null}
      </div>

      <form
        onSubmit={(e) => void handleSaveDelivery(e)}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Delivery Address &amp; Info
            </h2>
            <p className="text-xs text-slate-500">
              Saved for faster checkout and sorting nearby stores.
            </p>
          </div>
          <button
            type="button"
            disabled={locating}
            onClick={handlePinLocation}
            className="text-[11px] font-semibold text-[#028187] hover:underline disabled:opacity-50"
          >
            {locating ? "Pinning..." : "Use My Location"}
          </button>
        </div>

        <div>
          <label
            htmlFor="delivery-address-input"
            className="block text-xs font-semibold text-slate-700"
          >
            Street Address
          </label>
          <textarea
            id="delivery-address-input"
            rows={2}
            value={deliveryAddress}
            onChange={(e) => setDeliveryAddress(e.target.value)}
            placeholder="House #, Street, Barangay, City"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-[#028187] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="delivery-notes-input"
            className="block text-xs font-semibold text-slate-700"
          >
            Additional Delivery Info (optional)
          </label>
          <input
            id="delivery-notes-input"
            type="text"
            value={deliveryNotes}
            onChange={(e) => setDeliveryNotes(e.target.value)}
            placeholder="Near landmark, gate code, call upon arrival"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-[#028187] focus:outline-none"
          />
        </div>

        {deliveryMsg ? (
          <p className="rounded-lg bg-emerald-50 p-2.5 text-xs text-emerald-800">{deliveryMsg}</p>
        ) : null}
        {deliveryError ? (
          <p className="rounded-lg bg-rose-50 p-2.5 text-xs text-rose-700">{deliveryError}</p>
        ) : null}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingDelivery}
            className="rounded-lg bg-[#028187] px-4 py-2 text-xs font-semibold text-white hover:bg-[#02696e] disabled:opacity-50"
          >
            {savingDelivery ? "Saving..." : "Save Address"}
          </button>
        </div>
      </form>
    </div>
  );
}

function TransactionHistorySection({ orders }: { orders: OrderHistoryEntry[] }) {
  const router = useRouter();
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const selectedOrder =
    orders.find((o) => o.id === selectedOrderId) ?? null;

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">
          Transaction History ({orders.length})
        </h2>
        <p className="text-xs text-slate-500">
          Track live delivery progress and review order receipts.
        </p>
      </div>

      {orders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
          You have not placed any orders yet.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Rider</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {orders.map((order) => {
                  const statusMeta = getOrderStatusMeta(order.status);
                  const totalQty = order.items.reduce(
                    (sum, i) => sum + i.quantity,
                    0,
                  );

                  return (
                    <tr key={order.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 font-bold text-slate-900">
                        #{order.id.slice(0, 8).toUpperCase()}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {new Date(order.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {totalQty} {totalQty === 1 ? "item" : "items"}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {order.riderName ?? "—"}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        ₱{(order.totalCents / 100).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedOrderId(order.id)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-[#028187] hover:bg-teal-50"
                        >
                          Track / Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selectedOrder ? (
        <CustomerOrderModal
          order={selectedOrder}
          onRefresh={() => void router.invalidate()}
          onClose={() => setSelectedOrderId(null)}
        />
      ) : null}
    </section>
  );
}

function CustomerOrderModal({
  order,
  onRefresh,
  onClose,
}: {
  order: OrderHistoryEntry;
  onRefresh: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const statusMeta = getOrderStatusMeta(order.status);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-order-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3
                id="customer-order-modal-title"
                className="text-lg font-bold text-slate-900"
              >
                Order #{order.id.slice(0, 8).toUpperCase()}
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
              >
                {statusMeta.label}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {new Date(order.createdAt).toLocaleString()}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              ✕
            </button>
          </div>
        </div>

        <OrderTrackingStepper
          status={order.status}
          riderName={order.riderName}
          riderPhone={order.riderPhone}
        />

        <div className="space-y-2 border-t border-slate-100 pt-4">
          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Items
          </h4>
          <ul className="divide-y divide-slate-100 text-xs">
            {order.items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 py-2"
              >
                <div className="flex items-center gap-3">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.productName}
                      className="h-10 w-10 rounded-lg object-cover ring-1 ring-slate-200"
                    />
                  ) : null}
                  <div>
                    <p className="font-semibold text-slate-900">
                      {item.productName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Qty {item.quantity} × ₱
                      {(item.unitPriceCents / 100).toFixed(2)}
                      {item.storeName ? ` · ${item.storeName}` : ""}
                    </p>
                  </div>
                </div>
                <span className="font-semibold text-slate-900">
                  ₱{((item.unitPriceCents * item.quantity) / 100).toFixed(2)}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col justify-between gap-2 border-t border-slate-100 pt-3 text-xs sm:flex-row sm:items-end">
          <div className="text-slate-500">
            {order.deliveryAddress ? (
              <p>Delivered to: {order.deliveryAddress}</p>
            ) : null}
            {order.contactPhone ? <p>Phone: {order.contactPhone}</p> : null}
          </div>
          <div className="space-y-0.5 text-right">
            <p className="text-slate-500">
              Subtotal: ₱{(order.subtotalCents / 100).toFixed(2)} · System Fee: ₱
              {(order.systemFeeCents / 100).toFixed(2)}
            </p>
            <p className="text-sm font-bold text-slate-900">
              Total: ₱{(order.totalCents / 100).toFixed(2)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-3">
          <Link
            to="/orders/$orderId"
            params={{ orderId: order.id }}
            className="rounded-lg bg-[#028187] px-4 py-2 text-xs font-semibold text-white hover:bg-[#02696e]"
          >
            Open Live Tracking Page →
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
        </div>
      </div>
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
