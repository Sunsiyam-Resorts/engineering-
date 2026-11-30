import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useData } from "../../engineering/useData";
import {
  engineeringApi,
  timestampLabel,
  workNumber,
  type WorkOrder,
} from "../../engineering/api";
import { useCeremony } from "../../hooks/useCeremony";
import { Status } from "../../components/Status";
import { LoadState } from "../../components/engineering/UI";
type BotSettings = {
  enabled: boolean;
  hasToken: boolean;
  botUsername: string | null;
  botId: string | null;
  encryptionReady: boolean;
  updatedAt: string | null;
  verifiedAt: string | null;
  source: string;
  worker: {
    state: string;
    errorCode: string | null;
    heartbeatAt: string;
  } | null;
};
export default function TelegramAdministration() {
  const { session } = useAuth();
  return session?.user?.role === "ADMIN" ? (
    <Administration />
  ) : (
    <p role="alert">
      Global administrator access is required for bot configuration.
    </p>
  );
}
function Administration() {
  const source = useData<BotSettings>("/administration/telegram"),
    action = useCeremony(),
    { logout } = useAuth(),
    navigate = useNavigate();
  const [token, setToken] = useState(""),
    [enabled, setEnabled] = useState(true),
    [consent, setConsent] = useState(false);
  const settings = source.data;
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") source.reload();
    }, 3000);
    return () => clearInterval(timer);
  }, [source.reload]);
  useEffect(() => {
    if (settings) {
      setEnabled(settings.enabled || !settings.hasToken);
      setConsent(false);
    }
  }, [settings?.updatedAt]);
  function save(e: FormEvent) {
    e.preventDefault();
    const candidate = token;
    setToken("");
    void action.run(async () => {
      await engineeringApi("/administration/telegram", "PUT", {
        ...(candidate ? { token: candidate } : {}),
        enabled,
        expectedUpdatedAt: settings?.updatedAt ?? null,
      });
      setConsent(false);
      source.reload();
    }, "Bot verified. The token is encrypted and settings are saved.");
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h2 className="text-xl font-semibold">Telegram setup</h2>
          <p>
            Global administrator controls for the department bot and
            notification tests.
          </p>
        </div>
        <Link className="secondary-button" to="/notifications">
          My Telegram connection
        </Link>
      </div>
      <LoadState {...source} retry={source.reload} />
      {settings && !source.error && (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <div className="stat-card">
              <p className="text-sm text-slate-500">Department bot</p>
              <p className="mt-3 break-words font-semibold">
                {settings.botUsername
                  ? "@" + settings.botUsername
                  : "Not configured"}
              </p>
            </div>
            <div className="stat-card">
              <p className="text-sm text-slate-500">Delivery</p>
              <p className="mt-3 font-semibold">
                {settings.enabled ? "Enabled" : "Disabled"}
              </p>
            </div>
            <div className="stat-card">
              <p className="text-sm text-slate-500">Worker health</p>
              <p className="mt-3 font-semibold">
                {settings.worker?.state === "READY"
                  ? "Ready"
                  : settings.worker?.state === "ERROR"
                    ? "Needs attention"
                    : settings.worker?.state === "DISABLED"
                      ? "Waiting for setup"
                      : "Not running / starting"}
              </p>
              {settings.worker?.errorCode && (
                <p className="mt-2 break-words text-xs text-red-700">
                  {settings.worker.errorCode}
                </p>
              )}
            </div>
          </div>
          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>Bot credentials</h2>
                <p>
                  Only global administrators can save or replace the department
                  bot token.
                </p>
              </div>
            </div>
            <form className="space-y-5 p-6" onSubmit={save}>
              <fieldset disabled={action.busy} className="space-y-5">
                {!settings.encryptionReady && (
                  <p
                    role="alert"
                    className="rounded-xl bg-amber-50 p-4 text-sm text-amber-950"
                  >
                    Server encryption is not ready. An operator must configure
                    the private encryption key before a token can be saved. SMS
                    login remains available.
                  </p>
                )}
                <label className="block text-sm font-medium">
                  Telegram bot token
                  <input
                    className="input mt-2"
                    type="password"
                    autoComplete="new-password"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={221}
                    required={!settings.hasToken}
                    value={token}
                    placeholder={
                      settings.hasToken
                        ? "Token stored — leave blank to keep it"
                        : "Paste the token from your existing BotFather bot"
                    }
                    onChange={(e) => setToken(e.target.value)}
                  />
                </label>
                <p className="text-sm text-slate-500">
                  The token is write-only: it is never returned or displayed
                  after saving. It is encrypted on the server. Never paste it
                  into chat. Saving verifies the bot identity and checks for an
                  existing webhook.
                </p>
                <label className="flex items-start gap-3 text-sm">
                  <input
                    className="mt-1 shrink-0"
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => {
                      setEnabled(e.target.checked);
                      setConsent(false);
                    }}
                  />
                  Enable Telegram notifications for staff who have connected and
                  opted in.
                </label>
                <label className="flex items-start gap-3 text-sm">
                  <input
                    className="mt-1 shrink-0"
                    type="checkbox"
                    required
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  I am authorized to use this department bot. Replacing it may
                  require staff to reconnect; disabling it cancels queued
                  Telegram messages.
                </label>
                <div className="flex flex-wrap gap-3">
                  <button
                    className="primary-button"
                    disabled={
                      action.busy || !settings.encryptionReady || !consent
                    }
                  >
                    Verify, encrypt and save
                  </button>
                  {settings.enabled && (
                    <button
                      type="button"
                      className="danger-button"
                      disabled={action.busy || !consent}
                      onClick={() =>
                        void action.run(async () => {
                          await engineeringApi(
                            "/administration/telegram/disable",
                            "POST",
                            { expectedUpdatedAt: settings.updatedAt },
                          );
                          source.reload();
                        }, "Telegram delivery disabled and queued messages cancelled.")
                      }
                    >
                      Disable Telegram delivery
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Credential changes and test sends require an SMS sign-in
                  within the last 15 minutes. Verified:{" "}
                  {timestampLabel(settings.verifiedAt, undefined, true)}.
                </p>
              </fieldset>
              <Status {...action} />
              {action.notice?.kind === "error" &&
                action.notice.text.includes("15 minutes") && (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() =>
                      void action.run(async () => {
                        await logout();
                        navigate(
                          "/login?returnTo=" +
                            encodeURIComponent(
                              "/administration/notifications?channel=telegram",
                            ),
                        );
                      }, "Sign in with your administrator account again using an SMS code.")
                    }
                  >
                    Sign in again with an SMS code
                  </button>
                )}
            </form>
          </section>
          <section className="panel mt-6">
            <div className="panel-heading">
              <div>
                <h2>Test assigned staff and manager</h2>
                <p>
                  Send one clearly labelled Telegram test to each recipient of
                  an existing work order.
                </p>
              </div>
            </div>
            <div className="p-6">
              <p className="mb-4 text-sm text-slate-600">
                Each person signs in with their own phone number and connects their own
                Telegram account from Notifications. Select a job with a
                distinct assigned staff member and task manager. Their private
                chat IDs are never entered here.
              </p>
              <TestSelector
                enabled={settings.enabled}
                workerReady={settings.worker?.state === "READY"}
              />
            </div>
          </section>
        </>
      )}
    </>
  );
}
function TestSelector({
  enabled,
  workerReady,
}: {
  enabled: boolean;
  workerReady: boolean;
}) {
  const [search, setSearch] = useState(""),
    [query, setQuery] = useState(""),
    [id, setId] = useState("");
  const source = useData<{ orders: WorkOrder[] }>(
    `/work-orders?limit=20&search=${encodeURIComponent(query)}`,
  );
  return (
    <>
      <form
        className="mb-4 flex gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(search);
        }}
      >
        <input
          className="input min-w-0"
          aria-label="Find test work order"
          placeholder="Find a work order by number or title"
          value={search}
          maxLength={160}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button className="secondary-button">Find</button>
      </form>
      <LoadState {...source} retry={source.reload} />
      <label className="block text-sm font-medium">
        Work order for notification test
        <select
          className="input mt-2"
          value={id}
          onChange={(e) => setId(e.target.value)}
        >
          <option value="">Choose a work order</option>
          {source.data?.orders.map((job) => (
            <option key={job.id} value={job.id}>
              {workNumber(job.number)} · {job.title}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-2 text-xs text-slate-500">
        Showing up to 20 matches. Search to find another job.
      </p>
      {id && (
        <TestTargets
          key={id}
          id={id}
          enabled={enabled}
          workerReady={workerReady}
        />
      )}
    </>
  );
}
function TestTargets({
  id,
  enabled,
  workerReady,
}: {
  id: string;
  enabled: boolean;
  workerReady: boolean;
}) {
  const source = useData<{
      job: {
        id: string;
        number: number;
        title: string;
        assignedToId: string | null;
        managerId: string | null;
      };
      recipients: {
        id: string;
        name: string;
        kind: string;
        role: string;
        ready: boolean;
      }[];
      ready: boolean;
    }>(`/administration/telegram/targets/${id}`),
    action = useCeremony();
  const [confirmed, setConfirmed] = useState(false),
    [ids, setIds] = useState<string[]>([]);
  return (
    <div className="mt-5">
      <LoadState {...source} retry={source.reload} />
      {source.data && (
        <>
          <div className="space-y-3 rounded-xl border border-slate-200 p-4">
            {source.data.recipients.map((person) => (
              <div
                key={person.id}
                className="flex flex-wrap justify-between gap-2 text-sm"
              >
                <span>
                  {person.kind}: <strong>{person.name}</strong>
                </span>
                <span
                  className={person.ready ? "text-teal-800" : "text-amber-800"}
                >
                  {person.ready
                    ? "Connected and opted in"
                    : "Connection or valid assignment needed"}
                </span>
              </div>
            ))}
            {(!source.data.job.assignedToId ||
              !source.data.job.managerId ||
              source.data.job.assignedToId === source.data.job.managerId) && (
              <p className="text-sm text-amber-900">
                Assign two different people to the staff and manager fields
                first.
              </p>
            )}
            <div className="flex flex-wrap gap-4">
              <Link
                className="text-sm text-teal-800 underline"
                to={`/work-orders/${id}`}
              >
                Open job / update assignments
              </Link>
              <button
                className="text-sm text-teal-800 underline"
                onClick={source.reload}
              >
                Refresh recipient connections
              </button>
            </div>
          </div>
          {!workerReady && (
            <p className="mt-3 text-sm text-amber-900">
              Wait until worker health shows Ready before sending. No test
              messages have been sent.
            </p>
          )}
          <label className="mt-4 flex items-start gap-3 text-sm">
            <input
              className="mt-1 shrink-0"
              type="checkbox"
              checked={confirmed}
              disabled={action.busy}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            Send a real Telegram test to both people shown above. This also
            records a private in-app test notification and does not send
            WhatsApp messages.
          </label>
          <button
            className="primary-button mt-4"
            disabled={
              action.busy ||
              !confirmed ||
              !enabled ||
              !workerReady ||
              !source.data.ready
            }
            onClick={() =>
              void action.run(async () => {
                const result = await engineeringApi<{
                  notificationIds: string[];
                }>("/administration/telegram/test", "POST", {
                  workOrderId: id,
                  confirmed: true,
                });
                setIds(result.notificationIds);
                setConfirmed(false);
              }, "Two Telegram tests queued. Follow their delivery results below.")
            }
          >
            Send test to assigned staff and manager
          </button>
          <Status {...action} />
          {ids.length > 0 && <DeliveryResults ids={ids} />}
        </>
      )}
    </div>
  );
}
function DeliveryResults({ ids }: { ids: string[] }) {
  const source = useData<{
    deliveries: {
      id: string;
      recipient: { username: string; fullName: string };
      telegram: {
        status: string;
        attempts: number;
        lastErrorCode: string | null;
      } | null;
    }[];
  }>(`/administration/telegram/deliveries?ids=${ids.join(",")}`);
  useEffect(() => {
    const timer = setInterval(source.reload, 2000);
    return () => clearInterval(timer);
  }, [source.reload]);
  return (
    <div className="mt-5 rounded-xl bg-slate-50 p-4">
      <h3 className="text-sm font-semibold">Test delivery results</h3>
      <LoadState {...source} retry={source.reload} />
      <ul className="mt-3 space-y-3 text-sm">
        {source.data?.deliveries.map((row) => (
          <li key={row.id}>
            <strong>{row.recipient.fullName || row.recipient.username}</strong>:{" "}
            {row.telegram?.status === "ACCEPTED"
              ? "Accepted by Telegram"
              : (row.telegram?.status.toLowerCase() ?? "Not queued")}
            {row.telegram?.lastErrorCode && ` · ${row.telegram.lastErrorCode}`}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-slate-500">
        Accepted means Telegram accepted the request. Ask each person to confirm
        it appeared in their private chat.
      </p>
    </div>
  );
}
