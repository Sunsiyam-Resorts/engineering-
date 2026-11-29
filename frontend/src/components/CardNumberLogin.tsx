import { useState, type FormEvent } from "react";
import { api } from "../services/auth";
import { useAuth } from "../hooks/useAuth";
import { useCeremony } from "../hooks/useCeremony";
import { CardNumberInput } from "./CardNumberInput";
import { Status } from "./Status";
export function CardNumberLogin({ onBusyChange }: { onBusyChange?: (busy: boolean) => void }) {
  const [number, setNumber] = useState("");
  const state = useCeremony();
  const { refresh } = useAuth();
  function submit(event: FormEvent) {
    event.preventDefault();
    onBusyChange?.(true);
    void state.run(async (progress) => {
      progress("Checking the assigned card…");
      try {
        await api("/card-number/login", { cardNumber: number });
        await refresh();
      } finally {
        setNumber("");
      }
    }, "Signed in with your card.").finally(() => onBusyChange?.(false));
  }
  return (
    <form
      onSubmit={submit}
      aria-label="Card reader sign in"
    >
      <CardNumberInput
        value={number}
        onChange={setNumber}
        disabled={state.busy}
        autoFocus
      />
      <button className="button mt-5 w-full" disabled={state.busy}>
        {state.busy ? "Signing in…" : "Open workspace"}
        <span aria-hidden="true">→</span>
      </button>
      <Status {...state} />
    </form>
  );
}
