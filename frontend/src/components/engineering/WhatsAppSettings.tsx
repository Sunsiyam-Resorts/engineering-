import { useState, useEffect, type FormEvent } from "react";
import { useCeremony } from "../../hooks/useCeremony";
import { useData } from "../../engineering/useData";
import { engineeringApi, type Person } from "../../engineering/api";
import { Dialog, LoadState } from "./UI";
import { Status } from "../Status";
type ContactUser = Person & {
  whatsappContact: {
    number: string;
    optedIn: boolean;
    updatedAt: string;
  } | null;
};
function ContactForm({
  user,
  onClose,
  onSaved,
}: {
  user: ContactUser;
  onClose: () => void;
  onSaved: () => void;
}) {
  const action = useCeremony();
  const [number, setNumber] = useState(user.whatsappContact?.number ?? "");
  const [optedIn, setOptedIn] = useState(
    user.whatsappContact?.optedIn ?? false,
  );
  function submit(e: FormEvent) {
    e.preventDefault();
    void action.run(async () => {
      await engineeringApi(`/notifications/contacts/${user.id}`, "PATCH", {
        number,
        optedIn,
        expectedUpdatedAt: user.whatsappContact?.updatedAt ?? null,
      });
      onSaved();
    }, "WhatsApp contact saved.");
  }
  return (
    <Dialog
      title={`WhatsApp settings · ${user.username}`}
      busy={action.busy}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <fieldset disabled={action.busy} className="space-y-5">
          <label className="block text-sm font-medium">
            WhatsApp number
            <input
              className="input mt-2"
              type="tel"
              required
              maxLength={16}
              placeholder="+960…"
              value={number}
              onChange={(e) => setNumber(e.target.value)}
            />
          </label>
          <p className="text-sm text-slate-500">
            Include + and the country code, with no spaces. Confirm this is the
            staff member’s own number.
          </p>
          <label className="flex items-start gap-3 text-sm">
            <input
              className="mt-1 shrink-0"
              type="checkbox"
              checked={optedIn}
              onChange={(e) => setOptedIn(e.target.checked)}
            />
            This staff member agreed to receive WhatsApp task updates at this
            number.
          </label>
          <p className="text-sm text-slate-500">
            Uncheck to stop future WhatsApp messages. In-app alerts stay
            enabled. Contact changes cancel queued messages to the old number.
          </p>
        </fieldset>
        <Status {...action} />
        <div className="mt-6 flex justify-end gap-3">
          <button
            className="secondary-button"
            type="button"
            disabled={action.busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button className="primary-button" disabled={action.busy}>
            Save WhatsApp settings
          </button>
        </div>
      </form>
    </Dialog>
  );
}
export function ContactDirectory() {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<ContactUser | null>(null);
  const source = useData<{
    users: ContactUser[];
    total: number;
    page: number;
    limit: number;
    whatsappConfigured: boolean;
  }>(
    `/notifications/contacts?search=${encodeURIComponent(query)}&page=${page}`,
  );
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Staff contacts</h2>
          <p>Update recipient numbers and consent.</p>
        </div>
      </div>
      <form
        className="flex gap-3 px-6 pb-5"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(search);
          setPage(1);
        }}
      >
        <input
          className="input"
          aria-label="Find staff WhatsApp contact"
          maxLength={160}
          placeholder="Search staff name"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button className="secondary-button">Search</button>
      </form>
      <div className="px-6">
        <LoadState {...source} retry={source.reload} />
      </div>
      {source.data && !source.loading && !source.error && (
        <>
          <ul className="divide-y divide-slate-100">
            {source.data.users.map((u) => (
              <li
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 px-6 py-4"
              >
                <div>
                  <h3 className="font-semibold">{u.username}</h3>
                  <p className="mt-1 text-sm text-slate-500">
                    {u.whatsappContact
                      ? `${u.whatsappContact.number} · ${u.whatsappContact.optedIn ? "Opted in" : "Opted out"}`
                      : "No WhatsApp number registered"}
                  </p>
                </div>
                <button
                  className="secondary-button"
                  onClick={() => setEditing(u)}
                >
                  Edit WhatsApp contact
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-5 text-sm">
            <p>
              {source.data.total} active staff · Page {page}
            </p>
            <div className="flex gap-3">
              <button
                className="secondary-button"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <button
                className="secondary-button"
                disabled={page * 50 >= source.data.total}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
      {editing && (
        <ContactForm
          user={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            source.reload();
            window.dispatchEvent(new Event("notification-settings-changed"));
          }}
        />
      )}
    </section>
  );
}
export function WhatsAppSettings() {
  const action = useCeremony();
  const source = useData<{
    whatsappConfigured: boolean;
    optedIn: boolean;
    maskedNumber: string | null;
  }>("/notifications/settings");
  useEffect(() => {
    window.addEventListener("notification-settings-changed", source.reload);
    return () =>
      window.removeEventListener(
        "notification-settings-changed",
        source.reload,
      );
  }, [source.reload]);
  return (
    <>
      <section className="panel mb-6 p-6">
              <h2 className="font-semibold">WhatsApp notifications</h2>
        <LoadState {...source} retry={source.reload} />
        {source.data && (
          <>
            <p className="mt-2 text-sm text-slate-600">
              {source.data.whatsappConfigured
                ? "WhatsApp delivery is available."
                : "WhatsApp delivery is unavailable. In-app alerts are still enabled."}
            </p>
            <p className="mt-2 text-sm text-slate-600">
              Your WhatsApp:{" "}
              {source.data.optedIn
                ? `opted in (${source.data.maskedNumber})`
                : "not enabled"}
            </p>
            {source.data.optedIn && (
              <button
                className="secondary-button mt-3"
                disabled={action.busy}
                onClick={() =>
                  void action.run(async () => {
                    await engineeringApi(
                      "/notifications/whatsapp/opt-out",
                      "POST",
                      {},
                    );
                    source.reload();
                  }, "WhatsApp updates stopped.")
                }
              >
                Stop my WhatsApp updates
              </button>
            )}
          </>
        )}
        <Status {...action} />
      </section>
    </>
  );
}
