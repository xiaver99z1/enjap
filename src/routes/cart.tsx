import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import {
  type CartSummary,
  getMyCartFn,
  removeCartItemFn,
  updateCartItemFn,
} from "@/server/functions/cart";
import { checkoutCartFn } from "@/server/functions/orders";
import {
  getMyProfileFn,
  type UserProfileRecord,
} from "@/server/functions/profile";

export const Route = createFileRoute("/cart")({
  loader: async () => {
    const cart = await getMyCartFn();
    const profile = cart.signedIn ? await getMyProfileFn() : null;
    return { cart, profile };
  },
  component: CartCheckoutRoute,
});

function formatPesos(cents: number): string {
  return `₱${(cents / 100).toFixed(2)}`;
}

function formatReadableError(err: unknown, fallback: string): string {
  if (!(err instanceof Error) || !err.message) {
    return fallback;
  }
  const msg = err.message.trim();
  if (msg.startsWith("[")) {
    try {
      const parsed = JSON.parse(msg) as Array<{ message?: string }>;
      if (Array.isArray(parsed) && typeof parsed[0]?.message === "string") {
        return parsed[0].message;
      }
    } catch {
      return msg;
    }
  }
  return msg;
}

function CartCheckoutRoute() {
  const { cart, profile } = Route.useLoaderData();
  const activeUserId = cart.userId ?? profile?.id ?? "anon";
  return (
    <CartCheckoutPage
      key={activeUserId}
      cart={cart}
      profile={profile}
    />
  );
}

