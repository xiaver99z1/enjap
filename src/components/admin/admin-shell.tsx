import { Link, useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { authClient, clearClientSession } from "@/lib/auth-client";
import type { Subject } from "@/server/authz/policy";
import type { AdminProfileSummary } from "@/server/functions/session";

interface BrandingSummary {
  siteName: string;
  logoUrl: string;
  faviconUrl: string;
}

interface NavItem {
  to:
    | "/admin"
    | "/admin/users"
    | "/admin/customers"
    | "/admin/deliveries"
    | "/admin/transactions"
    | "/admin/branding"
    | "/admin/stores"
    | "/admin/categories"
    | "/admin/catalog";
  label: string;
  icon: ReactNode;
  visible: boolean;
}

const SAMPLE_NOTIFICATIONS = [
  {
    id: "n-1",
    title: "Carenderia lunch menu ready",
    time: "10m ago",
    unread: true,
  },
  {
    id: "n-2",
    title: "Office supplies stock alert: A4 Bond Paper",
    time: "1h ago",
    unread: true,
  },
  {
    id: "n-3",
    title: "Branding & logo CMS enabled",
    time: "Today",
    unread: false,
  },
] as const;

function getInitials(name: string, email: string): string {
  const source = name.trim() || email.trim() || "A";
  return source.charAt(0).toUpperCase();
}

export function AdminShell({
  subject,
  profile,
  branding,
  children,
}: {
  subject: Subject;
  profile: AdminProfileSummary;
  branding: BrandingSummary;
  children: ReactNode;
}) {
  const router = useRouter();
  const navigate = useNavigate();
  const { refetch } = authClient.useSession();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [usersMenuOpen, setUsersMenuOpen] = useState(() =>
    pathname.startsWith("/admin/users") || pathname.startsWith("/admin/customers"),
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  const notificationsRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setNotificationsOpen(false);
        setAvatarMenuOpen(false);
        setMobileOpen(false);
      }
    }

    function handleMouseDown(event: MouseEvent) {
      const target = event.target as Node;
      if (
        notificationsRef.current &&
        !notificationsRef.current.contains(target)
      ) {
        setNotificationsOpen(false);
      }
      if (avatarRef.current && !avatarRef.current.contains(target)) {
        setAvatarMenuOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, []);

  const isSuperadmin = subject.role === "superadmin";
  const isAdminOrSuper = isSuperadmin || subject.role === "admin";
  const isRider = subject.role === "rider";
  const isCatalogStaff = isAdminOrSuper || subject.role === "inventory_manager";
  const canViewDeliveries = isRider || isAdminOrSuper;

  const userManagementActive =
    pathname.startsWith("/admin/users") || pathname.startsWith("/admin/customers");

  useEffect(() => {
    if (userManagementActive) {
      setUsersMenuOpen(true);
    }
  }, [userManagementActive]);

  const navItems: NavItem[] = [
    {
      to: "/admin",
      label: "Dashboard",
      visible: !isRider,
      icon: <DashboardIcon />,
    },
    {
      to: "/admin/deliveries",
      label: isRider ? "Delivery Queue" : "Deliveries",
      visible: canViewDeliveries,
      icon: <DeliveryIcon />,
    },
    {
      to: "/admin/transactions",
      label: "Transactions",
      visible: isSuperadmin,
      icon: <TransactionsIcon />,
    },
    {
      to: "/admin/branding",
      label: "CMS",
      visible: isAdminOrSuper,
      icon: <CmsIcon />,
    },
    {
      to: "/admin/stores",
      label: "Stores",
      visible: isCatalogStaff,
      icon: <StoreIcon />,
    },
    {
      to: "/admin/categories",
      label: "Product Category",
      visible: isCatalogStaff,
      icon: <CategoryIcon />,
    },
    {
      to: "/admin/catalog",
      label: "Products",
      visible: isCatalogStaff,
      icon: <ProductsIcon />,
    },
  ];

  const visibleNavItems = navItems.filter((item) => item.visible);
  const unreadCount = SAMPLE_NOTIFICATIONS.filter((n) => n.unread).length;
  const firstLetter = getInitials(profile.name, profile.email);

  async function handleTopSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = searchTerm.trim();
    if (isCatalogStaff) {
      await navigate({
        to: "/admin/catalog",
        search: q ? { q } : {},
      });
    }
  }

  async function handleSignOut() {
    setSignOutError(null);
    setSigningOut(true);
    try {
      const res = await authClient.signOut();
      if (res?.error) {
        setSignOutError(res.error.message ?? "Sign-out failed.");
        return;
      }
      setAvatarMenuOpen(false);
      clearClientSession();
      await refetch({ query: { disableCookieCache: true } });
      await navigate({ to: "/admin/login", replace: true });
      await router.invalidate();
    } catch (err) {
      setSignOutError(err instanceof Error ? err.message : "Sign-out failed.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-screen flex bg-slate-100 text-slate-900">
      {mobileOpen ? (
        <div
          aria-hidden="true"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-[1px] md:hidden"
        />
      ) : null}

      <aside
        aria-label="Sidebar navigation"
        className={`fixed inset-y-0 left-0 z-40 flex flex-col bg-[#028187] text-white transition-all duration-200 md:static ${
          collapsed ? "w-20" : "w-64"
        } ${mobileOpen ? "translate-x-0 shadow-xl" : "-translate-x-full md:translate-x-0"}`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-3">
          <Link
            to="/admin"
            onClick={() => setMobileOpen(false)}
            className="flex flex-1 items-center justify-center overflow-hidden"
          >
            {collapsed ? (
              <img
                src={branding.faviconUrl}
                alt={branding.siteName}
                className="h-9 w-9 shrink-0 object-contain"
              />
            ) : (
              <img
                src={branding.logoUrl}
                alt={branding.siteName}
                className="h-8 w-auto max-w-[160px] object-contain"
              />
            )}
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar menu"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 md:hidden"
          >
            ✕
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Admin sidebar">
          {visibleNavItems.slice(0, isRider ? 0 : 1).map((item) => {
            const isActive = pathname === "/admin" || pathname === "/admin/";
            return (
              <Link
                key={item.to}
                to={item.to}
                title={collapsed ? item.label : undefined}
                onClick={() => setMobileOpen(false)}
                className={`flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  collapsed ? "justify-center" : ""
                } ${
                  isActive
                    ? "bg-white/20 text-white shadow-xs"
                    : "text-teal-50/90 hover:bg-white/10 hover:text-white"
                }`}
              >
                <span className="shrink-0">{item.icon}</span>
                {!collapsed ? <span className="truncate">{item.label}</span> : null}
              </Link>
            );
          })}

          {isSuperadmin ? (
            <div className="space-y-1">
              {collapsed ? (
                <Link
                  to="/admin/users"
                  title="User Management"
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-h-[44px] items-center justify-center rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    userManagementActive
                      ? "bg-white/20 text-white shadow-xs"
                      : "text-teal-50/90 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <span className="shrink-0">
                    <UsersIcon />
                  </span>
                </Link>
              ) : (
                <>
                  <button
                    type="button"
                    aria-expanded={usersMenuOpen}
                    onClick={() => setUsersMenuOpen((prev) => !prev)}
                    className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                      userManagementActive
                        ? "bg-white/20 text-white shadow-xs"
                        : "text-teal-50/90 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="shrink-0">
                        <UsersIcon />
                      </span>
                      <span className="truncate">User Management</span>
                    </span>
                    <span className="text-[11px] opacity-80">
                      {usersMenuOpen ? "▾" : "▸"}
                    </span>
                  </button>

                  {usersMenuOpen ? (
                    <div className="ml-5 space-y-1 border-l border-white/25 pl-3">
                      <Link
                        to="/admin/users"
                        onClick={() => setMobileOpen(false)}
                        className={`flex min-h-[38px] items-center rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                          pathname.startsWith("/admin/users")
                            ? "bg-white/20 text-white"
                            : "text-teal-50/90 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        Users (Staff &amp; Riders)
                      </Link>
                      <Link
                        to="/admin/customers"
                        onClick={() => setMobileOpen(false)}
                        className={`flex min-h-[38px] items-center rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                          pathname.startsWith("/admin/customers")
                            ? "bg-white/20 text-white"
                            : "text-teal-50/90 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        Customers
                      </Link>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          ) : null}

          {visibleNavItems
            .filter((item) => item.to !== "/admin")
            .map((item) => {
              const isActive = pathname.startsWith(item.to);

              return (
                <Link
                  key={item.to}
                  to={item.to}
                  title={collapsed ? item.label : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`flex min-h-[44px] items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    collapsed ? "justify-center" : ""
                  } ${
                    isActive
                      ? "bg-white/20 text-white shadow-xs"
                      : "text-teal-50/90 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <span className="shrink-0">{item.icon}</span>
                  {!collapsed ? <span className="truncate">{item.label}</span> : null}
                </Link>
              );
            })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white shadow-2xs">
          <div className="flex h-16 items-center justify-between gap-3 px-3 sm:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileOpen((prev) => !prev)}
                aria-label="Open sidebar menu"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 md:hidden"
              >
                <MenuIcon />
              </button>

              <button
                type="button"
                onClick={() => setCollapsed((prev) => !prev)}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-expanded={!collapsed}
                title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 md:inline-flex"
              >
                <MenuIcon />
              </button>

              <Link
                to="/admin"
                className="flex shrink-0 items-center md:hidden"
                aria-label={branding.siteName}
              >
                <img
                  src={branding.logoUrl}
                  alt={branding.siteName}
                  className="h-8 w-auto max-w-[120px] object-contain"
                />
              </Link>

              <form
                onSubmit={handleTopSearch}
                className="hidden w-full max-w-md items-center sm:flex"
              >
                <label htmlFor="admin-topnav-search" className="sr-only">
                  Search
                </label>
                <input
                  id="admin-topnav-search"
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search for..."
                  className="h-9 w-full rounded-l-lg border border-r-0 border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#028187] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Search"
                  className="inline-flex h-9 items-center justify-center rounded-r-lg bg-[#028187] px-3.5 text-white transition-colors hover:bg-[#02696e]"
                >
                  <SearchIcon />
                </button>
              </form>
            </div>

            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <div className="relative" ref={notificationsRef}>
                <button
                  type="button"
                  aria-label="Notifications"
                  aria-expanded={notificationsOpen}
                  onClick={() => {
                    setNotificationsOpen((prev) => !prev);
                    setAvatarMenuOpen(false);
                  }}
                  className="relative inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
                >
                  <BellIcon />
                  {unreadCount > 0 ? (
                    <span className="absolute right-1 top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  ) : null}
                </button>

                {notificationsOpen ? (
                  <div className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white py-2 shadow-lg">
                    <div className="border-b border-slate-100 px-4 py-2 text-xs font-semibold text-slate-700">
                      Notifications
                    </div>
                    <ul className="divide-y divide-slate-100">
                      {SAMPLE_NOTIFICATIONS.map((item) => (
                        <li key={item.id} className="px-4 py-2.5 text-xs">
                          <p className="font-medium text-slate-800">{item.title}</p>
                          <p className="mt-0.5 text-[11px] text-slate-400">{item.time}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>

              <div className="h-6 w-px bg-slate-200" aria-hidden="true" />

              <div className="relative" ref={avatarRef}>
                <button
                  type="button"
                  aria-label={`Account menu for ${profile.name}`}
                  aria-expanded={avatarMenuOpen}
                  onClick={() => {
                    setAvatarMenuOpen((prev) => !prev);
                    setNotificationsOpen(false);
                  }}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors hover:bg-slate-100"
                >
                  {profile.image ? (
                    <img
                      src={profile.image}
                      alt={profile.name}
                      className="h-8 w-8 rounded-full object-cover ring-1 ring-slate-200"
                    />
                  ) : (
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#028187] text-xs font-bold text-white">
                      {firstLetter}
                    </span>
                  )}
                </button>

                {avatarMenuOpen ? (
                  <div className="absolute right-0 mt-2 w-60 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white py-2 shadow-lg">
                    <div className="border-b border-slate-100 px-4 py-2.5">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {profile.name}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">{profile.email}</p>
                      <span className="mt-1 inline-flex rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-[#028187]">
                        {subject.role}
                      </span>
                    </div>

                    <Link
                      to="/admin/profile"
                      onClick={() => setAvatarMenuOpen(false)}
                      className="flex min-h-[40px] items-center px-4 py-2 text-xs text-slate-700 hover:bg-slate-50"
                    >
                      Profile
                    </Link>

                    <button
                      type="button"
                      disabled={signingOut}
                      onClick={() => void handleSignOut()}
                      className="flex min-h-[40px] w-full items-center px-4 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                    >
                      {signingOut ? "Signing out..." : "Sign out"}
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <form
            onSubmit={handleTopSearch}
            className="flex items-center border-t border-slate-100 px-3 py-2 sm:hidden"
          >
            <label htmlFor="admin-mobile-search" className="sr-only">
              Search
            </label>
            <input
              id="admin-mobile-search"
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search for..."
              className="h-9 w-full rounded-l-lg border border-r-0 border-slate-200 bg-slate-50 px-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#028187] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Search"
              className="inline-flex h-9 items-center justify-center rounded-r-lg bg-[#028187] px-3.5 text-white transition-colors hover:bg-[#02696e]"
            >
              <SearchIcon />
            </button>
          </form>
        </header>

        {signOutError ? (
          <div className="mx-3 mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 sm:mx-6">
            {signOutError}
          </div>
        ) : null}

        <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}

function MenuIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-5 w-5">
      <path strokeLinecap="round" d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
      <circle cx="11" cy="11" r="8" />
      <path strokeLinecap="round" d="m21 21-4.3-4.3" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-5 w-5">
      <path strokeLinecap="round" strokeLinejoin="round" d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

function DashboardIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
      <rect x="3" y="3" width="7" height="9" rx="1" />
      <rect x="14" y="3" width="7" height="5" rx="1" />
      <rect x="14" y="12" width="7" height="9" rx="1" />
      <rect x="3" y="16" width="7" height="5" rx="1" />
    </svg>
  );
}

function UsersIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function CmsIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path strokeLinecap="round" d="M3 9h18M9 21V9" />
    </svg>
  );
}

function CategoryIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M4 12h16M4 17h10" />
    </svg>
  );
}

function ProductsIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
      <path strokeLinecap="round" strokeLinejoin="round" d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="m3.29 7 8.71 5 8.71-5M12 22V12" />
    </svg>
  );
}

function StoreIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 9l1.5-5h15L21 9" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8" />
    </svg>
  );
}

function DeliveryIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
      <circle cx="5.5" cy="17.5" r="2.5" />
      <circle cx="18.5" cy="17.5" r="2.5" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 6h3l3 4v7h-2M3 17h3m5 0h5M5 10h8l2 7" />
    </svg>
  );
}

function TransactionsIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="h-4 w-4">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 4h16v16H4z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 9h8M8 13h8M8 17h5" />
    </svg>
  );
}
