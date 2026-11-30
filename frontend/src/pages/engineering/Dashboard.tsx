import { canCoordinate } from "../../authorization";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useData } from "../../engineering/useData";
import {
  engineeringApi,
  dateLabel,
  statuses,
  workNumber,
  type DashboardData,
  type WorkOrder,
  type WorkStatus,
} from "../../engineering/api";
import { useAuth } from "../../hooks/useAuth";
import { useCeremony } from "../../hooks/useCeremony";
import { Icon } from "../../components/engineering/Icon";
import { Empty, LoadState, WorkTable } from "../../components/engineering/UI";
import { WorkOrderForm } from "../../components/engineering/WorkOrderForm";
import { Status } from "../../components/Status";
const activity: Record<string, string> = {
  utility_meter_registered: "registered a utility meter",
  utility_meter_updated: "updated a utility meter",
  utility_reading_recorded: "recorded a generator / water reading",
  utility_reading_corrected: "corrected a generator / water reading",
  defect_follow_up_created: "created corrective work",
  defect_follow_up_linked: "linked a defect follow-up",
  work_order_notification_sent: "sent a task notification",
  work_order_returned: "returned a job for correction",
  work_order_closed: "verified and closed a job",
  work_order_waiting: "put a job on hold",
  asset_condition_changed: "assessed equipment condition",
  asset_registered: "registered an asset",
  asset_updated: "updated an asset",
  work_order_supervisor_signed: "verified completed work",
  work_order_management_signed: "approved completed work",
  tool_registered: "registered a tool",
  tool_updated: "updated a tool",
  tool_issued: "issued a tool",
  tool_returned: "recorded a tool return",
  work_order_created: "created a work order",
  work_order_updated: "updated a work order",
  work_order_in_progress: "started a work order",
  work_order_completed: "completed a work order",
  work_order_cancelled: "cancelled a work order",
  work_order_checklist_updated: "updated a checklist",
  work_order_note_added: "added a work note",
  maintenance_plan_created: "created a maintenance plan",
  maintenance_plan_updated: "updated a maintenance plan",
};
export default function Dashboard() {
  const source = useData<DashboardData>("/dashboard");
  const { session } = useAuth();
  const [create, setCreate] = useState(false);
  const navigate = useNavigate();
  const action = useCeremony();
  const data = source.data;
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Overview</h1>
          <p>Your department at a glance.</p>
        </div>
        <div className="flex flex-wrap gap-3">
        {canCoordinate(session?.user?.role) && (
          <Link className="secondary-button" to="/attention">
            <Icon name="alert" className="h-4 w-4" />Needs attention
          </Link>
        )}
        <button className="primary-button" onClick={() => setCreate(true)}>
          <Icon name="plus" />
          New work order
        </button>
        </div>
      </div>
      <LoadState {...source} retry={source.reload} />
      {data && !source.error && !source.loading && (
        <>
          <div className="mb-7 grid grid-cols-2 gap-4 xl:grid-cols-4">
            {[
              {
                label: "Active jobs",
                value: data.stats.active,
                icon: "work",
                tone: "teal",
                link: "/work-orders?active=true",
              },
              {
                label: "Overdue jobs",
                value: data.stats.overdue,
                icon: "clock",
                tone: "red",
                link: "/work-orders?overdue=true",
              },
              {
                label: "Maintenance due",
                value: data.stats.dueMaintenance,
                icon: "calendar",
                tone: "amber",
                link: "/maintenance?due=true",
              },
              {
                label: "Submitted / closed",
                value: data.stats.completed,
                icon: "check",
                tone: "blue",
                link: "/work-orders?status=COMPLETED",
              },
            ].map((stat) => (
              <Link to={stat.link} key={stat.label} className="stat-card">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-slate-500">
                    {stat.label}
                  </span>
                  <span
                    className={`stat-icon hidden sm:grid stat-${stat.tone}`}
                  >
                    <Icon name={stat.icon} />
                  </span>
                </div>
                <strong className="mt-4 block text-4xl font-semibold tracking-tight text-slate-800">
                  {stat.value}
                </strong>
              </Link>
            ))}
          </div>
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.8fr)_minmax(300px,1fr)]">
            <section className="panel min-w-0">
              <div className="panel-heading">
                <div>
                  <h2>Work requiring attention</h2>
                </div>
                <Link
                  className="text-sm font-semibold text-teal-700 hover:underline"
                  to="/work-orders"
                >
                  View all
                </Link>
              </div>
              {data.orders.length ? (
                <WorkTable orders={data.orders} today={data.today} compact />
              ) : (
                <Empty
                  title="No active jobs"
                  action={
                    <button
                      className="primary-button"
                      onClick={() => setCreate(true)}
                    >
                      <Icon name="plus" />
                      Create a work order
                    </button>
                  }
                >
                  Create a work order when something needs attention.
                </Empty>
              )}
            </section>
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Work order status</h2>
                </div>
                <Icon name="work" className="h-5 w-5 text-slate-400" />
              </div>
              <div className="px-6 pb-6">
                {data.distribution.some((row) => row.count > 0) ? (
                  <div className="space-y-5">
                    {(
                      [
                        "OPEN",
                        "IN_PROGRESS",
                        "WAITING",
                        "COMPLETED",
                        "CANCELLED",
                      ] as WorkStatus[]
                    ).map((status) => {
                      const value =
                        data.distribution.find((row) => row.status === status)
                          ?.count ?? 0;
                      const total = data.distribution.reduce(
                        (sum, row) => sum + row.count,
                        0,
                      );
                      return (
                        <div key={status}>
                          <div className="mb-2 flex justify-between text-sm">
                            <span className="text-slate-500">
                              {status === "COMPLETED"
                                ? "Submitted / closed"
                                : statuses[status]}
                            </span>
                            <span className="font-semibold">{value}</span>
                          </div>
                          <progress
                            className={`workload-progress bar-${status.toLowerCase()}`}
                            value={value}
                            max={Math.max(total, 1)}
                            aria-label={
                              status === "COMPLETED"
                                ? "Submitted / closed"
                                : statuses[status]
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="py-8 text-center text-sm text-slate-400">
                    Status totals will appear after your first work order.
                  </p>
                )}
              </div>
            </section>
            <section className="panel min-w-0">
              <div className="panel-heading">
                <div>
                  <h2>Preventive maintenance</h2>
                  <p>Upcoming checks and routines.</p>
                </div>
                <Link
                  className="text-sm font-semibold text-teal-700 hover:underline"
                  to="/maintenance"
                >
                  View plans
                </Link>
              </div>
              {data.plans.length ? (
                <div className="divide-y divide-slate-100">
                  {data.plans.map((plan) => (
                    <div
                      key={plan.id}
                      className="flex flex-wrap items-center justify-between gap-4 px-6 py-5"
                    >
                      <div className="flex items-start gap-3">
                        <span className="mt-1 rounded-lg bg-teal-50 p-2 text-teal-700">
                          <Icon name="maintenance" />
                        </span>
                        <div>
                          <Link
                            className="font-medium hover:text-teal-700"
                            to={`/maintenance?plan=${plan.id}`}
                          >
                            {plan.title}
                          </Link>
                          <p className="mt-1 text-sm text-slate-500">
                            {plan.asset} · {plan._count.items ?? 0} checks
                          </p>
                          <p
                            className={`mt-2 text-xs ${plan.nextDueAt.slice(0, 10) <= data.today ? "font-medium text-amber-700" : "text-slate-400"}`}
                          >
                            {plan.nextDueAt.slice(0, 10) <= data.today
                              ? "Due "
                              : "Next due "}
                            {dateLabel(plan.nextDueAt)}
                          </p>
                        </div>
                      </div>
                      {plan.workOrders[0] ? (
                        <Link
                          className="secondary-button text-sm"
                          to={`/work-orders/${plan.workOrders[0].id}`}
                        >
                          {workNumber(plan.workOrders[0].number)}
                        </Link>
                      ) : (
                        <button
                          className="secondary-button text-sm"
                          disabled={action.busy}
                          onClick={() =>
                            void action.run(async () => {
                              const order = await engineeringApi<WorkOrder>(
                                `/maintenance-plans/${plan.id}/work-orders`,
                                "POST",
                                {},
                              );
                              navigate(`/work-orders/${order.id}`);
                            }, "Work order created.")
                          }
                        >
                          Create work order
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <Empty
                  icon="maintenance"
                  title="No maintenance plans"
                  action={
                    canCoordinate(session?.user?.role) ? (
                      <Link className="secondary-button" to="/maintenance">
                        Create your first plan
                      </Link>
                    ) : undefined
                  }
                >
                  Add a plan to schedule recurring checks.
                </Empty>
              )}
              <div className="px-6 pb-3">
                <Status {...action} />
              </div>
            </section>
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <h2>Recent activity</h2>
                </div>
                <Icon name="clock" className="h-5 w-5 text-slate-400" />
              </div>
              {data.recent.length ? (
                <ul className="space-y-5 px-6 pb-6">
                  {data.recent.map((row) => (
                    <li key={row.id} className="flex gap-3">
                      <span className="avatar-small mt-0.5 shrink-0">
                        {row.actor.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0 text-sm">
                        <p className="leading-relaxed">
                          <strong className="font-medium">{row.actor}</strong>{" "}
                          <span className="text-slate-500">
                            {activity[row.event] ?? "updated a record"}
                          </span>
                        </p>
                        <Link
                          className="mt-1 block truncate font-medium text-teal-700 hover:underline"
                          to={
                            row.entityType === "asset"
                              ? "/assets"
                              : row.entityType === "tool"
                                ? `/tools/${row.entityId}`
                                : row.entityType === "work_order"
                                  ? `/work-orders/${row.entityId}`
                                  : `/maintenance?plan=${row.entityId}`
                          }
                        >
                          {row.reason ?? "View record"}
                        </Link>
                        <time className="mt-1 block text-xs text-slate-400">
                          {new Date(row.createdAt).toLocaleString("en-GB", {
                            timeZone: data.timeZone,
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </time>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty icon="clock" title="No recent activity">
                  Work updates will appear here.
                </Empty>
              )}
            </section>
          </div>
        </>
      )}
      {create && (
        <WorkOrderForm
          onClose={() => setCreate(false)}
          onSaved={(order) => {
            setCreate(false);
            navigate(`/work-orders/${order.id}`);
          }}
        />
      )}
    </>
  );
}
