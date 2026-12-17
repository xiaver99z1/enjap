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
import { getSocialAuthProvidersFn } from "@/server/functions/session";
import appCss from "@/styles/app.css?url";

function normalizePathname(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/")
    ? pathname.slice(0, -1)
    : pathname;
}

export const Route = createRootRoute({
  loader: async () => {
    try {
      const [branding, socialProviders] = await Promise.all([
        getSiteSettingsFn(),
        getSocialAuthProvidersFn(),
      ]);
      return { branding, socialProviders };
    } catch (err) {
      console.error("Failed to load site settings:", err);
      return {
        branding: { ...DEFAULT_SITE_BRANDING },
        socialProviders: { facebookEnabled: false, googleEnabled: false },
      };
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
  const { branding, socialProviders } = Route.useLoaderData();
  const pathname = useRouterState({
    select: (state) => normalizePathname(state.location.pathname),
  });

  const isFullScreenRoute =
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/reset-password";

  if (isFullScreenRoute) {
    return (
      <RootDocument>
        <Outlet />
      </RootDocument>
    );
  }

  return (
    <RootDocument>
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <StorefrontHeader branding={branding} socialProviders={socialProviders} />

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
