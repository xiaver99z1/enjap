import { createFileRoute, redirect } from "@tanstack/react-router";
import {
  type ProfileSection,
  ProfileSettings,
} from "@/components/profile/profile-settings";
import {
  listMyOrdersFn,
  type OrderHistoryEntry,
} from "@/server/functions/orders";
import { getMyProfileFn } from "@/server/functions/profile";

export const Route = createFileRoute("/profile")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    section?: ProfileSection;
    returnTo?: "/cart";
  } => ({
    section:
      search.section === "address" ||
      search.section === "orders" ||
      search.section === "profile"
        ? search.section
        : undefined,
    returnTo: search.returnTo === "/cart" ? "/cart" : undefined,
  }),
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
  const { section, returnTo } = Route.useSearch();

  return (
    <div className="space-y-6">
      <ProfileSettings
        profile={profile}
        orders={orders}
        initialSection={section ?? "profile"}
        returnTo={returnTo}
      />
      {ordersError ? (
        <p className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">
          {ordersError}
        </p>
      ) : null}
    </div>
  );
}
