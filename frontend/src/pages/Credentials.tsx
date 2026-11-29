import { useCallback, useEffect, useState, type FormEvent } from "react";
import { StaffPicker } from "../components/engineering/StaffPicker";
import { Navigate, Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useCeremony } from "../hooks/useCeremony";
import { api, enroll, friendlyError, type Card } from "../services/auth";
import { Status } from "../components/Status";
import { CardNumberInput } from "../components/CardNumberInput";
import { Icon } from "../components/engineering/Icon";
export default function Credentials() {
  const { session, refresh } = useAuth();
  const state = useCeremony();
  const [params] = useSearchParams();
  const requested = params.get("userId");
  const target =
    requested && /^[a-f0-9-]{36}$/i.test(requested) ? requested : null;
  const [cards, setCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [userId, setUserId] = useState(target ?? session?.user?.id ?? "");
  const [label, setLabel] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [method, setMethod] = useState(
    session?.cardNumberLoginEnabled ? "card-number" : "webauthn",
  );
  useEffect(() => {
    setUserId(target ?? session?.user?.id ?? "");
  }, [target, session?.user?.id]);
  const useNumber = !!session?.cardNumberLoginEnabled && method === "card-number";
  const [confirm, setConfirm] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const data = await api<{ credentials: Card[] }>("/credentials");
      setCards(data.credentials);
      setError("");
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (session?.user?.role === "ADMIN") void load();
  }, [load, session?.user?.role]);
  if (!session?.user) return <Navigate to="/" replace />;
  if (session.user.role !== "ADMIN")
    return (
      <div className="py-20">
        <h1 className="text-3xl">Administrator access required</h1>
        <p className="mt-4 text-slate-500">
          Card enrollment and management are available to administrators.
        </p>
      </div>
    );
  function register(event: FormEvent) {
    event.preventDefault();
    void state.run(async (progress) => {
      if (useNumber) {
        progress("Assigning the card…");
        try {
          await api("/card-number/register", { userId, label, cardNumber });
        } finally {
          setCardNumber("");
        }
      } else await enroll(userId, label, progress);
      setLabel("");
      await refresh();
      await load();
    }, "Card registered successfully.");
  }
  const visibleCards = target
    ? cards.filter((card) => card.userId === userId)
    : cards;
  return (
    <div>
      {!session.bootstrap && target && (
        <Link
          className="mb-6 inline-block text-sm font-medium text-teal-700 underline"
          to={`/staff/${userId}`}
        >
          Back to staff profile
        </Link>
      )}
      <div className="page-heading">
        <div><h1>Card access</h1><p>Assign cards and manage sign-in access.</p></div>
      </div>
      {session.bootstrap && (
        <p className="mb-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          Initial setup: register your own administrator card within ten
          minutes. This session will then rotate to a normal authenticated
          session.
        </p>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="panel p-6">
          <div className="mb-6 flex items-center justify-between">
            <h2 className="text-base font-semibold">Registered cards</h2>
            <span className="text-xs text-slate-500">
              {visibleCards.filter((c) => !c.revokedAt).length} active
            </span>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-red-700">
              {error}{" "}
              <button className="underline" onClick={() => void load()}>
                Retry
              </button>
            </p>
          ) : loading ? (
            <p role="status">Loading cards…</p>
          ) : !visibleCards.length ? (
            <p className="py-10 text-center text-sm text-slate-400">
              No registered cards. Enroll your first card to get started.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {visibleCards.map((card) => (
                <li key={card.id} className="py-5 first:pt-0">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-50 text-slate-500"><Icon name="card" /></span>
                      <div className="min-w-0">
                      <h3 className="break-words font-medium">{card.label}</h3>
                      <p className="mt-1 text-sm text-slate-500">
                        {card.user.username}
                      </p>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs ${card.revokedAt ? "bg-slate-100 text-slate-500" : "bg-teal-50 text-teal-800"}`}
                    >
                      {card.revokedAt ? "Revoked" : "Active"}
                    </span>
                  </div>
                  <p className="mt-3 text-xs text-slate-400">
                    {card.kind === "CARD_NUMBER_TEST"
                      ? "Card number · Test only · "
                      : "FIDO2 · "}
                    Registered {new Date(card.createdAt).toLocaleDateString()} ·{" "}
                    {card.lastUsedAt
                      ? `Last used ${new Date(card.lastUsedAt).toLocaleDateString()}`
                      : "Not used yet"}
                  </p>
                  {!card.revokedAt && !session.bootstrap && (
                    <div className="mt-4">
                      {confirm === card.id ? (
                        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
                          <p>Revoke this card and end its active sessions?</p>
                          <div className="mt-3 flex gap-4">
                            <button
                              disabled={state.busy}
                              className="font-semibold underline"
                              onClick={() =>
                                void state.run(async () => {
                                  await api(
                                    `/credentials/${encodeURIComponent(card.id)}/revoke`,
                                    {},
                                  );
                                  setConfirm(null);
                                  await refresh();
                                  await load();
                                }, "Card revoked. Its sessions have ended.")
                              }
                            >
                              Revoke card
                            </button>
                            <button
                              disabled={state.busy}
                              onClick={() => setConfirm(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          disabled={state.busy}
                          className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-red-700 hover:bg-red-50"
                          onClick={() => setConfirm(card.id)}
                        >
                          <Icon name="trash" className="h-4 w-4" />Revoke card
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        <form
          onSubmit={register}
          className="panel p-6"
        >
          <h2 className="text-base font-semibold">Add a card</h2>
          {session.cardNumberLoginEnabled && (
            <div className="my-5">
              <label className="label" htmlFor="enrollmentMethod">
                Enrollment method
              </label>
              <select
                id="enrollmentMethod"
                className="input"
                value={method}
                onChange={(event) => {
                  setMethod(event.target.value);
                  setCardNumber("");
                }}
                disabled={state.busy}
              >
                <option value="card-number">
                  Card reader number
                </option>
                <option value="webauthn">FIDO2 security key</option>
              </select>
            </div>
          )}
          <p className="mb-6 mt-3 text-sm leading-relaxed text-slate-500">
            {useNumber
              ? "Choose a staff member, name the card, then scan it."
              : "Have the card holder present with their FIDO2 card."}
          </p>
          {session.bootstrap ? (
            <p className="mb-5 rounded-lg bg-slate-50 p-3 text-sm">
              Enrolling your own administrator account: {session.user.username}
            </p>
          ) : (
            <div className="mb-5">
              <StaffPicker
                value={userId}
                onChange={setUserId}
                disabled={state.busy}
              />
            </div>
          )}
          <label className="label" htmlFor="cardLabel">
            Card name
          </label>
          <input
            id="cardLabel"
            className="input"
            placeholder="e.g. Primary NFC card"
            maxLength={80}
            required
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            disabled={state.busy}
          />
          {useNumber && (
            <div className="mt-5">
              <CardNumberInput
                value={cardNumber}
                onChange={setCardNumber}
                disabled={state.busy}
              />
            </div>
          )}
          <button className="primary-button mt-6 w-full" disabled={state.busy}>
            <Icon name="plus" />{state.busy ? "Registering…" : "Register card"}
          </button>
          <Status {...state} />
        </form>
      </div>
    </div>
  );
}
