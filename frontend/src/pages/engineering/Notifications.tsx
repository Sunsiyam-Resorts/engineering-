import { TelegramSettings } from "../../components/engineering/TelegramSettings";
import { WhatsAppSettings } from "../../components/engineering/WhatsAppSettings";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useData } from "../../engineering/useData";
import { useCeremony } from "../../hooks/useCeremony";
import {
  engineeringApi,
  timestampLabel,
  workNumber,
} from "../../engineering/api";
import type { Inbox } from "../../engineering/notifications";
import { LoadState, Empty } from "../../components/engineering/UI";
import { Status } from "../../components/Status";
export default function Notifications() {
  const [unread, setUnread] = useState(false);
  const [page, setPage] = useState(1);
  const source = useData<Inbox>(
    `/notifications?page=${page}${unread ? "&unread=true" : ""}`,
  );
  const action = useCeremony();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") source.reload();
    }, 60000);
    return () => clearInterval(timer);
  }, [source.reload]);
  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">Your task inbox</p>
          <h1>Notifications</h1>
          <p>
            Assignment updates, defect findings and messages for you.{" "}
            {source.data?.unreadCount ?? 0} unread.
          </p>
        </div>
        <button className="secondary-button" onClick={source.reload}>
          Refresh inbox
        </button>
      </div>
      <WhatsAppSettings />
      <TelegramSettings />
      <Status {...action} />
      <section className="panel">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-5">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={unread}
              onChange={(e) => {
                setUnread(e.target.checked);
                setPage(1);
              }}
            />
            Unread only
          </label>
          <p className="text-sm text-slate-500">
            Private to your account · refreshes every minute while open
          </p>
        </div>
        <div className="px-5">
          <LoadState {...source} retry={source.reload} />
        </div>
        {source.data && !source.loading && !source.error && (
          <>
            {!source.data.notifications.length ? (
              <Empty icon="notes" title="Your inbox is clear">
                Task alerts will appear here when work is assigned or updated.
              </Empty>
            ) : (
              <ul className="divide-y divide-slate-100">
                {source.data.notifications.map((n) => (
                  <li
                    key={n.id}
                    className={`p-6 ${n.readAt ? "" : "bg-teal-50/40"}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-teal-800">
                          {n.workOrder ? workNumber(n.workOrder.number) : n.meter?.code} ·{" "}
                          {n.readAt ? "Read" : "Unread"}
                        </p>
                        <h2 className="mt-1 break-words text-lg font-semibold">
                          {n.workOrder?.title ?? n.meter?.name}
                        </h2>
                      </div>
                      <time className="text-sm text-slate-500">
                        {timestampLabel(
                          n.createdAt,
                          source.data!.timeZone,
                          true,
                        )}
                      </time>
                    </div>
                    <p className="mt-3 whitespace-pre-wrap break-words text-sm text-slate-700">
                      {n.message}
                    </p>
                    <p className="mt-2 text-sm text-slate-500">
                      From {n.actor.username}
                      {n.whatsapp
                        ? ` · WhatsApp: ${n.whatsapp.status === "SKIPPED" && n.whatsapp.lastErrorCode === "NOT_CONFIGURED" ? "not configured" : n.whatsapp.status === "ACCEPTED" ? "accepted by provider" : n.whatsapp.status.toLowerCase().replaceAll("_", " ")}`
                        : ""}
                      {n.telegram
                        ? ` · Telegram: ${n.telegram.status === "ACCEPTED" ? "accepted by Telegram" : n.telegram.lastErrorCode === "NOT_CONFIGURED" ? "not configured" : n.telegram.status.toLowerCase()}`
                        : ""}
                      {!n.whatsapp && !n.telegram ? " · In-app only" : ""}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-3">
                      <Link
                        className="secondary-button"
                        to={n.workOrder ? `/work-orders/${n.workOrder.id}` : `/utilities?meter=${n.meter!.id}`}
                      >
                        {n.workOrder ? "Open work order" : "Open meter"}
                      </Link>
                      {!n.readAt && (
                        <button
                          className="secondary-button"
                          disabled={action.busy}
                          onClick={() =>
                            void action.run(async () => {
                              await engineeringApi(
                                `/notifications/${n.id}/read`,
                                "PATCH",
                                {},
                              );
                              source.reload();
                            }, "Notification marked read.")
                          }
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-5 text-sm">
              <p>
                {source.data.total} notifications · Page {page} of{" "}
                {Math.max(1, Math.ceil(source.data.total / source.data.limit))}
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
                  disabled={page * source.data.limit >= source.data.total}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </>
  );
}
