import { createFileRoute, redirect } from "@tanstack/react-router";
import { ProfileSettings } from "@/components/profile/profile-settings";
import { getMyProfileFn } from "@/server/functions/profile";

export const Route = createFileRoute("/admin/profile")({
  beforeLoad: async () => {
    const profile = await getMyProfileFn();
    if (!profile || profile.role === "customer") {
      throw redirect({ to: "/admin/login" });
    }
    return { profile };
  },
  loader: ({ context }) => ({ profile: context.profile }),
  component: AdminProfilePage,
});

function AdminProfilePage() {
  const { profile } = Route.useLoaderData();
  return (
    <div className="mx-auto max-w-3xl">
      <ProfileSettings profile={profile} />
    </div>
  );
}
