import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../hooks/useAuth";
import { api, friendlyError } from "../services/auth";
export default function Login() {
  const { session, refresh } = useAuth();
  const [phoneNumber, setPhoneNumber] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setInterval(() => setCooldown(value => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [cooldown > 0]);
  async function sendCode() {
    setBusy(true); setError("");
    try {
      await api("/sms/request", { phoneNumber });
      setSent(true); setCode(""); setCooldown(60);
    } catch (error) { setError(friendlyError(error)); }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!sent) { await sendCode(); return; }
    setBusy(true); setError("");
    try { await api("/sms/verify", { code }); await refresh(); }
    catch (error) { setError(friendlyError(error)); }
    finally { setBusy(false); }
  }
  return <section className="login-card" aria-labelledby="sign-in-title">
    <div className="login-heading">
      <h1 id="sign-in-title">Welcome back</h1>
      <p>{sent ? "Check your phone for your login code." : "Sign in to open your workspace."}</p>
    </div>
    <form onSubmit={event => void submit(event)} className="login-form" aria-busy={busy}>
      <div className="login-fields">
        <label className="login-label" htmlFor="phone">Mobile number
          <input id="phone" className="input" type="tel" autoComplete="tel" required
            aria-describedby="phone-help" placeholder="+960 7XXXXXX" maxLength={20} disabled={busy || sent}
            value={phoneNumber} onChange={event => setPhoneNumber(event.target.value)} />
        </label>
        <p id="phone-help" className="login-help">Use the number registered to your staff account.</p>
        {sent && <>
          <label className="login-label" htmlFor="code">Login code
            <input id="code" className="input login-code" type="text"
              inputMode="numeric" autoComplete="one-time-code" autoFocus required pattern="[0-9]{4}"
              aria-describedby="code-help" minLength={4} maxLength={4} placeholder="0000"
              disabled={busy} value={code}
              onChange={event => setCode(event.target.value.replace(/\D/g, ""))} />
          </label>
          <p id="code-help" role="status" className="login-help">If {phoneNumber} is registered, a four-digit code has been sent. It expires in five minutes.</p>
          <div className="login-options">
            <button type="button" disabled={busy || cooldown > 0} onClick={() => void sendCode()}>{cooldown ? `Resend in ${cooldown}s` : "Resend code"}</button>
            <button type="button" disabled={busy} onClick={() => { setSent(false); setCode(""); setError(""); }}>Change number</button>
          </div>
        </>}
        {error && <p role="alert" className="login-error">{error}</p>}
      </div>
      <div className="login-submit">
        <button className="button" disabled={busy}>{busy ? "Please wait…" : sent ? "Sign in" : "Send login code"}</button>
        <p className="login-help">{sent ? "Enter your code above to continue." : "We’ll send you a code to sign in."}</p>
      </div>
    </form>
    {session?.developmentLoginEnabled && <div className="mt-6 border-t border-slate-200 pt-5">
      <p className="mb-3 text-sm text-amber-800">Local development only · Administrator access without SMS</p>
      <button type="button" className="secondary-button w-full" disabled={busy} onClick={() => {
        setBusy(true); setError("");
        void api("/development-login", {}).then(() => refresh()).catch(error => setError(friendlyError(error))).finally(() => setBusy(false));
      }}>Open development workspace</button>
    </div>}
  </section>;
}
