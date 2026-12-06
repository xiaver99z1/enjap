import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import appCss from "@/styles/app.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      {
        title: "Enjap — Regulated Multi-Vertical E-Commerce",
      },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  component: RootComponent,
});

function RootComponent() {
  return (
    <RootDocument>
      <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
            <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-sm font-bold text-white">
                E
              </span>
              <span className="text-lg text-slate-900">Enjap</span>
              <span className="hidden rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 sm:inline-block">
                Medicine · Office · Food
              </span>
            </Link>

            <nav className="flex items-center gap-4 text-sm font-medium">
              <Link
                to="/"
                className="text-slate-600 transition-colors hover:text-slate-900 [&.active]:text-emerald-700"
              >
                Catalog
              </Link>
              <Link
                to="/auth"
                className="rounded-lg bg-slate-900 px-3.5 py-2 text-white transition-colors hover:bg-slate-800"
              >
                Account &amp; Auth
              </Link>
            </nav>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
          <Outlet />
        </main>

        <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
          <span>
            Enjap Platform · TanStack Start · Neon Postgres · Better Auth + ABAC ·{" "}
          </span>
          <Link to="/admin/login" className="font-medium text-slate-600 hover:underline">
            Admin Portal
          </Link>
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
