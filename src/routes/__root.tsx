import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
  useRouterState,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { StorefrontHeader } from "@/components/storefront/storefront-header";
import { DEFAULT_SITE_BRANDING } from "@/lib/validation/branding";
import { getSiteSettingsFn } from "@/server/functions/branding";
import appCss from "@/styles/app.css?url";

const STANDALONE_CENTERED_PATHS = new Set([
  "/admin/login",
  "/admin/setup",
  "/reset-password",
]);

export const Route = createRootRoute({
  loader: async () => {
    try {
      const branding = await getSiteSettingsFn();
      return { branding };
    } catch (err) {
      console.error("Failed to load site branding settings:", err);
      return { branding: { ...DEFAULT_SITE_BRANDING } };
    }
  },
  head: ({ loaderData }) => {
    const branding = loaderData?.branding ?? DEFAULT_SITE_BRANDING;
    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        {
          title: branding.siteName,
        },
      ],
      links: [
        { rel: "stylesheet", href: appCss },
        { rel: "icon", href: branding.faviconUrl },
      ],
    };
  },
  component: RootComponent,
});

function RootComponent() {
  const { branding } = Route.useLoaderData();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });

  const isCenteredStandalone = STANDALONE_CENTERED_PATHS.has(pathname);
  const isAdminSection =
    pathname === "/admin" || pathname.startsWith("/admin/");

  if (isCenteredStandalone) {
    return (
      <RootDocument>
        <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4 py-10 text-slate-900">
          <Outlet />
        </div>
      </RootDocument>
    );
  }

  if (isAdminSection) {
    return (
      <RootDocument>
        <Outlet />
      </RootDocument>
    );
  }

  return (
    <RootDocument>
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <StorefrontHeader branding={branding} />

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
          <Outlet />
        </main>

        <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
          © {new Date().getFullYear()} {branding.siteName}
        </footer>
      </div>
    </RootDocument>
  );
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
