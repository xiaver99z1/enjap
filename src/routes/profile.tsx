import { createFileRoute, redirect } from "@tanstack/react-router";
import { ProfileSettings } from "@/components/profile/profile-settings";
import { listMyOrdersFn, type OrderHistoryEntry } from "@/server/functions/orders";
import { getMyProfileFn } from "@/server/functions/profile";

export const Route = createFileRoute("/profile")({
  beforeLoad: async () => {
    const profile = await getMyProfileFn();
    if (!profile) {
      throw redirect({ to: "/" });
    }
    return { profile };
  },
  loader: async ({ context }) => {
    let orders: OrderHistoryEntry[] = [];
    let ordersError: string | null = null;
    try {
      orders = await listMyOrdersFn();
    } catch (err) {
      console.error("Failed to load order history:", err);
      ordersError =
        err instanceof Error ? err.message : "Unable to load transaction history.";
    }
    return { profile: context.profile, orders, ordersError };
  },
  component: CustomerProfilePage,
});

function CustomerProfilePage() {
  const { profile, orders, ordersError } = Route.useLoaderData();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <ProfileSettings profile={profile} orders={orders} />
      {ordersError ? (
        <p className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
          {ordersError}
        </p>
      ) : null}
    </div>
  );
}
