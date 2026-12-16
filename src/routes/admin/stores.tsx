import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";
import type { StoreRecord } from "@/db/schema";
import {
  buildGoogleMapsEmbedUrl,
  buildGoogleMapsSearchUrl,
  storeCreateSchema,
  storeUpdateSchema,
  toSlug,
} from "@/lib/validation/stores";
import { getCurrentSubjectFn } from "@/server/functions/session";
import {
  createStoreFn,
  listStoresFn,
  updateStoreFn,
} from "@/server/functions/stores";

export const Route = createFileRoute("/admin/stores")({
  beforeLoad: async () => {
    const subject = await getCurrentSubjectFn();
    if (!subject) {
      throw redirect({ to: "/admin/login" });
    }
    if (
      subject.role !== "superadmin" &&
      subject.role !== "admin" &&
      subject.role !== "inventory_manager"
    ) {
      throw redirect({ to: "/admin" });
    }
    return { subject };
  },
  loader: async () => {
    const storeList = await listStoresFn({ data: { includeInactive: true } });
    return { stores: storeList };
  },
  component: AdminStoresPage,
});

function AdminStoresPage() {
  const { stores } = Route.useLoaderData();
  const router = useRouter();
  const [modalMode, setModalMode] = useState<
    { type: "closed" } | { type: "create" } | { type: "edit"; store: StoreRecord }
  >({ type: "closed" });
  const [mapPreviewStore, setMapPreviewStore] = useState<StoreRecord | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleToggleActive(store: StoreRecord) {
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      await updateStoreFn({
        data: {
          storeId: store.id,
          isActive: !store.isActive,
        },
      });
      await router.invalidate();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to update store.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Stores</h1>
          <p className="text-xs text-slate-600">
            Manage carenderia / food partner stores and their Google Maps locations.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMessage(null);
            setSuccessMessage(null);
            setModalMode({ type: "create" });
          }}
          className="inline-flex min-h-[40px] items-center rounded-lg bg-[#028187] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#02696e]"
        >
          + Add Store
        </button>
      </div>

      {successMessage ? (
        <p className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">
          {successMessage}
        </p>
      ) : null}

      {errorMessage ? (
        <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
          {errorMessage}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 sm:px-6">
          <h2 className="text-sm font-semibold text-slate-900">
            All Stores ({stores.length})
          </h2>
        </div>

        {stores.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No stores added yet. Click <strong>+ Add Store</strong> to create one.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 sm:px-6">Store</th>
                  <th className="px-4 py-3">Location / Address</th>
                  <th className="px-4 py-3">Google Map</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right sm:px-6">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {stores.map((store) => {
                  const externalMapsUrl =
                    store.googleMapsUrl ??
                    buildGoogleMapsSearchUrl(
                      store.address,
                      store.latitude,
                      store.longitude,
                    );
                  return (
                    <tr key={store.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5 sm:px-6">
                        <p className="font-semibold text-slate-900">{store.name}</p>
                        {store.description ? (
                          <p className="mt-0.5 line-clamp-1 max-w-xs text-[11px] text-slate-500">
                            {store.description}
                          </p>
                        ) : null}
                        {store.phone ? (
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {store.phone}
                          </p>
                        ) : null}
                      </td>
                      <td className="max-w-xs px-4 py-3.5 text-slate-700">
                        <p className="line-clamp-2">{store.address}</p>
                        {store.latitude !== null && store.longitude !== null ? (
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            {store.latitude.toFixed(5)}, {store.longitude.toFixed(5)}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setMapPreviewStore(store)}
                            className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            Preview Map
                          </button>
                          <a
                            href={externalMapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-semibold text-[#028187] hover:underline"
                          >
                            Google Maps ↗
                          </a>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(store)}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            store.isActive
                              ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {store.isActive ? "Active" : "Hidden"}
                        </button>
                      </td>
                      <td className="px-4 py-3.5 text-right sm:px-6">
                        <button
                          type="button"
                          onClick={() => {
                            setErrorMessage(null);
                            setSuccessMessage(null);
                            setModalMode({ type: "edit", store });
                          }}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalMode.type !== "closed" ? (
        <StoreFormModal
          initialStore={modalMode.type === "edit" ? modalMode.store : null}
          onClose={() => setModalMode({ type: "closed" })}
          onSaved={async (msg) => {
            setModalMode({ type: "closed" });
            setSuccessMessage(msg);
            await router.invalidate();
          }}
        />
      ) : null}

      {mapPreviewStore ? (
        <StoreMapModal
          store={mapPreviewStore}
          onClose={() => setMapPreviewStore(null)}
        />
      ) : null}
    </div>
  );
}

function StoreFormModal({
  initialStore,
  onClose,
  onSaved,
}: {
  initialStore: StoreRecord | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const isEditing = initialStore !== null;
  const [name, setName] = useState(initialStore?.name ?? "");
  const [slug, setSlug] = useState(initialStore?.slug ?? "");
  const [description, setDescription] = useState(
    initialStore?.description ?? "",
  );
  const [address, setAddress] = useState(initialStore?.address ?? "");
  const [latitudeText, setLatitudeText] = useState(
    initialStore?.latitude != null ? String(initialStore.latitude) : "",
  );
  const [longitudeText, setLongitudeText] = useState(
    initialStore?.longitude != null ? String(initialStore.longitude) : "",
  );
  const [googleMapsUrl, setGoogleMapsUrl] = useState(
    initialStore?.googleMapsUrl ?? "",
  );
  const [phone, setPhone] = useState(initialStore?.phone ?? "");
  const [isActive, setIsActive] = useState(initialStore?.isActive ?? true);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  const parsedLat =
    latitudeText.trim().length > 0 ? Number(latitudeText) : null;
  const parsedLng =
    longitudeText.trim().length > 0 ? Number(longitudeText) : null;
  const hasValidPreviewLocation =
    address.trim().length >= 3 ||
    (parsedLat !== null &&
      Number.isFinite(parsedLat) &&
      parsedLng !== null &&
      Number.isFinite(parsedLng));

  function handleUseMyLocation() {
    setModalError(null);
    if (!navigator.geolocation) {
      setModalError("Geolocation is not supported in this browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        setLatitudeText(String(lat));
        setLongitudeText(String(lng));
        if (!address.trim()) {
          setAddress(`Pinned location (${lat}, ${lng})`);
        }
        setLocating(false);
      },
      (err) => {
        setModalError(err.message || "Unable to fetch current location.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setModalError(null);
    setSubmitting(true);

    try {
      if (
        latitudeText.trim().length > 0 &&
        !Number.isFinite(Number(latitudeText))
      ) {
        throw new Error("Latitude must be a valid number.");
      }
      if (
        longitudeText.trim().length > 0 &&
        !Number.isFinite(Number(longitudeText))
      ) {
        throw new Error("Longitude must be a valid number.");
      }

      const payload = {
        name,
        slug: slug.trim() ? toSlug(slug) : toSlug(name),
        description: description.trim() || null,
        address,
        latitude: parsedLat,
        longitude: parsedLng,
        googleMapsUrl: googleMapsUrl.trim() || null,
        phone: phone.trim() || null,
        isActive,
      };

      if (isEditing && initialStore) {
        const parsed = storeUpdateSchema.parse({
          ...payload,
          storeId: initialStore.id,
        });
        await updateStoreFn({ data: parsed });
        await onSaved("Store updated.");
      } else {
        const parsed = storeCreateSchema.parse(payload);
        await createStoreFn({ data: parsed });
        await onSaved("Store added.");
      }
    } catch (err) {
      setModalError(err instanceof Error ? err.message : "Failed to save store.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="store-modal-title"
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="store-modal-title" className="text-lg font-bold text-slate-900">
              {isEditing ? "Edit Store" : "Add Store"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Add store location details so customers can view it on Google Maps.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            aria-label="Close store dialog"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="store-name"
                className="block text-xs font-semibold text-slate-700"
              >
                Store Name
              </label>
              <input
                id="store-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aling Nena Carenderia"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="store-slug"
                className="block text-xs font-semibold text-slate-700"
              >
                URL Slug (optional)
              </label>
              <input
                id="store-slug"
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="auto-generated-from-name"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="store-description"
              className="block text-xs font-semibold text-slate-700"
            >
              Description (optional)
            </label>
            <textarea
              id="store-description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Home-cooked ulam, lutong-bahay meals, or specialty snacks..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="store-address"
                className="block text-xs font-semibold text-slate-700"
              >
                Location / Address
              </label>
              <button
                type="button"
                disabled={locating}
                onClick={handleUseMyLocation}
                className="text-[11px] font-semibold text-[#028187] hover:underline disabled:opacity-50"
              >
                {locating ? "Locating..." : "Use My Current Location"}
              </button>
            </div>
            <input
              id="store-address"
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="123 Mabini St, Ermita, Manila"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="store-lat"
                className="block text-xs font-semibold text-slate-700"
              >
                Latitude (optional)
              </label>
              <input
                id="store-lat"
                type="number"
                step="any"
                value={latitudeText}
                onChange={(e) => setLatitudeText(e.target.value)}
                placeholder="14.5831"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="store-lng"
                className="block text-xs font-semibold text-slate-700"
              >
                Longitude (optional)
              </label>
              <input
                id="store-lng"
                type="number"
                step="any"
                value={longitudeText}
                onChange={(e) => setLongitudeText(e.target.value)}
                placeholder="120.9794"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="store-phone"
                className="block text-xs font-semibold text-slate-700"
              >
                Phone (optional)
              </label>
              <input
                id="store-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0917-123-4567"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="store-maps-url"
              className="block text-xs font-semibold text-slate-700"
            >
              Google Maps Link (optional — auto-generated from address/coordinates)
            </label>
            <input
              id="store-maps-url"
              type="url"
              value={googleMapsUrl}
              onChange={(e) => setGoogleMapsUrl(e.target.value)}
              placeholder="https://maps.google.com/?q=..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#028187] focus:outline-none"
            />
          </div>

          {hasValidPreviewLocation ? (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">
                  Google Maps Preview
                </span>
                <a
                  href={
                    googleMapsUrl.trim() ||
                    buildGoogleMapsSearchUrl(address, parsedLat, parsedLng)
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#028187] hover:underline"
                >
                  Open in Google Maps ↗
                </a>
              </div>
              <iframe
                title="Store Google Map Preview"
                src={buildGoogleMapsEmbedUrl(address, parsedLat, parsedLng)}
                loading="lazy"
                className="h-44 w-full rounded-lg border border-slate-200 bg-white"
              />
            </div>
          ) : null}

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#028187]"
            />
            <span>Store is active</span>
          </label>

          {modalError ? (
            <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">
              {modalError}
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#028187] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#02696e] disabled:opacity-50"
            >
              {submitting
                ? "Saving..."
                : isEditing
                  ? "Save Store"
                  : "Add Store"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function StoreMapModal({
  store,
  onClose,
}: {
  store: StoreRecord;
  onClose: () => void;
}) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const externalUrl =
    store.googleMapsUrl ??
    buildGoogleMapsSearchUrl(store.address, store.latitude, store.longitude);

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
        aria-labelledby="store-map-title"
        className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="store-map-title" className="text-lg font-bold text-slate-900">
              {store.name}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">{store.address}</p>
          </div>
          <button
            type="button"
            aria-label="Close map preview"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            ✕
          </button>
        </div>

        <iframe
          title={`Map for ${store.name}`}
          src={buildGoogleMapsEmbedUrl(
            store.address,
            store.latitude,
            store.longitude,
          )}
          loading="lazy"
          className="mt-4 h-72 w-full rounded-xl border border-slate-200 bg-slate-50"
        />

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Close
          </button>
          <a
            href={externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg bg-[#028187] px-4 py-2 text-xs font-semibold text-white hover:bg-[#02696e]"
          >
            Open in Google Maps ↗
          </a>
        </div>
      </div>
    </div>
  );
}
