import { Link, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { FrontAuthModal } from "@/components/auth/front-auth-modal";
import { authClient, clearClientSession } from "@/lib/auth-client";

interface StorefrontHeaderProps {
  branding: {
    siteName: string;
    logoUrl: string;
  };
}

function getInitial(name?: string | null, email?: string | null): string {
  const source = name?.trim() || email?.trim() || "U";
  return source.charAt(0).toUpperCase();
}

export function StorefrontHeader({ branding }: StorefrontHeaderProps) {
  const router = useRouter();
  const navigate = useNavigate();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const { data: session, isPending, refetch } = authClient.useSession();

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    }
    function handleMouseDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, []);

  async function handleSignOut() {
    setSignOutError(null);
    setSigningOut(true);
    try {
      const res = await authClient.signOut();
      if (res?.error) {
        setSignOutError(res.error.message ?? "Sign-out failed.");
        return;
      }
      setMenuOpen(false);
      clearClientSession();
      await Promise.all([
        refetch({ query: { disableCookieCache: true } }),
        router.invalidate(),
      ]);
      if (pathname === "/profile") {
        await navigate({ to: "/" });
      }
    } catch (err) {
      setSignOutError(err instanceof Error ? err.message : "Sign-out failed.");
    } finally {
      setSigningOut(false);
    }
  }

  const user = session?.user;
  const isStaff = Boolean(user && user.role && user.role !== "customer");

  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src={branding.logoUrl}
              alt={branding.siteName}
              className="h-9 w-auto max-w-[180px] object-contain"
            />
          </Link>

          <nav className="flex items-center gap-3 text-sm font-medium">
            {isPending ? (
              <span className="h-9 w-16 animate-pulse rounded-lg bg-slate-100" />
            ) : user ? (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  aria-label={`Account menu for ${user.name}`}
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((prev) => !prev)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-slate-100"
                >
                  {user.image ? (
                    <img
                      src={user.image}
                      alt={user.name}
                      className="h-8 w-8 rounded-full object-cover ring-1 ring-slate-200"
                    />
                  ) : (
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#028187] text-xs font-bold text-white">
                      {getInitial(user.name, user.email)}
                    </span>
                  )}
                </button>

                {menuOpen ? (
                  <div className="absolute right-0 z-40 mt-2 w-60 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white py-2 shadow-lg">
                    <div className="border-b border-slate-100 px-4 py-2.5">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {user.name}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {user.email}
                      </p>
                    </div>

                    <Link
                      to="/profile"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-[40px] items-center px-4 py-2 text-xs text-slate-700 hover:bg-slate-50"
                    >
                      Profile
                    </Link>

                    {isStaff ? (
                      <Link
                        to="/admin"
                        onClick={() => setMenuOpen(false)}
                        className="flex min-h-[40px] items-center px-4 py-2 text-xs text-slate-700 hover:bg-slate-50"
                      >
                        Dashboard
                      </Link>
                    ) : null}

                    <button
                      type="button"
                      disabled={signingOut}
                      onClick={() => void handleSignOut()}
                      className="flex min-h-[40px] w-full items-center px-4 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                    >
                      {signingOut ? "Signing out..." : "Sign out"}
                    </button>

                    {signOutError ? (
                      <p className="px-4 py-1 text-[11px] text-rose-600">
                        {signOutError}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="rounded-lg bg-[#028187] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#02696e]"
              >
                Sign in
              </button>
            )}
          </nav>
        </div>
      </header>

      <FrontAuthModal
        open={authModalOpen}
        logoUrl={branding.logoUrl}
        siteName={branding.siteName}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={async () => {
          await Promise.all([refetch(), router.invalidate()]);
        }}
      />
    </>
  );
}