function CartCheckoutPage({
  cart,
  profile,
}: {
  cart: CartSummary;
  profile: UserProfileRecord | null;
}) {
  const router = useRouter();

  const deliveryAddress = (profile?.deliveryAddress ?? "").trim();
  const contactPhone = (profile?.phoneNumber ?? "").trim();
  const notes = (profile?.deliveryNotes ?? "").trim();
  const hasDeliverySetup =
    deliveryAddress.length >= 5 && contactPhone.length > 0;
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completedOrderId, setCompletedOrderId] = useState<string | null>(null);

  const cartSignature = useMemo(
    () =>
      JSON.stringify({
        userId: cart.userId,
        items: cart.items.map((item) => [
          item.productId,
          item.quantity,
          item.priceCents,
          item.isAvailable,
        ]),
        subtotalCents: cart.subtotalCents,
        systemFeeCents: cart.systemFeeCents,
        totalCents: cart.totalCents,
      }),
    [cart],
  );

  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    crypto.randomUUID(),
  );

  useEffect(() => {
    setIdempotencyKey(crypto.randomUUID());
  }, [cartSignature]);

  if (!cart.signedIn || !cart.userId) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Your Shopping Cart</h1>
        <p className="text-xs text-slate-600">
          Sign in to add items and place an order.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("enjap:open-auth"))}
            className="rounded-lg bg-[#028187] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#02696e]"
          >
            Sign in to Continue
          </button>
          <Link
            to="/"
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Browse Stores
          </Link>
        </div>
      </div>
    );
  }

  const currentUserId = cart.userId;

  if (completedOrderId) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-sm space-y-4">
        <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          Order Placed
        </span>
        <h1 className="text-2xl font-bold text-slate-900">
          Thank you for your order!
        </h1>
        <p className="text-xs text-slate-600">
          Order reference:{" "}
          <strong className="text-slate-900">
            {completedOrderId.slice(0, 8).toUpperCase()}
          </strong>
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            to="/orders/$orderId"
            params={{ orderId: completedOrderId }}
            className="rounded-lg bg-[#028187] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#02696e]"
          >
            Track Order Status
          </Link>
          <Link
            to="/profile"
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            View Transaction History
          </Link>
          <Link
            to="/"
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Continue Shopping
          </Link>
        </div>
      </div>
    );
  }

  const belowMinimum =
    cart.subtotalCents > 0 && cart.subtotalCents < cart.minTransactionCents;
  const shortfallCents = Math.max(
    0,
    cart.minTransactionCents - cart.subtotalCents,
  );
  const blockedByUnavailable = cart.hasUnavailableItems;

  async function handleQuantityChange(cartItemId: string, nextQty: number) {
    setErrorMessage(null);
    setUpdatingId(cartItemId);
    try {
      await updateCartItemFn({ data: { cartItemId, quantity: nextQty } });
      window.dispatchEvent(new Event("enjap:cart-updated"));
      await router.invalidate();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to update quantity.",
      );
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleRemove(cartItemId: string) {
    setErrorMessage(null);
    setUpdatingId(cartItemId);
    try {
      await removeCartItemFn({ data: { cartItemId } });
      window.dispatchEvent(new Event("enjap:cart-updated"));
      await router.invalidate();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to remove item.",
      );
    } finally {
      setUpdatingId(null);
    }
  }

  async function handleCheckout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    if (blockedByUnavailable) {
      setErrorMessage("Remove unavailable items before checking out.");
      return;
    }

    if (belowMinimum) {
      setErrorMessage(
        `Minimum order subtotal is ${formatPesos(cart.minTransactionCents)} before the ${formatPesos(cart.systemFeeCents)} system fee.`,
      );
      return;
    }

    if (!hasDeliverySetup) {
      setErrorMessage(
        "Please set up your delivery address and mobile number in Profile before checking out.",
      );
      return;
    }

    setCheckingOut(true);
    try {
      const order = await checkoutCartFn({
        data: {
          expectedUserId: currentUserId,
          idempotencyKey,
          expectedItems: cart.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            unitPriceCents: item.priceCents,
          })),
          expectedSubtotalCents: cart.subtotalCents,
          expectedSystemFeeCents: cart.systemFeeCents,
          expectedTotalCents: cart.totalCents,
          deliveryAddress,
          contactPhone,
          notes,
          shippingCountry: "PH",
        },
      });
      setCompletedOrderId(order.id);
      window.dispatchEvent(new Event("enjap:cart-updated"));
      try {
        await router.invalidate();
      } catch (refreshErr) {
        console.error("Cart refresh after order commit failed:", refreshErr);
      }
    } catch (err) {
      setErrorMessage(formatReadableError(err, "Checkout failed."));
      try {
        await router.invalidate();
      } catch (refreshErr) {
        console.error("Cart refresh after checkout error failed:", refreshErr);
      }
    } finally {
      setCheckingOut(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Your Cart</h1>
          <p className="text-xs text-slate-600">
            Review items and confirm your delivery details before checkout.
          </p>
        </div>
        <Link
          to="/"
          className="text-xs font-semibold text-[#028187] hover:underline"
        >
          ← Browse more items
        </Link>
      </div>

      {errorMessage ? (
        <p className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
          {errorMessage}
        </p>
      ) : null}

      {cart.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-700">Your cart is empty.</p>
          <Link
            to="/"
            className="inline-flex rounded-lg bg-[#028187] px-4 py-2 text-xs font-semibold text-white hover:bg-[#02696e]"
          >
            Explore Stores &amp; Menu
          </Link>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            {cart.items.map((item) => (
              <div
                key={item.cartItemId}
                className={`flex items-start justify-between gap-3 rounded-2xl border p-4 shadow-xs ${
                  item.isAvailable
                    ? "border-slate-200 bg-white"
                    : "border-rose-200 bg-rose-50/50"
                }`}
              >
                <div className="flex min-w-0 items-start gap-3">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="h-16 w-16 shrink-0 rounded-xl object-cover ring-1 ring-slate-200"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[10px] font-semibold text-slate-400">
                      Item
                    </div>
                  )}

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="truncate text-sm font-bold text-slate-900">
                        {item.name}
                      </h2>
                      {!item.isAvailable ? (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                          Unavailable
                        </span>
                      ) : null}
                    </div>
                    {item.storeName && item.storeSlug ? (
                      <Link
                        to="/stores/$slug"
                        params={{ slug: item.storeSlug }}
                        className="text-[11px] font-semibold text-[#028187] hover:underline"
                      >
                        {item.storeName}
                      </Link>
                    ) : null}
                    <p className="mt-1 text-xs font-semibold text-slate-700">
                      {formatPesos(item.priceCents)} each
                    </p>
                    {!item.isAvailable && item.unavailableReason ? (
                      <p className="mt-1 text-[11px] text-rose-700">
                        {item.unavailableReason}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-2">
                  <p className="text-sm font-bold text-slate-900">
                    {formatPesos(item.lineTotalCents)}
                  </p>
                  <div className="flex items-center gap-1.5">
                    {item.isAvailable ? (
                      <>
                        <button
                          type="button"
                          disabled={updatingId === item.cartItemId}
                          onClick={() =>
                            void handleQuantityChange(
                              item.cartItemId,
                              item.quantity - 1,
                            )
                          }
                          aria-label={`Decrease quantity for ${item.name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          −
                        </button>
                        <span className="min-w-[20px] text-center text-xs font-semibold text-slate-900">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={updatingId === item.cartItemId}
                          onClick={() =>
                            void handleQuantityChange(
                              item.cartItemId,
                              item.quantity + 1,
                            )
                          }
                          aria-label={`Increase quantity for ${item.name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          +
                        </button>
                      </>
                    ) : null}
                    <button
                      type="button"
                      disabled={updatingId === item.cartItemId}
                      onClick={() => void handleRemove(item.cartItemId)}
                      className="ml-1 text-[11px] font-semibold text-rose-600 hover:underline disabled:opacity-50"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => void handleCheckout(e)}
            className="h-fit space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="text-base font-bold text-slate-900">
              Checkout Summary
            </h2>

            <div className="space-y-3 border-b border-slate-100 pb-4 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800">
                  Delivery Address &amp; Mobile
                </span>
                <Link
                  to="/profile"
                  search={{ section: "address", returnTo: "/cart" }}
                  className="font-semibold text-[#028187] hover:underline"
                >
                  {hasDeliverySetup ? "Change →" : "Set up →"}
                </Link>
              </div>

              <div className="rounded-xl bg-slate-50 p-3.5 space-y-2">
                <div>
                  <p className="text-[11px] font-medium text-slate-500">
                    Delivery Address
                  </p>
                  <p
                    className={`mt-0.5 font-semibold ${
                      deliveryAddress.length >= 5
                        ? "text-slate-900"
                        : "text-amber-700"
                    }`}
                  >
                    {deliveryAddress || "Not set yet"}
                  </p>
                </div>

                <div>
                  <p className="text-[11px] font-medium text-slate-500">
                    Contact Mobile Number
                  </p>
                  <p
                    className={`mt-0.5 font-semibold ${
                      contactPhone ? "text-slate-900" : "text-amber-700"
                    }`}
                  >
                    {contactPhone || "Not set yet"}
                  </p>
                </div>

                {notes ? (
                  <div>
                    <p className="text-[11px] font-medium text-slate-500">
                      Delivery Notes
                    </p>
                    <p className="mt-0.5 text-slate-700">{notes}</p>
                  </div>
                ) : null}
              </div>

              {!hasDeliverySetup ? (
                <Link
                  to="/profile"
                  search={{ section: "address", returnTo: "/cart" }}
                  className="block w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-center text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  Set up Delivery Address &amp; Mobile in Profile →
                </Link>
              ) : null}
            </div>

            <dl className="space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <dt>Subtotal</dt>
                <dd className="font-semibold text-slate-900">
                  {formatPesos(cart.subtotalCents)}
                </dd>
              </div>
              <div className="flex justify-between text-slate-600">
                <dt>System Fee</dt>
                <dd className="font-semibold text-slate-900">
                  {formatPesos(cart.systemFeeCents)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-bold text-slate-900">
                <dt>Total</dt>
                <dd>{formatPesos(cart.totalCents)}</dd>
              </div>
            </dl>

            {blockedByUnavailable ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                Remove unavailable items from your cart before checking out.
              </div>
            ) : null}

            {belowMinimum ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                Minimum order is{" "}
                <strong>{formatPesos(cart.minTransactionCents)}</strong> (before{" "}
                {formatPesos(cart.systemFeeCents)} system fee). Add{" "}
                <strong>{formatPesos(shortfallCents)}</strong> more to checkout.
              </div>
            ) : null}

            <button
              type="submit"
              disabled={
                checkingOut ||
                belowMinimum ||
                blockedByUnavailable ||
                !hasDeliverySetup
              }
              className="min-h-[42px] w-full rounded-lg bg-[#028187] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#02696e] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {checkingOut
                ? "Placing Order..."
                : `Checkout · ${formatPesos(cart.totalCents)}`}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
