import { createFileRoute, redirect } from "@tanstack/react-router";
import { ProfileSettings } from "@/components/profile/profile-settings";
import { getMyProfileFn } from "@/server/functions/profile";

export const Route = createFileRoute("/profile")({
  beforeLoad: async () => {
    const profile = await getMyProfileFn();
    if (!profile) {
      throw redirect({ to: "/" });
    }
    return { profile };
  },
  loader: ({ context }) => ({ profile: context.profile }),
  component: CustomerProfilePage,
});

function CustomerProfilePage() {
  const { profile } = Route.useLoaderData();
  return (
    <div className="mx-auto max-w-3xl">
      <ProfileSettings profile={profile} />
    </div>
  );
}
