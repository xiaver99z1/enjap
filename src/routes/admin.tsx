import {
  Outlet,
  createFileRoute,
  redirect,
  useLoaderData,
} from "@tanstack/react-router";
import { AdminShell } from "@/components/admin/admin-shell";
import { getAdminSessionFn } from "@/server/functions/session";

const STANDALONE_ADMIN_PATHS = new Set(["/admin/login", "/admin/setup"]);

export const Route = createFileRoute("/admin")({
  beforeLoad: async ({ location }) => {
    if (STANDALONE_ADMIN_PATHS.has(location.pathname)) {
      return {
        isStandaloneAuth: true as const,
        subject: null,
        profile: null,
      };
    }

    const adminSession = await getAdminSessionFn();
    if (!adminSession || adminSession.subject.role === "customer") {
      throw redirect({ to: "/admin/login" });
    }

    return {
      isStandaloneAuth: false as const,
      subject: adminSession.subject,
      profile: adminSession.profile,
    };
  },
  loader: ({ context }) => ({
    isStandaloneAuth: context.isStandaloneAuth,
    subject: context.subject,
    profile: context.profile,
  }),
  component: AdminLayoutComponent,
});

function AdminLayoutComponent() {
  const { isStandaloneAuth, subject, profile } = Route.useLoaderData();
  const { branding } = useLoaderData({ from: "__root__" });

  if (isStandaloneAuth || !subject || !profile) {
    return <Outlet />;
  }

  return (
    <AdminShell subject={subject} profile={profile} branding={branding}>
      <Outlet />
    </AdminShell>
  );
}
