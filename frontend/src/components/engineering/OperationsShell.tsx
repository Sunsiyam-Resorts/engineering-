import { canCoordinate, roleLabel } from "../../authorization";
import { NotificationLink } from "./NotificationLink";
import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useCeremony } from "../../hooks/useCeremony";
import { Icon } from "./Icon";
import { Status } from "../Status";
export function OperationsShell({ children }: { children: ReactNode }) {
  const { session, logout } = useAuth();
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const resize = () => {
      if (desktop.matches) setMenu(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(false);
    };
    desktop.addEventListener("change", resize);
    window.addEventListener("keydown", escape);
    return () => {
      desktop.removeEventListener("change", resize);
      window.removeEventListener("keydown", escape);
    };
  }, []);
  const action = useCeremony();
  const location = useLocation();
  const links = [
    { to: "/dashboard", name: "Overview", icon: "dashboard" },
    { to: "/my-work", name: "My Work", icon: "check" },
    { to: "/work-orders", name: "Work orders", icon: "work" },
    { to: "/maintenance", name: "Maintenance", icon: "calendar" },
    { to: "/assets", name: "Assets", icon: "asset" },
    { to: "/tools", name: "Tools", icon: "tools" },
    ...(canCoordinate(session?.user?.role)
      ? [{ to: "/attention", name: "Needs attention", icon: "alert" }]
      : []),
  ];
  const administration =
    location.pathname.startsWith("/administration") ||
    location.pathname.startsWith("/staff") ||
    location.pathname === "/credentials";
  const adminTabs = [
    { to: "/staff", name: "People & roles", icon: "users", end: false },
    { to: "/credentials", name: "Cards", icon: "card", end: false },
    {
      to: "/administration/notifications",
      name: "Notifications",
      icon: "message",
      end: false,
    },
  ];
  const current = location.pathname.startsWith("/staff")
    ? "People & roles"
    : location.pathname === "/attention"
      ? "Needs attention"
      : location.pathname === "/my-work"
        ? "My Work"
        : location.pathname === "/notifications"
          ? "Notifications"
          : location.pathname.startsWith("/assets")
            ? "Asset register"
            : location.pathname.startsWith("/tools")
              ? "Tools & assignments"
              : location.pathname.startsWith("/work-orders")
                ? "Work orders"
                : location.pathname === "/maintenance"
                  ? "Preventive maintenance"
                  : location.pathname === "/credentials"
                    ? "Card access"
                    : location.pathname === "/administration/notifications"
                      ? "Notifications"
                      : location.pathname.startsWith("/administration")
                        ? "Administration"
                        : "Overview";
  return (
    <div className="operations min-h-screen bg-[#f5f7f8] text-slate-800">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      {menu && (
        <button
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          aria-label="Dismiss navigation backdrop"
          onClick={() => setMenu(false)}
        />
      )}
      <aside
        className={`ops-sidebar ${menu ? "translate-x-0" : "hidden lg:flex"}`}
      >
        {menu && (
          <button
            className="absolute right-3 top-3 rounded-lg p-2 text-white lg:hidden"
            aria-label="Close navigation"
            onClick={() => setMenu(false)}
          >
            <Icon name="close" />
          </button>
        )}
        <Link
          to="/dashboard"
          onClick={() => setMenu(false)}
          className="flex items-center gap-3 px-6 pb-9 pt-7"
        >
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#c8e7da] text-[#143e37]">
            <Icon name="building" className="h-6 w-6" />
          </span>
          <span>
            <strong className="block text-lg font-semibold tracking-tight">
              Engineering
            </strong>
            <span className="mt-0.5 block text-xs text-teal-100/60">
              Operations workspace
            </span>
          </span>
        </Link>
        <div className="px-6 pb-3 text-[11px] font-medium uppercase tracking-widest text-teal-100/50">
          Workspace
        </div>
        <nav aria-label="Department navigation" className="space-y-1 px-3">
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              onClick={() => setMenu(false)}
              className={({ isActive }) =>
                `ops-nav ${isActive ? "ops-nav-active" : ""}`
              }
            >
              <Icon name={link.icon} />
              <span>{link.name}</span>
            </NavLink>
          ))}
        </nav>
        {session?.user?.role === "ADMIN" && (
          <>
            <div className="mx-6 mb-4 mt-6 border-t border-white/10" />
            <nav className="px-3" aria-label="Administration">
              <NavLink
                to="/administration"
                onClick={() => setMenu(false)}
                className={`ops-nav ${administration ? "ops-nav-active" : ""}`}
              >
                <Icon name="settings" />
                <span>Administration</span>
              </NavLink>
            </nav>
          </>
        )}
        <div className="mt-auto px-5 pb-5 pt-8">
          <div className="flex items-center gap-3 rounded-xl bg-white/5 p-3 text-xs text-teal-100/70">
            <Icon name="shield" className="h-4 w-4 shrink-0" />
            <span>
              {session?.user?.role === "ADMIN"
                ? "Administrator · Global access"
                : "Card access enabled"}
            </span>
          </div>
        </div>
      </aside>
      <div className="lg:pl-64" inert={menu}>
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between gap-4 border-b border-slate-200/80 bg-white/95 px-5 backdrop-blur sm:px-8 lg:px-10">
          <div className="flex items-center gap-3">
            <button
              className="icon-button lg:hidden"
              aria-label="Open navigation"
              aria-expanded={menu}
              onClick={() => setMenu(true)}
            >
              <Icon name="menu" />
            </button>
            <div className="flex items-center gap-3 text-sm">
              <Icon
                name={administration ? "settings" : "building"}
                className="hidden h-4 w-4 text-slate-400 sm:block"
              />
              <span className="font-medium text-slate-700">{current}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <NotificationLink />
            <span className="avatar-small h-9 w-9 ring-4 ring-slate-50">
              {session?.user?.username.slice(0, 2).toUpperCase()}
            </span>
            <div className="hidden sm:block">
              <p className="text-sm font-semibold">{session?.user?.username}</p>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-teal-700">
                {session?.user?.role === "ADMIN" ? (
                  <>
                    <Icon name="shield" className="h-3 w-3" />
                    Global access
                  </>
                ) : (
                  roleLabel(session?.user?.role)
                )}
              </p>
            </div>
            <button
              className="icon-button"
              aria-label="Sign out"
              disabled={action.busy}
              onClick={() => void action.run(logout, "Signed out.")}
            >
              <Icon name="logout" />
            </button>
          </div>
        </header>
        <main
          id="main-content"
          className="mx-auto max-w-[1440px] px-5 py-7 sm:px-8 sm:py-9 lg:px-10"
        >
          {session?.cardNumberLoginEnabled && (
            <details className="reader-notice mb-5 text-xs text-amber-900">
              <summary>
                <Icon name="card" className="h-4 w-4" />
                {session.cardNumberTestMode ? "Reader test mode" : "Card reader sign-in"}
                <Icon name="chevron" className="ml-auto h-3 w-3" />
              </summary>
              <p className="px-3 pb-3 leading-5">
                {session.cardNumberTestMode && "Use development accounts only. "}Card numbers can be copied and
                replayed. Report lost or copied cards to your administrator.
              </p>
            </details>
          )}
          <Status {...action} />
          {administration && session?.user?.role === "ADMIN" && (
            <nav
              aria-label="Administration sections"
              className="admin-tabs mb-8"
            >
              {adminTabs.map((tab) => (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  end={tab.end}
                  className={({ isActive }) =>
                    `admin-tab ${isActive ? "admin-tab-active" : ""}`
                  }
                >
                  <Icon name={tab.icon} className="h-4 w-4" />
                  {tab.name}
                </NavLink>
              ))}
            </nav>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
