import { canCoordinate } from "../../authorization";
import { useState } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useData } from "../../engineering/useData";
import {
  engineeringApi,
  dateLabel,
  type WorkOrder,
  type Plan,
} from "../../engineering/api";
import { useCeremony } from "../../hooks/useCeremony";
import { WorkTable, LoadState, Empty } from "../../components/engineering/UI";
import { WorkOrderForm } from "../../components/engineering/WorkOrderForm";
import { Status } from "../../components/Status";
import { Icon } from "../../components/engineering/Icon";
type MyData = {
  today: string;
  timeZone: string;
  orders: WorkOrder[];
  total: number;
  page: number;
  limit: number;
  stats: Record<
    | "active"
    | "dueToday"
    | "overdue"
    | "waiting"
    | "submitted"
    | "reviews"
    | "tools"
    | "unread",
    number
  >;
  tools: {
    id: string;
    expectedReturnAt: string | null;
    tool: { id: string; name: string; assetTag: string };
  }[];
  plans: Plan[];
};
export default function MyWork() {
  const { session } = useAuth();
  const [params, setParams] = useSearchParams(),
    navigate = useNavigate();
  const view = params.get("view") ?? "active",
    page = params.get("page") ?? "1";
  const source = useData<MyData>(
      `/my-work?view=${encodeURIComponent(view)}&page=${encodeURIComponent(page)}`,
    ),
    action = useCeremony();
  const [create, setCreate] = useState(false);
  const tabs = [
    ["active", "My active jobs"],
    ["today", "Due today"],
    ["overdue", "Overdue"],
    ["waiting", "Blocked / follow-ups"],
    ["submitted", "My submissions"],
    ...(canCoordinate(session?.user?.role)
      ? [["reviews", "My review queue"]]
      : []),
  ];
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>My Work</h1>
          <p>Your jobs, priorities and reviews.</p>
        </div>
        <button className="primary-button" onClick={() => setCreate(true)}>
          <Icon name="plus" />
          Report an issue
        </button>
      </div>
      <LoadState {...source} retry={source.reload} />
      <Status {...action} />
      {source.data && !source.error && (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[
              ["Due today", source.data.stats.dueToday, "today"],
              ["Overdue", source.data.stats.overdue, "overdue"],
              ["Waiting / blocked", source.data.stats.waiting, "waiting"],
              [
                canCoordinate(session?.user?.role)
                  ? "Reviews for me"
                  : "Awaiting review",
                canCoordinate(session?.user?.role)
                  ? source.data.stats.reviews
                  : source.data.stats.submitted,
                canCoordinate(session?.user?.role) ? "reviews" : "submitted",
              ],
            ].map(([label, count, v]) => (
              <button
                key={String(v)}
                className="stat-card text-left"
                onClick={() => setParams({ view: String(v) })}
              >
                <span className="text-sm text-slate-500">{label}</span>
                <strong className="mt-3 block text-3xl font-semibold text-teal-900">
                  {count}
                </strong>
              </button>
            ))}
          </div>
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
            <section className="panel min-w-0">
              <div
                className="flex flex-wrap gap-2 border-b border-slate-100 p-4"
                aria-label="My Work filters"
              >
                {tabs.map(([v, label]) => (
                  <button
                    key={v}
                    aria-pressed={view === v}
                    className={
                      view === v
                        ? "primary-button text-sm"
                        : "secondary-button text-sm"
                    }
                    onClick={() => setParams({ view: v! })}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {view === "waiting" && (
                <p className="px-5 pt-4 text-sm text-slate-600">
                  Blocked jobs assigned to you, plus blockers you are
                  responsible for following up. Earliest follow-up dates appear
                  first.
                </p>
              )}
              {!source.loading &&
                (source.data.orders.length ? (
                  <WorkTable
                    orders={source.data.orders}
                    today={source.data.today}
                    compact={view !== "reviews"}
                  />
                ) : (
                  <Empty title="Nothing in this queue">
                    Try another view or report an issue to create work.
                  </Empty>
                ))}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-5 text-sm">
                <p>
                  {source.data.total} jobs · Page {source.data.page} of{" "}
                  {Math.max(1, Math.ceil(source.data.total / 20))}
                </p>
                <div className="flex gap-2">
                  <button
                    className="secondary-button"
                    disabled={source.data.page === 1 || source.loading}
                    onClick={() =>
                      setParams({ view, page: String(source.data!.page - 1) })
                    }
                  >
                    Previous
                  </button>
                  <button
                    className="secondary-button"
                    disabled={
                      source.data.page * 20 >= source.data.total ||
                      source.loading
                    }
                    onClick={() =>
                      setParams({ view, page: String(source.data!.page + 1) })
                    }
                  >
                    Next
                  </button>
                </div>
              </div>
            </section>
            <aside className="space-y-6">
              <section className="panel p-5">
                <h2 className="font-semibold">
                  My tools · {source.data.stats.tools}
                </h2>
                {source.data.tools.length ? (
                  <ul className="mt-4 space-y-4">
                    {source.data.tools.map((i) => (
                      <li key={i.id}>
                        <Link
                          className="text-sm font-medium text-teal-800 hover:underline"
                          to={`/tools/${i.tool.id}`}
                        >
                          {i.tool.assetTag} · {i.tool.name}
                        </Link>
                        <p className="mt-1 text-sm text-slate-500">
                          {i.expectedReturnAt
                            ? `Return due ${dateLabel(i.expectedReturnAt)}`
                            : "No return date set"}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-sm text-slate-500">
                    No tools currently issued to you.
                  </p>
                )}
                <Link
                  className="mt-4 block text-sm font-medium text-teal-800"
                  to="/tools?issuedTo=me"
                >
                  View all my tools
                </Link>
              </section>
              <Link className="panel block p-5" to="/notifications">
                <h2 className="font-semibold">My notifications</h2>
                <p className="mt-2 text-sm text-slate-500">
                  {source.data.stats.unread} unread · Open your inbox
                </p>
              </Link>
              <section className="panel p-5">
                <h2 className="font-semibold">Department maintenance due</h2>
                <p className="mt-2 text-sm text-slate-500">
                  Shared plans; these are not personal assignments until a run
                  is created.
                </p>
                <ul className="mt-4 space-y-4">
                  {source.data.plans.map((p) => (
                    <li key={p.id}>
                      <Link
                        className="text-sm font-medium text-teal-800"
                        to={`/maintenance?plan=${p.id}`}
                      >
                        {p.title}
                      </Link>
                      <p className="mt-1 text-sm text-slate-500">
                        {p.asset} · {dateLabel(p.nextDueAt)}
                      </p>
                      {!p.workOrders.length && (
                        <button
                          className="secondary-button mt-2 text-sm"
                          disabled={action.busy}
                          onClick={() =>
                            void action.run(async () => {
                              const job = await engineeringApi<WorkOrder>(
                                `/maintenance-plans/${p.id}/work-orders`,
                                "POST",
                                {},
                              );
                              navigate(`/work-orders/${job.id}`);
                            }, "Inspection created.")
                          }
                        >
                          Start my inspection
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                <Link
                  className="mt-4 block text-sm font-medium text-teal-800"
                  to="/maintenance?due=true"
                >
                  View maintenance due
                </Link>
              </section>
            </aside>
          </div>
        </>
      )}
      {create && (
        <WorkOrderForm
          onClose={() => setCreate(false)}
          onSaved={(o) => navigate(`/work-orders/${o.id}`)}
        />
      )}
    </>
  );
}
