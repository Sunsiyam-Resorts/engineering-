import { useEffect, useState } from "react";
import { useData } from "../../engineering/useData";
import { engineeringApi, timestampLabel } from "../../engineering/api";
import { useCeremony } from "../../hooks/useCeremony";
import { LoadState } from "./UI";
import { Status } from "../Status";
type Settings = {
  configured: boolean;
  botUsername: string | null;
  connected: boolean;
  optedIn: boolean;
  username: string | null;
  maskedChat: string | null;
  pending: {
    id: string;
    expiresAt: string;
    received: boolean;
    username: string | null;
    maskedChat: string | null;
  } | null;
};
export function TelegramSettings() {
  const source = useData<Settings>("/notifications/telegram/settings"),
    action = useCeremony();
  const [consent, setConsent] = useState(false),
    [recognized, setRecognized] = useState(false),
    [link, setLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [expired, setExpired] = useState(false);
  const pending = source.data?.pending;
  useEffect(() => {
    if (!link) return;
    const timer = window.setTimeout(
      () => {
        setLink(null);
        setExpired(true);
        source.reload();
      },
      Math.max(0, new Date(link.expiresAt).getTime() - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [link, source.reload]);
  useEffect(() => {
    if (!pending && !link) return;
    const refresh = () => {
      if (document.visibilityState === "visible") source.reload();
    };
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [pending?.id, !!link, source.reload]);
  useEffect(() => {
    setRecognized(false);
  }, [pending?.id, pending?.maskedChat]);
  return (
    <section className="panel mb-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Telegram notifications</h2>
        <button
          className="secondary-button"
          disabled={source.loading || action.busy}
          onClick={source.reload}
        >
          Refresh Telegram status
        </button>
      </div>
      <LoadState {...source} retry={source.reload} />
      {source.data && (
        <>
          <p className="mt-3 text-sm text-slate-600">
            {source.data.configured
              ? `Department bot: @${source.data.botUsername}`
              : "Your administrator needs to enable the department Telegram bot before you can connect. In-app alerts remain enabled."}
          </p>
          <p className="mt-2 text-sm text-slate-600">
            {source.data.optedIn
              ? `Your Telegram: connected ${source.data.username ? "@" + source.data.username : source.data.maskedChat}`
              : "Your Telegram: not enabled"}
          </p>
          {source.data.configured && (
            <div className="mt-5 space-y-4">
              {!pending?.received && (
                <>
                  <label className="flex items-start gap-3 text-sm">
                    <input
                      className="mt-1 shrink-0"
                      type="checkbox"
                      checked={consent}
                      disabled={action.busy}
                      onChange={(e) => setConsent(e.target.checked)}
                    />
                    I want to receive task updates in my own private Telegram
                    chat.
                  </label>
                  <button
                    className="secondary-button"
                    disabled={action.busy || !consent}
                    onClick={() =>
                      void action.run(async () => {
                        setExpired(false);
                        setLink(
                          await engineeringApi(
                            "/notifications/telegram/link",
                            "POST",
                            { consent: true },
                          ),
                        );
                        source.reload();
                      }, "Connection link created. Open Telegram, press Start, then return here to confirm.")
                    }
                  >
                    {pending || source.data.optedIn
                      ? "Create a new connection link"
                      : "Connect Telegram"}
                  </button>
                </>
              )}
              {link &&
                new Date(link.expiresAt) > new Date() &&
                !pending?.received && (
                  <div className="rounded-xl bg-teal-50 p-4 text-sm text-teal-950">
                    <a
                      className="primary-button"
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open Telegram
                    </a>
                    <p className="mt-3">
                      Press Start in the bot’s private chat, then return to this
                      page. The link expires at{" "}
                      {timestampLabel(link.expiresAt, undefined, true)}. Keep it
                      private.
                    </p>
                  </div>
                )}
              {pending && !pending.received && (
                <p className="text-sm text-slate-500">
                  Waiting for the bot’s Start message. This page checks every
                  few seconds. If you reloaded and lost the link, create a new
                  one.
                </p>
              )}
              {pending?.received && (
                <div className="space-y-4 rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-950">
                  <p>
                    Telegram responded from{" "}
                    {pending.username
                      ? "@" + pending.username
                      : "a private account"}{" "}
                    · chat {pending.maskedChat}.
                  </p>
                  <label className="flex items-start gap-3">
                    <input
                      className="mt-1 shrink-0"
                      type="checkbox"
                      checked={recognized}
                      disabled={action.busy}
                      onChange={(e) => setRecognized(e.target.checked)}
                    />
                    I recognize this as my Telegram account and agree to receive
                    task updates there.
                  </label>
                  <button
                    className="primary-button"
                    disabled={!recognized || action.busy}
                    onClick={() =>
                      void action.run(async () => {
                        await engineeringApi(
                          "/notifications/telegram/confirm",
                          "POST",
                          { linkId: pending.id, consent: true },
                        );
                        setLink(null);
                        setConsent(false);
                        source.reload();
                      }, "Telegram connected. Future task notifications will also appear in your private chat.")
                    }
                  >
                    Confirm Telegram connection
                  </button>
                </div>
              )}
              <p className="text-xs text-slate-500">
                Telegram sends notifications only. Sign-in and work approvals
                still require SMS sign-in and your department role.
              </p>
            </div>
          )}
          {(source.data.optedIn || pending || link) && (
            <button
              className="secondary-button mt-4"
              disabled={action.busy}
              onClick={() =>
                void action.run(async () => {
                  await engineeringApi(
                    "/notifications/telegram/disconnect",
                    "POST",
                    {},
                  );
                  setLink(null);
                  setConsent(false);
                  source.reload();
                }, "Telegram updates stopped. In-app alerts remain enabled.")
              }
            >
              {source.data.optedIn
                ? "Stop my Telegram updates"
                : "Cancel Telegram connection"}
            </button>
          )}
        </>
      )}
      {expired && (
        <p className="mt-3 text-sm text-amber-900">
          The connection link expired. Create a new one to continue.
        </p>
      )}
      <Status {...action} />
    </section>
  );
}
