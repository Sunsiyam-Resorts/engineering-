import { AssetQR } from "../../components/engineering/AssetQR";
import { useState, type FormEvent } from "react";
import {
  Link,
  useParams,
  useSearchParams,
  useNavigate,
} from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useCeremony } from "../../hooks/useCeremony";
import { useData } from "../../engineering/useData";
import {
  engineeringApi,
  dateLabel,
  timestampLabel,
  workNumber,
  type WorkOrder,
  type Plan,
} from "../../engineering/api";
import {
  conditionLabels,
  type Asset,
  type AssetCondition,
} from "../../engineering/assets";
import { AssetForm } from "./Assets";
import { WorkOrderForm } from "../../components/engineering/WorkOrderForm";
import { PlanForm } from "../../components/engineering/PlanForm";
import {
  Dialog,
  Empty,
  LoadState,
  WorkTable,
} from "../../components/engineering/UI";
import { Status } from "../../components/Status";
type Defect = {
  id: string;
  label: string;
  note: string;
  workOrder: { id: string; number: number; title: string };
  resolution?: string;
  followUps: {
    id: string;
    number: number;
    title: string;
    status: string;
    closedAt: string | null;
  }[];
};
type Reading = {
  id: string;
  label: string;
  reading: number;
  readingUnit: string;
  result: string;
  checkedAt: string;
  checkedBy: { username: string } | null;
  workOrder: { id: string; number: number };
};
type Change = {
  id: string;
  from: AssetCondition;
  to: AssetCondition;
  reason: string;
  createdAt: string;
  actor: { username: string };
};
type Activity = {
  id: string;
  event: string;
  reason: string | null;
  createdAt: string;
  entityType: string;
  entityId: string;
  actor: string | null;
};
type Data = {
  asset: Asset;
  stats: { jobs: number; pending: number; due: number; defects: number };
  records: (WorkOrder | Plan | Defect | Reading | Change | Activity)[];
  total: number;
  page: number;
  limit: number;
  view: string;
  today: string;
  timeZone: string;
};
function ConditionForm({
  asset,
  onClose,
  onSaved,
}: {
  asset: Asset;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [condition, setCondition] = useState<AssetCondition>(asset.condition),
    [reason, setReason] = useState(""),
    action = useCeremony();
  function submit(e: FormEvent) {
    e.preventDefault();
    void action.run(async () => {
      await engineeringApi(`/assets/${asset.id}/condition`, "POST", {
        condition,
        reason,
        expectedUpdatedAt: asset.updatedAt,
      });
      onSaved();
    }, "Equipment condition updated.");
  }
  return (
    <Dialog
      title="Record equipment condition"
      busy={action.busy}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <label className="label" htmlFor="equipmentCondition">
          Assessed condition
        </label>
        <select
          id="equipmentCondition"
          className="input"
          disabled={action.busy}
          value={condition}
          onChange={(e) => setCondition(e.target.value as AssetCondition)}
        >
          {Object.entries(conditionLabels).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <label className="label mt-4" htmlFor="conditionReason">
          Assessment / reason
        </label>
        <textarea
          id="conditionReason"
          className="input min-h-24"
          required
          maxLength={2000}
          disabled={action.busy}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <p className="my-3 text-sm text-slate-500">
          Record your assessment of the physical equipment. Closing a job never
          changes this condition automatically.
        </p>
        <Status {...action} />
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            className="secondary-button"
            disabled={action.busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="primary-button"
            disabled={action.busy || condition === asset.condition}
          >
            Save condition assessment
          </button>
        </div>
      </form>
    </Dialog>
  );
}
export default function AssetDetail() {
  const { id } = useParams(),
    [params, setParams] = useSearchParams(),
    navigate = useNavigate(),
    { session } = useAuth();
  const view = params.get("view") ?? "overview";
  const source = useData<Data>(
    `/assets/${id}?view=${encodeURIComponent(view)}&page=${encodeURIComponent(params.get("page") ?? "1")}&focus=${encodeURIComponent(params.get("focus") ?? "all")}`,
  );
  const [form, setForm] = useState<
    "edit" | "condition" | "work" | "plan" | "qr" | null
  >(null);
  const action = useCeremony();
  const data = source.data,
    asset = data?.asset,
    admin = session?.user?.role === "ADMIN";
  const tabs = [
    ["overview", "Overview"],
    ["work", "Work orders"],
    ["plans", "Maintenance"],
    ["defects", "Defects"],
    ["readings", "Inspection readings"],
    ["condition", "Condition history"],
    ["activity", "Activity"],
  ];
  return (
    <>
      <Link
        className="mb-5 inline-block text-sm font-medium text-teal-800"
        to="/assets"
      >
        Back to asset register
      </Link>
      <LoadState {...source} retry={source.reload} />
      <Status {...action} />
      {asset && data && !source.error && (
        <>
          <div className="page-heading">
            <div>
              <p className="eyebrow">{asset.assetTag}</p>
              <h1>{asset.name}</h1>
              <p>
                {[asset.location, asset.department]
                  .filter(Boolean)
                  .join(" · ") || "Location not recorded"}
              </p>
              <p className="mt-2 text-sm font-semibold">
                {conditionLabels[asset.condition]} ·{" "}
                {asset.active
                  ? "Active register entry"
                  : "Inactive register entry"}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link className="secondary-button" to={`/utilities?assetId=${asset.id}`}>Generator / water readings</Link>
              {asset.active && (
                <button
                  className="primary-button"
                  onClick={() => setForm("work")}
                >
                  Report issue / create job
                </button>
              )}
              <button
                className="secondary-button"
                onClick={() => setForm("qr")}
              >
                QR label
              </button>
              {admin && (
                <>
                  <button
                    className="secondary-button"
                    onClick={() => setForm("condition")}
                  >
                    Assess condition
                  </button>
                  <button
                    className="secondary-button"
                    onClick={() => setForm("edit")}
                  >
                    Edit asset
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="mb-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
            {[
              ["Outstanding jobs", data.stats.jobs, "work", "outstanding"],
              ["Awaiting review", data.stats.pending, "work", "review"],
              ["Maintenance due", data.stats.due, "plans", "due"],
              [
                "Unresolved findings",
                data.stats.defects,
                "defects",
                "unresolved",
              ],
            ].map(([label, n, v, focus]) => (
              <button
                key={String(label)}
                className="stat-card text-left"
                onClick={() =>
                  setParams({ view: String(v), focus: String(focus) })
                }
              >
                <span className="text-sm text-slate-500">{label}</span>
                <strong className="mt-3 block text-3xl font-semibold text-teal-900">
                  {n}
                </strong>
              </button>
            ))}
          </div>
          <section className="panel min-w-0">
            <nav
              className="flex flex-wrap gap-2 border-b border-slate-100 p-4"
              aria-label="Asset sections"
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
            </nav>
            {view === "overview" ? (
              <div className="p-6">
                <h2 className="font-semibold">Equipment details</h2>
                <dl className="mt-5 grid gap-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    ["Permanent asset ID", asset.assetTag],
                    ["Location / room", asset.location],
                    ["Department", asset.department],
                    ["Manufacturer", asset.manufacturer],
                    ["Model", asset.model],
                    ["Serial number", asset.serialNumber],
                    ["Assessed condition", conditionLabels[asset.condition]],
                    ["Register status", asset.active ? "Active" : "Inactive"],
                  ].map(([l, v]) => (
                    <div key={l}>
                      <dt className="text-slate-500">{l}</dt>
                      <dd className="mt-1 break-words font-semibold">
                        {v || "Not recorded"}
                      </dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-6 rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-600">
                  Work orders, inspections, corrective findings and readings all
                  use this permanent asset ID. The saved finding remains in the
                  original inspection even after a repair is verified. Equipment
                  condition is assessed separately.
                </div>
                <div className="mt-5 flex flex-wrap gap-3">
                  <button
                    className="secondary-button"
                    onClick={() => setParams({ view: "work" })}
                  >
                    Open equipment work history
                  </button>
                  {admin && asset.active && (
                    <button
                      className="secondary-button"
                      onClick={() => setForm("plan")}
                    >
                      Create maintenance plan
                    </button>
                  )}
                </div>
              </div>
            ) : (
              !source.loading && (
                <>
                  {params.has("focus") && params.get("focus") !== "all" && (
                    <div className="flex items-center justify-between gap-3 bg-teal-50 p-4 text-sm text-teal-900">
                      <span>
                        Filtered:{" "}
                        {params.get("focus") === "review"
                          ? "awaiting review"
                          : params.get("focus")}
                      </span>
                      <button
                        className="underline"
                        onClick={() => setParams({ view })}
                      >
                        Show all in this section
                      </button>
                    </div>
                  )}
                  {view === "work" && !!data.records.length && (
                    <WorkTable
                      orders={data.records as WorkOrder[]}
                      today={data.today}
                    />
                  )}
                  {view === "plans" && (
                    <div className="space-y-4 p-6">
                      {admin && asset.active && (
                        <button
                          className="primary-button"
                          onClick={() => setForm("plan")}
                        >
                          Create maintenance plan
                        </button>
                      )}
                      {(data.records as Plan[]).map((p) => (
                        <article
                          key={p.id}
                          className="rounded-xl border border-slate-200 p-4"
                        >
                          <Link
                            className="font-semibold text-teal-800"
                            to={`/maintenance?plan=${p.id}`}
                          >
                            {p.title}
                          </Link>
                          <p className="mt-2 text-sm text-slate-500">
                            {p.active ? "Active" : "Paused"} · Every{" "}
                            {p.intervalDays} days · Due {dateLabel(p.nextDueAt)}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-3">
                            {p.workOrders.length
                              ? p.workOrders.map((w) => (
                                  <Link
                                    key={w.id}
                                    className="secondary-button text-sm"
                                    to={`/work-orders/${w.id}`}
                                  >
                                    Open {workNumber(w.number)}
                                  </Link>
                                ))
                              : p.active &&
                                asset.active && (
                                  <button
                                    className="secondary-button text-sm"
                                    disabled={action.busy}
                                    onClick={() =>
                                      void action.run(async () => {
                                        const job =
                                          await engineeringApi<WorkOrder>(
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
                            <Link
                              className="secondary-button text-sm"
                              to={`/work-orders?planId=${p.id}`}
                            >
                              Run history
                            </Link>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                  {view === "defects" && (
                    <ul className="divide-y divide-slate-100">
                      {(data.records as Defect[]).map((d) => (
                        <li key={d.id} className="p-6">
                          <h2 className="font-semibold">{d.label}</h2>
                          <p className="mt-2 text-sm font-medium text-amber-900">
                            {d.resolution === "VERIFIED"
                              ? "Corrective work verified"
                              : "Action / verification outstanding"}
                          </p>
                          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">
                            {d.note}
                          </p>
                          <Link
                            className="mt-3 block text-sm font-medium text-teal-800"
                            to={`/work-orders/${d.workOrder.id}#check-${d.id}`}
                          >
                            Original inspection ·{" "}
                            {workNumber(d.workOrder.number)}
                          </Link>
                          {d.followUps.map((w) => (
                            <Link
                              key={w.id}
                              className="mt-2 block text-sm text-teal-800"
                              to={`/work-orders/${w.id}`}
                            >
                              {workNumber(w.number)} · {w.title} ·{" "}
                              {w.closedAt
                                ? "Verified and closed"
                                : "Awaiting work / verification"}
                            </Link>
                          ))}
                        </li>
                      ))}
                    </ul>
                  )}
                  {view === "readings" && (
                    <>
                      <p className="px-6 pt-5 text-sm text-slate-500">
                        Recorded inspection readings, with their saved units and
                        source jobs. These are the latest saved values per
                        checklist item.
                      </p>
                      <ul className="divide-y divide-slate-100">
                        {(data.records as Reading[]).map((v) => (
                          <li
                            key={v.id}
                            className="flex flex-wrap items-start justify-between gap-4 p-6"
                          >
                            <div>
                              <h2 className="font-semibold">{v.label}</h2>
                              <p className="mt-2 text-sm text-slate-500">
                                {timestampLabel(
                                  v.checkedAt,
                                  data.timeZone,
                                  true,
                                )}{" "}
                                · {v.checkedBy?.username ?? "Staff"}
                              </p>
                              <Link
                                className="mt-2 block text-sm text-teal-800"
                                to={`/work-orders/${v.workOrder.id}#check-${v.id}`}
                              >
                                {workNumber(v.workOrder.number)}
                              </Link>
                            </div>
                            <p className="text-xl font-semibold">
                              {v.reading}{" "}
                              <span className="text-sm font-normal text-slate-500">
                                {v.readingUnit}
                              </span>
                            </p>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {view === "condition" && (
                    <ul className="divide-y divide-slate-100">
                      {(data.records as Change[]).map((c) => (
                        <li key={c.id} className="p-6">
                          <h2 className="font-semibold">
                            {conditionLabels[c.from]} → {conditionLabels[c.to]}
                          </h2>
                          <p className="mt-2 whitespace-pre-wrap text-sm">
                            {c.reason}
                          </p>
                          <p className="mt-2 text-sm text-slate-500">
                            {c.actor.username} ·{" "}
                            {timestampLabel(c.createdAt, data.timeZone, true)}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                  {view === "activity" && (
                    <ul className="divide-y divide-slate-100">
                      {(data.records as Activity[]).map((a) => (
                        <li key={a.id} className="p-6">
                          <p className="font-semibold">
                            {a.event.replaceAll("_", " ")}
                          </p>
                          <p className="mt-2 text-sm text-slate-600">
                            {a.reason}
                          </p>
                          <p className="mt-2 text-sm text-slate-500">
                            {a.actor ?? "Staff"} ·{" "}
                            {timestampLabel(a.createdAt, data.timeZone, true)}
                          </p>
                          {a.entityType === "work_order" && (
                            <Link
                              className="mt-3 block text-sm text-teal-800"
                              to={`/work-orders/${a.entityId}`}
                            >
                              Open work order
                            </Link>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {!data.records.length && (
                    <Empty title="No records in this section">
                      Related records will appear here as this asset is
                      inspected and maintained.
                    </Empty>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 p-5 text-sm">
                    <p>
                      {data.total} records · Page {data.page} of{" "}
                      {Math.max(1, Math.ceil(data.total / 10))}
                    </p>
                    <div className="flex gap-3">
                      <button
                        className="secondary-button"
                        disabled={data.page === 1}
                        onClick={() =>
                          setParams({
                            view,
                            focus: params.get("focus") ?? "all",
                            page: String(data.page - 1),
                          })
                        }
                      >
                        Previous
                      </button>
                      <button
                        className="secondary-button"
                        disabled={data.page * 10 >= data.total}
                        onClick={() =>
                          setParams({
                            view,
                            focus: params.get("focus") ?? "all",
                            page: String(data.page + 1),
                          })
                        }
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </>
              )
            )}
          </section>
          {form === "qr" && (
            <AssetQR asset={asset} onClose={() => setForm(null)} />
          )}
          {form === "edit" && (
            <AssetForm
              asset={asset}
              onClose={() => setForm(null)}
              onSaved={() => {
                setForm(null);
                source.reload();
              }}
            />
          )}
          {form === "condition" && (
            <ConditionForm
              asset={asset}
              onClose={() => setForm(null)}
              onSaved={() => {
                setForm(null);
                source.reload();
              }}
            />
          )}
          {form === "work" && (
            <WorkOrderForm
              assetContext={asset}
              onClose={() => setForm(null)}
              onSaved={(o) => navigate(`/work-orders/${o.id}`)}
            />
          )}
          {form === "plan" && (
            <PlanForm
              assetContext={asset}
              onClose={() => setForm(null)}
              onSaved={() => {
                setForm(null);
                setParams({ view: "plans" });
                source.reload();
              }}
            />
          )}
        </>
      )}
    </>
  );
}
