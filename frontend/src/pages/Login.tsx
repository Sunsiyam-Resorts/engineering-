import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useCeremony } from "../hooks/useCeremony";
import { login } from "../services/auth";
import { Status } from "../components/Status";
import { CardNumberLogin } from "../components/CardNumberLogin";
import { Icon } from "../components/engineering/Icon";

export default function Login() {
  const { session, refresh } = useAuth();
  const state = useCeremony();
  const [method, setMethod] = useState<"reader" | "key">("reader");
  const [readerBusy, setReaderBusy] = useState(false);
  const readerMode = !!session?.cardNumberLoginEnabled && method === "reader";
  const busy = state.busy || readerBusy;
  return (
    <div className="login-layout">
      <section className="login-story" aria-labelledby="login-title">
        <p className="login-eyebrow"><span /> ENGINEERING WORKSPACE</p>
        <h1 id="login-title">Good work starts<br />with a simple <span>tap.</span></h1>
        <p className="login-intro">Your team, your equipment, your next task.<br className="hidden sm:block" /> One place to keep everything moving.</p>
        <div className="login-card-scene" aria-hidden="true">
          <div className="login-orbit login-orbit-outer" />
          <div className="login-orbit login-orbit-inner" />
          <div className="login-access-card">
            <div className="flex items-center justify-between"><span className="text-xs font-semibold tracking-[.18em]">ENGINEERING</span><Icon name="asset" className="h-6 w-6" /></div>
            <svg viewBox="0 0 48 40" className="my-8 h-10 w-12 fill-none stroke-current" strokeWidth="2" aria-hidden="true"><path d="M10 14a9 9 0 0 1 0 12M19 8a18 18 0 0 1 0 24M28 2a27 27 0 0 1 0 36" /></svg>
            <div className="flex items-end justify-between"><div><span className="text-[10px] uppercase tracking-[.2em] text-white/60">Staff access</span><p className="mt-1 text-lg font-medium">Ready for the day.</p></div><span className="login-card-chip" /></div>
          </div>
          <div className="login-tap-note"><span className="grid h-7 w-7 place-items-center rounded-full bg-teal-100 text-teal-800"><Icon name="check" className="h-4 w-4" /></span>Less friction. More focus.</div>
        </div>
        <div className="login-story-footer"><Icon name="work" className="h-4 w-4" /><span>Maintenance · Assets · Teamwork</span></div>
      </section>
      <section className="login-form-panel" aria-labelledby="sign-in-title">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-6 grid h-12 w-12 place-items-center rounded-2xl bg-teal-50 text-teal-800"><Icon name="card" className="h-6 w-6" /></div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[.16em] text-teal-700">STAFF SIGN IN</p>
          <h2 id="sign-in-title" className="text-3xl font-semibold tracking-tight text-slate-900">Welcome back</h2>
          <p className="mt-3 text-sm leading-6 text-slate-500">{session?.user ? `Welcome, ${session.user.username}. Your session is active.` : "Use your assigned card to open your workspace."}</p>
          {session?.user ? (
            <Link className="button mt-7" to={session.bootstrap ? "/credentials" : session.user.role === "ADMIN" ? "/dashboard" : "/my-work"}>{session.bootstrap ? "Complete card setup" : "Open workspace"}<span aria-hidden="true">→</span></Link>
          ) : (
            <>
              {session?.cardNumberLoginEnabled && (
                <div className="my-7 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" aria-label="Sign-in method">
                  <button type="button" className="login-method" aria-pressed={readerMode} disabled={busy} onClick={() => { setMethod("reader"); state.clearNotice(); }}><Icon name="card" className="h-4 w-4" /> Card reader</button>
                  <button type="button" className="login-method" aria-pressed={!readerMode} disabled={busy} onClick={() => { setMethod("key"); state.clearNotice(); }}><Icon name="user" className="h-4 w-4" /> Security key</button>
                </div>
              )}
              {readerMode ? <CardNumberLogin onBusyChange={setReaderBusy} /> : (
                <div className="mt-7">
                  <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="text-sm font-medium text-slate-700">Have your FIDO2 card ready</p><p className="mt-2 text-xs leading-5 text-slate-500">Continue below, choose a security key in your browser, then tap your card against your phone or compatible reader.</p></div>
                  <button className="button w-full" disabled={busy} onClick={() => void state.run(async (progress) => { await login(progress); await refresh(); }, "Card verified. You are signed in.")}><span>{state.busy ? "Waiting for your card…" : "Continue with security key"}</span><span aria-hidden="true">→</span></button>
                  <Status {...state} />
                  <p className="mt-4 text-center text-xs text-slate-500">No username. No password. Just your card.</p>
                </div>
              )}
              <details className="login-help"><summary>Need help signing in?</summary><div className="mt-3 space-y-2 text-xs leading-5 text-slate-500"><p>{readerMode ? "Click the card number field before scanning. If your reader does not send Enter, select Open workspace." : "Use a registered FIDO2 card and a compatible browser over HTTPS or localhost. Ordinary NFC tags cannot sign you in."}</p><p>Card lost, unassigned or no longer working? Ask your administrator to check your access.</p></div></details>
            </>
          )}
          <div className={`mt-7 rounded-xl border p-4 text-xs leading-5 ${session?.cardNumberLoginEnabled ? "border-amber-200 bg-amber-50 text-amber-900" : "border-slate-100 text-slate-500"}`}>
            {session?.cardNumberLoginEnabled ? <><span className="mb-1 block font-semibold">{session.cardNumberTestMode ? "Development reader testing" : "Card reader sign-in"}</span>{session.cardNumberTestMode && "Use test accounts only. "}Card numbers can be copied and replayed. Report lost or copied cards to your administrator.</> : <>Protected by WebAuthn. Your private key stays on your card.</>}
          </div>
        </div>
      </section>
    </div>
  );
}
