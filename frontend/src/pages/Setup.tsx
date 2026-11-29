import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useCeremony } from "../hooks/useCeremony";
import { api } from "../services/auth";
import { Status } from "../components/Status";
// Remove the bearer ticket from browser history immediately, before any request.
const ticket =
  window.location.pathname === "/setup" ? window.location.hash.slice(1) : "";
if (ticket) window.history.replaceState(null, "", "/setup");
export default function Setup() {
  const { session, refresh } = useAuth();
  const state = useCeremony();
  const [used, setUsed] = useState(false);
  if (session?.user) return <Navigate to="/credentials" replace />;
  return (
    <section className="mx-auto mt-12 max-w-lg rounded-3xl bg-white p-8">
      <p className="text-xs uppercase tracking-widest text-teal-700">
        Operator-authorized setup
      </p>
      <h1 className="mt-4 text-3xl font-medium">Set up your first card</h1>
      <p className="mt-5 text-sm leading-relaxed text-slate-500">
        This one-time link grants ten minutes of administrator access to enroll
        your own card. Continue only if your operator issued this link to you.
      </p>
      <button
        className="button mt-7 w-full"
        disabled={state.busy || !ticket || used}
        onClick={() =>
          void state.run(async () => {
            await api("/bootstrap", { ticket });
            setUsed(true);
            await refresh();
          }, "Setup authorized.")
        }
      >
        Begin card setup <span>→</span>
      </button>
      {!ticket && (
        <p className="mt-4 text-sm text-amber-800">
          Open a fresh setup link from the operator command.
        </p>
      )}
      <Status {...state} />
    </section>
  );
}
