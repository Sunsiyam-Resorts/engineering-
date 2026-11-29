import { OperationsShell } from "./engineering/OperationsShell";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useCeremony } from "../hooks/useCeremony";
import { Status } from "./Status";
export function Shell({ children }: { children: React.ReactNode }) {
  const { session, logout } = useAuth();
  const state = useCeremony();
  const { pathname } = useLocation();
  const isLogin = pathname === "/" || pathname === "/login";
  if (session?.user && !session.bootstrap)
    return <OperationsShell>{children}</OperationsShell>;
  return (
    <div className="min-h-screen bg-[#f5f6f2] text-[#183c36]">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-7 sm:px-10">
        <Link
          to="/"
          className="flex items-center gap-3 font-semibold tracking-tight"
        >
          <span
            aria-hidden="true"
            className="grid h-10 w-10 place-items-center rounded-xl bg-[#103f38] text-xs font-bold tracking-widest text-white"
          >
            E
          </span>
          <span>Engineering<span className="block text-[10px] font-normal tracking-wider text-slate-500">OPERATIONS WORKSPACE</span></span>
        </Link>
        <nav className="flex items-center gap-4 text-sm">
          {session?.user?.role === "ADMIN" && (
            <Link className="hover:underline" to="/credentials">
              Cards
            </Link>
          )}
          {session?.user && (
            <button
              className="text-slate-600 hover:underline"
              disabled={state.busy}
              onClick={() => void state.run(logout, "Signed out securely.")}
            >
              Sign out
            </button>
          )}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-6 pb-16 sm:px-10">
        {session?.cardNumberLoginEnabled && !isLogin && (
          <aside
            role="note"
            className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
          >
            <strong>{session.cardNumberTestMode ? "Development card-number mode." : "Card reader sign-in."}</strong> Anyone who copies a
            card number can sign in with it. Report lost or copied cards to your administrator.
          </aside>
        )}
        <Status {...state} />
        {children}
      </main>
      <footer className="mx-auto max-w-6xl px-6 pb-8 text-xs text-slate-500 sm:px-10">
        {session?.cardNumberLoginEnabled
          ? "Card reader sign-in · Static card numbers are replayable"
          : "FIDO2 authentication · Your private key stays on your card"}
      </footer>
    </div>
  );
}
