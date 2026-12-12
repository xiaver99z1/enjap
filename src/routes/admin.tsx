import {
  Outlet,
  createFileRoute,
  redirect,
  useLoaderData,
  useRouterState,
} from "@tanstack/react-router";
import { AdminShell } from "@/components/admin/admin-shell";
import { getAdminSessionFn } from "@/server/functions/session";

function normalizePathname(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;
}

const STANDALONE_ADMIN_PATHS = new Set(["/admin/login", "/admin/setup"]);

export const Route = createFileRoute("/admin")({
  beforeLoad: async ({ location }) => {
    if (STANDALONE_ADMIN_PATHS.has(normalizePathname(location.pathname))) {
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
  shouldReload: true,
  component: AdminLayoutComponent,
});

function AdminLayoutComponent() {
  const { isStandaloneAuth, subject, profile } = Route.useRouteContext();
  const { branding } = useLoaderData({ from: "__root__" });
  const resolvedPathname = useRouterState({
    select: (state) =>
      normalizePathname((state.resolvedLocation ?? state.location).pathname),
  });

  if (
    STANDALONE_ADMIN_PATHS.has(resolvedPathname) ||
    isStandaloneAuth ||
    !subject ||
    !profile
  ) {
    return <Outlet />;
  }

  return (
    <AdminShell subject={subject} profile={profile} branding={branding}>
      <Outlet />
    </AdminShell>
  );
}
