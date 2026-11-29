import { canCoordinate } from "../../authorization";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useData } from "../../engineering/useData";
import {
  dateLabel,
  timestampLabel,
  workNumber,
  type WorkOrder,
} from "../../engineering/api";
import type { Asset } from "../../engineering/assets";
import { LoadState, Empty, WorkTable } from "../../components/engineering/UI";
type ToolRow = {
  id: string;
  expectedReturnAt: string;
  tool: { id: string; assetTag: string; name: string };
  staff: { username: string };
};
type DeliveryRow = {
  id: string;
  attempts: number;
  lastErrorCode: string;
  updatedAt: string;
  notification: {
    workOrder: { id: string; number: number; title: string };
    recipient: { username: string };
  };
};
const views = [
  ["unassigned", "Unassigned jobs"],
  ["priority", "Urgent / high priority"],
  ["overdue", "Overdue jobs"],
  ["reviews", "Awaiting review"],
  ["blocked", "Waiting / blocked"],
  ["assets", "Out-of-service assets"],
  ["tools", "Overdue tools"],
  ["delivery", "WhatsApp delivery issues"],
  ["telegram", "Telegram delivery issues"],
] as const;
type Data = {
  stats: Record<(typeof views)[number][0], number>;
  records: (WorkOrder | Asset | ToolRow | DeliveryRow)[];
  total: number;
  page: number;
  limit: number;
  today: string;
  timeZone: string;
};
export default function Attention() {
  const { session } = useAuth();
  if (!canCoordinate(session?.user?.role))
    return <p role="alert">Manager access is required.</p>;
  return <Board />;
}
function Board() {
  const [params, setParams] = useSearchParams();
  const view = params.get("view") ?? "unassigned";
  const source = useData<Data>(
    `/attention?view=${encodeURIComponent(view)}&page=${encodeURIComponent(params.get("page") ?? "1")}`,
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Needs attention</h1>
          <p>Assign ownership, remove blockers and verify completed work.</p>
        </div>
        <Link className="secondary-button" to="/my-work?view=reviews">
          My review queue
        </Link>
      </div>
      <LoadState {...source} retry={source.reload} />
      {source.data && !source.error && (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
            {views.map(([key, label]) => (
              <button
                key={key}
                aria-pressed={view === key}
                className={`stat-card text-left ${view === key ? "ring-2 ring-teal-700" : ""}`}
                onClick={() => setParams({ view: key })}
              >
                <span className="text-sm text-slate-500">{label}</span>
                <strong className="mt-3 block text-3xl font-semibold text-teal-900">
                  {source.data!.stats[key]}
                </strong>
              </button>
            ))}
          </div>
          <section className="panel">
            <div className="panel-heading">
              <h2>{views.find(([v]) => v === view)?.[1]}</h2>
              <button className="secondary-button" onClick={source.reload}>
                Refresh
              </button>
            </div>
            {["assets", "tools", "delivery", "telegram"].includes(view) ? (
              <ul className="divide-y divide-slate-100">
                {view === "assets"
                  ? (source.data.records as Asset[]).map((a) => (
                      <li key={a.id} className="p-6">
                        <Link
                          className="font-semibold text-teal-800"
                          to={`/assets/${a.id}`}
                        >
                          {a.assetTag} · {a.name}
                        </Link>
                        <p className="mt-2 text-sm text-slate-500">
                          {a.location} · Open the equipment page to review
                          findings and condition.
                        </p>
                      </li>
                    ))
                  : view === "tools"
                    ? (source.data.records as ToolRow[]).map((i) => (
                        <li key={i.id} className="p-6">
                          <Link
                            className="font-semibold text-teal-800"
                            to={`/tools/${i.tool.id}`}
                          >
                            {i.tool.assetTag} · {i.tool.name}
                          </Link>
                          <p className="mt-2 text-sm text-slate-500">
                            Held by {i.staff.username} · Return due{" "}
                            {dateLabel(i.expectedReturnAt)}
                          </p>
                        </li>
                      ))
                    : (source.data.records as DeliveryRow[]).map((d) => (
                        <li key={d.id} className="p-6">
                          <Link
                            className="font-semibold text-teal-800"
                            to={`/work-orders/${d.notification.workOrder.id}`}
                          >
                            {workNumber(d.notification.workOrder.number)} ·{" "}
                            {d.notification.workOrder.title}
                          </Link>
                          <p className="mt-2 text-sm text-slate-500">
                            For {d.notification.recipient.username} ·{" "}
                            {d.attempts} attempts · {d.lastErrorCode} ·{" "}
                            {timestampLabel(
                              d.updatedAt,
                              source.data!.timeZone,
                              true,
                            )}
                          </p>
                          <p className="mt-2 text-sm">
                            The in-app alert remains available. Review provider
                            configuration before sending a new reminder.
                          </p>
                        </li>
                      ))}
              </ul>
            ) : (
              !!source.data.records.length && (
                <WorkTable
                  orders={source.data.records as WorkOrder[]}
                  today={source.data.today}
                />
              )
            )}
            {!source.data.records.length && (
              <Empty title="Nothing requires action here">
                This queue is clear. Check another attention category.
              </Empty>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-5 text-sm">
              <p>
                {source.data.total} records · Page {source.data.page}
              </p>
              <div className="flex gap-3">
                <button
                  className="secondary-button"
                  disabled={source.data.page === 1}
                  onClick={() =>
                    setParams({ view, page: String(source.data!.page - 1) })
                  }
                >
                  Previous
                </button>
                <button
                  className="secondary-button"
                  disabled={source.data.page * 20 >= source.data.total}
                  onClick={() =>
                    setParams({ view, page: String(source.data!.page + 1) })
                  }
                >
                  Next
                </button>
              </div>
            </div>
          </section>
        </>
      )}
    </>
  );
}
