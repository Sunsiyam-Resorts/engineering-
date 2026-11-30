import { ReminderSchedule } from "../../components/engineering/ReminderSchedule";
import { canCoordinate } from "../../authorization";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useCeremony } from "../../hooks/useCeremony";
import { useData } from "../../engineering/useData";
import {
  engineeringApi,
  dateLabel,
  timestampLabel,
  workNumber,
  type Plan,
  type WorkOrder,
} from "../../engineering/api";
import { Empty, LoadState } from "../../components/engineering/UI";
import { PlanForm } from "../../components/engineering/PlanForm";
import { Icon } from "../../components/engineering/Icon";
import { Status } from "../../components/Status";
export default function Maintenance() {
  const source = useData<{ plans: Plan[]; today: string; timeZone: string; scheduler: {heartbeatAt:string;lastSucceededAt:string|null;lastErrorCode:string|null}|null }>(
    "/maintenance-plans",
  );
  const { session } = useAuth();
  const admin = canCoordinate(session?.user?.role);
  const [form, setForm] = useState<Plan | "new" | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState(
    new URLSearchParams(window.location.search).get("due") === "true"
      ? "due"
      : "active",
  );
  const [params] = useSearchParams();
  const [expanded, setExpanded] = useState<string | null>(params.get("plan"));
  const action = useCeremony();
  const navigate = useNavigate();
  const plans =
    source.data?.plans.filter(
      (plan) =>
        (filter === "all" ||
          (filter === "due"
            ? plan.active &&
              plan.nextDueAt.slice(0, 10) <= (source.data?.today ?? "")
            : filter === "active"
              ? plan.active
              : !plan.active)) &&
        `${plan.title} ${plan.asset}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    ) ?? [];
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Preventive maintenance</h1>
          <p>Schedule recurring checks and track upcoming work.</p>
        </div>
        {admin && (
          <button className="primary-button" onClick={() => setForm("new")}>
            <Icon name="plus" />
            New maintenance plan
          </button>
        )}
      </div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="filter-tabs" aria-label="Maintenance plan filters">
          {["active", "due", "paused", "all"].map((value) => (
            <button
              key={value}
              aria-pressed={filter === value}
              className={filter === value ? "selected" : ""}
              onClick={() => setFilter(value)}
            >
              {value[0]!.toUpperCase() + value.slice(1)}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-80">
          <label className="sr-only" htmlFor="planSearch">
            Search maintenance plans
          </label>
          <span className="absolute left-3 top-3 text-slate-400">
            <Icon name="search" className="h-4 w-4" />
          </span>
          <input
            id="planSearch"
            className="input bg-white pl-9"
            type="search"
            placeholder="Search plans or equipment"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </div>
      <aside className="mb-5 rounded-xl border border-teal-100 bg-teal-50 p-4 text-sm text-teal-900">
        Active plans automatically create a work order when due and use the plan’s default technician. Jobs without an available default technician go to the unassigned queue. Pausing a plan stops automatic creation.
        {source.data && (!source.data.scheduler || Date.now()-new Date(source.data.scheduler.heartbeatAt).getTime()>180000 || source.data.scheduler.lastErrorCode) &&
          <p role="status" className="mt-2 text-amber-900">The scheduler has not reported a recent successful cycle. Ask your administrator to check the scheduler worker.</p>}
      </aside>
      {admin && <ReminderSchedule />}
      <Status {...action} />
      <LoadState {...source} retry={source.reload} />
      {source.data &&
        !source.loading &&
        !source.error &&
        (plans.length ? (
          <div className="grid items-start gap-5 xl:grid-cols-2">
            {plans.map((plan) => {
              const due =
                plan.active &&
                plan.nextDueAt.slice(0, 10) <= source.data!.today;
              return (
                <article
                  key={plan.id}
                  className={`panel ${expanded === plan.id ? "ring-2 ring-teal-600/20" : ""}`}
                >
                  <div className="p-6">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-start gap-3">
                        <span className="rounded-xl bg-teal-50 p-3 text-teal-700">
                          <Icon name="maintenance" />
                        </span>
                        <div>
                          <h2 className="text-lg font-semibold tracking-tight">
                            {plan.title}
                          </h2>
                          <p className="mt-1 text-sm text-slate-500">
                            {plan.asset}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`status-pill ${!plan.active ? "status-cancelled" : due ? "status-due" : "status-open"}`}
                      >
                        {!plan.active ? "Paused" : due ? "Due" : "Scheduled"}
                      </span>
                    </div>
                    {plan.description && (
                      <p className="mt-5 whitespace-pre-wrap text-sm leading-relaxed text-slate-500">
                        {plan.description}
                      </p>
                    )}
                    <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 text-sm sm:grid-cols-3">
                      <div>
                        <dt className="text-xs text-slate-400">
                          Repeat interval
                        </dt>
                        <dd className="mt-1.5 font-medium">
                          Every {plan.intervalDays} day
                          {plan.intervalDays === 1 ? "" : "s"}
                        </dd>
                      </div>
                      <div><dt className="text-xs text-slate-400">Default technician</dt><dd className="mt-1.5 font-medium">{plan.defaultTechnician?.fullName || plan.defaultTechnician?.username || "Unassigned"}</dd></div>
                      <div>
                        <dt className="text-xs text-slate-400">Next due</dt>
                        <dd
                          className={`mt-1.5 font-medium ${due ? "text-amber-700" : ""}`}
                        >
                          {dateLabel(plan.nextDueAt)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-400">
                          Last completed
                        </dt>
                        <dd className="mt-1.5 font-medium">
                          {plan.lastCompletedAt
                            ? timestampLabel(
                                plan.lastCompletedAt,
                                source.data?.timeZone,
                              )
                            : "Not completed yet"}
                        </dd>
                      </div>
                    </dl>
                    <button
                      aria-expanded={expanded === plan.id}
                      className="mt-6 flex w-full items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-sm font-medium text-slate-600"
                      onClick={() =>
                        setExpanded(expanded === plan.id ? null : plan.id)
                      }
                    >
                      <span>{plan.items?.length ?? 0} checklist items</span>
                      <Icon
                        name="chevron"
                        className={`h-4 w-4 transition-transform ${expanded === plan.id ? "rotate-90" : ""}`}
                      />
                    </button>
                    {expanded === plan.id && (
                      <ol className="mt-3 divide-y divide-slate-100">
                        {plan.items?.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-start gap-3 px-1 py-3 text-sm"
                          >
                            <Icon
                              name="check"
                              className="mt-0.5 h-4 w-4 shrink-0 text-teal-600"
                            />
                            <div>
                              <span>{item.label}</span>
                              <span className="ml-2 text-xs text-slate-400">
                                {item.required ? "Required" : "Optional"}
                              </span>
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-4">
                    {plan.workOrders[0] ? (
                      <Link
                        className="primary-button text-sm"
                        to={`/work-orders/${plan.workOrders[0].id}`}
                      >
                        Open {workNumber(plan.workOrders[0].number)}
                      </Link>
                    ) : (
                      <button
                        className="primary-button text-sm"
                        disabled={!plan.active || action.busy}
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
                    <div className="flex items-center gap-2">
                      <Link
                        className="text-sm font-medium text-teal-700 hover:underline"
                        to={`/work-orders?planId=${plan.id}`}
                      >
                        History
                      </Link>
                      {admin && (
                        <div className="flex gap-1">
                          <button
                            className="icon-button"
                            aria-label={`Edit ${plan.title}`}
                            title="Edit plan"
                            disabled={action.busy}
                            onClick={() => setForm(plan)}
                          >
                            <Icon name="edit" className="h-4 w-4" />
                          </button>
                          <button
                            className="icon-button"
                            aria-label={`${plan.active ? "Pause" : "Resume"} ${plan.title}`}
                            title={plan.active ? "Pause plan" : "Resume plan"}
                            disabled={action.busy}
                            onClick={() =>
                              void action.run(
                                async () => {
                                  await engineeringApi(
                                    `/maintenance-plans/${plan.id}`,
                                    "PATCH",
                                    {
                                      active: !plan.active,
                                      expectedUpdatedAt: plan.updatedAt,
                                    },
                                  );
                                  source.reload();
                                },
                                plan.active
                                  ? "Plan paused. Existing work orders remain available."
                                  : "Plan resumed.",
                              )
                            }
                          >
                            <Icon
                              name={plan.active ? "pause" : "play"}
                              className="h-4 w-4"
                            />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <section className="panel">
            <Empty
              icon="maintenance"
              title={
                search
                  ? "No plans match your search"
                  : filter === "paused"
                    ? "No paused plans"
                    : filter === "due"
                      ? "Maintenance is up to date"
                      : "Build your maintenance routine"
              }
              action={
                admin && !search && filter !== "paused" && filter !== "due" ? (
                  <button
                    className="primary-button"
                    onClick={() => setForm("new")}
                  >
                    Create a maintenance plan
                  </button>
                ) : undefined
              }
            >
              {search
                ? "Try a different plan name or equipment reference."
                : "Create a plan with a repeat interval and a checklist. Each run becomes a trackable work order."}
            </Empty>
          </section>
        ))}
      {form && (
        <PlanForm
          plan={form === "new" ? undefined : form}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            source.reload();
          }}
        />
      )}
    </>
  );
}
