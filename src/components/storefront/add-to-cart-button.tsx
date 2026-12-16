import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { addToCartFn } from "@/server/functions/cart";

export function AddToCartButton({
  productId,
  disabled = false,
  className = "",
}: {
  productId: string;
  disabled?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const { data: session } = authClient.useSession();
  const [adding, setAdding] = useState(false);
  const [justAdded, setJustAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAdd() {
    setError(null);
    if (!session?.user) {
      window.dispatchEvent(new Event("enjap:open-auth"));
      return;
    }

    setAdding(true);
    try {
      await addToCartFn({ data: { productId, quantity: 1 } });
      setJustAdded(true);
      window.dispatchEvent(new Event("enjap:cart-updated"));
      await router.invalidate();
      window.setTimeout(() => setJustAdded(false), 1400);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add to cart.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={disabled || adding}
        onClick={() => void handleAdd()}
        className={`inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          justAdded
            ? "bg-emerald-600 text-white"
            : "bg-[#028187] text-white hover:bg-[#02696e]"
        } ${className}`}
      >
        {adding ? "Adding..." : justAdded ? "Added ✓" : "+ Add to Cart"}
      </button>
      {error ? <p className="text-[11px] text-rose-600">{error}</p> : null}
    </div>
  );
}
