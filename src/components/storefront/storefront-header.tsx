import { Link, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { FrontAuthModal } from "@/components/auth/front-auth-modal";
import { authClient, clearClientSession } from "@/lib/auth-client";
import { getMyCartFn } from "@/server/functions/cart";

interface StorefrontHeaderProps {
  branding: {
    siteName: string;
    logoUrl: string;
  };
  socialProviders: {
    facebookEnabled: boolean;
    googleEnabled: boolean;
  };
}

function getInitial(name?: string | null, email?: string | null): string {
  const source = name?.trim() || email?.trim() || "U";
  return source.charAt(0).toUpperCase();
}

export function StorefrontHeader({
  branding,
  socialProviders,
}: StorefrontHeaderProps) {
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
  const [cartCount, setCartCount] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);

  const user = session?.user;
  const previousUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (isPending) {
      return;
    }
    const currentId = user?.id ?? null;
    if (
      previousUserIdRef.current !== undefined &&
      previousUserIdRef.current !== currentId
    ) {
      void router.invalidate().catch((err) => {
        console.error("Failed to refresh routes after session change:", err);
      });
    }
    previousUserIdRef.current = currentId;
  }, [isPending, router, user?.id]);

  const refreshCartCount = useCallback(async () => {
    if (!user) {
      setCartCount(0);
      return;
    }
    try {
      const summary = await getMyCartFn();
      setCartCount(summary.itemCount);
    } catch (err) {
      console.error("Failed to load cart count:", err);
      setCartCount(0);
    }
  }, [user]);

  useEffect(() => {
    void refreshCartCount();
  }, [refreshCartCount]);

  useEffect(() => {
    function handleOpenAuth() {
      setAuthModalOpen(true);
    }
    function handleCartUpdated() {
      void refreshCartCount();
    }
    window.addEventListener("enjap:open-auth", handleOpenAuth);
    window.addEventListener("enjap:cart-updated", handleCartUpdated);
    return () => {
      window.removeEventListener("enjap:open-auth", handleOpenAuth);
      window.removeEventListener("enjap:cart-updated", handleCartUpdated);
    };
  }, [refreshCartCount]);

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
      setCartCount(0);
      clearClientSession();
      await Promise.all([
        refetch({ query: { disableCookieCache: true } }),
        router.invalidate(),
      ]);
      if (pathname === "/profile" || pathname === "/cart") {
        await navigate({ to: "/" });
      }
    } catch (err) {
      setSignOutError(err instanceof Error ? err.message : "Sign-out failed.");
    } finally {
      setSigningOut(false);
    }
  }

  const isStaff = Boolean(user && user.role && user.role !== "customer");

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src={branding.logoUrl}
              alt={branding.siteName}
              className="h-9 w-auto max-w-[180px] object-contain"
            />
          </Link>

          <nav className="flex items-center gap-2.5 text-sm font-medium">
            <Link
              to="/cart"
              aria-label="Shopping cart"
              className="relative inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
              >
                <circle cx="8" cy="21" r="1" />
                <circle cx="19" cy="21" r="1" />
                <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
              </svg>
              <span>Cart</span>
              {cartCount > 0 ? (
                <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#028187] px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {cartCount}
                </span>
              ) : null}
            </Link>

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
                        {user.phoneNumber ?? user.email}
                      </p>
                    </div>

                    <Link
                      to="/profile"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-[40px] items-center px-4 py-2 text-xs text-slate-700 hover:bg-slate-50"
                    >
                      Profile
                    </Link>

                    <Link
                      to="/cart"
                      onClick={() => setMenuOpen(false)}
                      className="flex min-h-[40px] items-center px-4 py-2 text-xs text-slate-700 hover:bg-slate-50"
                    >
                      My Cart ({cartCount})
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
        socialProviders={socialProviders}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={async () => {
          await Promise.all([refetch(), refreshCartCount(), router.invalidate()]);
        }}
      />
    </>
  );
}
