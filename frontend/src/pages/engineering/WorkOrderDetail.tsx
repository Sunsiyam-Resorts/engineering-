import { JobProgress } from "../../components/engineering/JobProgress";
import { GuidedJob } from "../../components/engineering/GuidedJob";
import {
  BlockedWork,
  BlockedWorkForm,
} from "../../components/engineering/BlockedWork";
import { jobProgress } from "../../engineering/jobWorkflow";
import { canCoordinate, canReviewStage } from "../../authorization";
import { hasCurrentDraft } from "../../hooks/draftStorage";
import { WorkPhotos } from "../../components/engineering/WorkPhotos";
import { JobTools } from "../../components/engineering/JobTools";
import { DefectFollowUps } from "../../components/engineering/DefectFollowUps";
import { NotifyWork } from "../../components/engineering/NotifyWork";
import { InspectionRow } from "../../components/engineering/InspectionRow";
import { WorkReviews } from "../../components/engineering/WorkReviews";
import { useState, useEffect, Fragment, type FormEvent } from "react";
import { Link, useParams, useLocation, useNavigate } from "react-router-dom";
import { useData } from "../../engineering/useData";
import {
  engineeringApi,
  dateLabel,
  timestampLabel,
  workNumber,
  type WorkOrder,
  type WorkStatus,
} from "../../engineering/api";
import { useAuth } from "../../hooks/useAuth";
import { useCeremony } from "../../hooks/useCeremony";
import { Icon } from "../../components/engineering/Icon";
import {
  Dialog,
  Empty,
  LoadState,
  PriorityBadge,
  StatusBadge,
} from "../../components/engineering/UI";
import { WorkOrderForm } from "../../components/engineering/WorkOrderForm";
import { Status } from "../../components/Status";
export default function WorkOrderDetail() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const rawTab = new URLSearchParams(location.search).get("tab");
  const requestedTab = [
    "work",
    "checklist",
    "photos",
    "tools",
    "review",
    "history",
  ].includes(rawTab ?? "")
    ? rawTab
    : "work";
  const [tab, setTab] = useState(
    location.hash.startsWith("#check-")
      ? "checklist"
      : (requestedTab ?? "work"),
  );
  useEffect(() => {
    setTab(
      location.hash.startsWith("#check-")
        ? "checklist"
        : (requestedTab ?? "work"),
    );
  }, [id, requestedTab, location.hash]);
  function selectTab(value: string) {
    setTab(value);
    navigate({ search: `?tab=${value}`, hash: "" }, { replace: true });
    document.getElementById("job-sections")?.scrollIntoView({ block: "start" });
  }
  const source = useData<WorkOrder>(`/work-orders/${id}`);
  const { session } = useAuth();
  const [edit, setEdit] = useState(false);
  const [hold, setHold] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [comment, setComment] = useState("");
  const action = useCeremony();
  const order = source.data;
  useEffect(() => {
    if (!source.loading && /^#check-[a-f0-9-]+$/i.test(location.hash))
      document
        .getElementById(location.hash.slice(1))
        ?.scrollIntoView({ block: "start" });
  }, [order?.id, source.loading, location.hash, tab]);
  const lastReturn = [...(order?.reviews ?? [])]
    .reverse()
    .find((r) => r.decision === "RETURNED");
  const admin = canCoordinate(session?.user?.role);
  const authorized =
    session?.user?.role === "ADMIN" ||
    order?.assignedToId === session?.user?.id;
  const closed = order?.status === "COMPLETED" || order?.status === "CANCELLED";
  const progress = order ? jobProgress(order) : null;
  const reviewer =
    !!order &&
    order.status === "COMPLETED" &&
    !order.closedAt &&
    canReviewStage(
      session?.user?.role,
      progress?.stage === "MANAGEMENT" ? "MANAGEMENT" : "SUPERVISOR",
    ) &&
    !progress?.reviews.some((review) => review.actor.id === session?.user?.id);
  async function update(status: WorkStatus) {
    if (
      status === "COMPLETED" &&
      session?.user &&
      order?.items?.some((item) =>
        hasCurrentDraft(
          session.user!.id,
          session.expiresAt,
          `check:${item.id}`,
          JSON.stringify([
            item.checkedAt,
            item.note,
            item.result,
            item.reading,
            item.actions,
          ]),
        ),
      )
    )
      throw new Error(
        "Save or discard your unsaved checklist drafts before submitting this job. Open Checklist to review them.",
      );
    await engineeringApi(`/work-orders/${id}`, "PATCH", {
      status,
      expectedUpdatedAt: order?.updatedAt,
    });
    setHold(false);
    setCancel(false);
    source.reload();
    if (status === "IN_PROGRESS" && order?.items?.length)
      selectTab("checklist");
  }
  function addComment(event: FormEvent) {
    event.preventDefault();
    void action.run(async () => {
      await engineeringApi(`/work-orders/${id}/comments`, "POST", {
        body: comment,
      });
      setComment("");
      source.reload();
    }, "Work note added.");
  }
  return (
    <div className="pb-24 sm:pb-0">
      <Link
        to="/work-orders"
        className="mb-6 inline-block text-sm font-medium text-teal-700 hover:underline"
      >
        Back to work orders
      </Link>
      <LoadState {...source} retry={source.reload} />
      {order && !source.error && (
        <>
          <div className="page-heading">
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <span className="font-mono text-sm font-semibold text-teal-700">
                  {workNumber(order.number)}
                </span>
                <StatusBadge status={order.status} closedAt={order.closedAt} />
                <PriorityBadge priority={order.priority} />
              </div>
              <h1>{order.title}</h1>
              <p>
                {order.assetId ? (
                  <Link
                    className="text-teal-800 hover:underline"
                    to={`/assets/${order.assetId}`}
                  >
                    {order.asset}
                  </Link>
                ) : (
                  order.asset
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              {admin && !closed && (
                <button
                  className="secondary-button"
                  disabled={action.busy || source.loading}
                  onClick={() => setEdit(true)}
                >
                  <Icon name="edit" className="h-4 w-4" />
                  Edit details
                </button>
              )}
              {authorized && order.status === "IN_PROGRESS" && (
                <button
                  className="secondary-button"
                  disabled={action.busy || source.loading}
                  onClick={() => setHold(true)}
                >
                  Put on hold
                </button>
              )}
            </div>
          </div>
          <JobProgress order={order} />
          <GuidedJob
            order={order}
            reviewer={reviewer}
            busy={action.busy || source.loading}
            canAct={(!closed && !!authorized) || order.status === "COMPLETED"}
            label={
              order.status === "OPEN"
                ? "Start work"
                : order.status === "WAITING"
                  ? "Resume work"
                  : order.status === "COMPLETED"
                    ? "Open review & closure"
                    : order.items?.some(
                          (item) => item.required && !item.checked,
                        )
                      ? "Continue checklist"
                      : order.approvalRequired
                        ? "Submit for review"
                        : "Complete work"
            }
            onSection={selectTab}
            onNext={() => {
              if (order.status === "COMPLETED") {
                selectTab("review");
                return;
              }
              if (
                order.status === "IN_PROGRESS" &&
                order.items?.some((item) => item.required && !item.checked)
              ) {
                selectTab("checklist");
                return;
              }
              void action.run(
                () =>
                  update(
                    order.status === "OPEN" || order.status === "WAITING"
                      ? "IN_PROGRESS"
                      : "COMPLETED",
                  ),
                order.status === "OPEN" || order.status === "WAITING"
                  ? "Work order started."
                  : order.approvalRequired
                    ? "Submitted for independent review."
                    : "Work completed.",
              );
            }}
          />
          {lastReturn && !["COMPLETED", "CANCELLED"].includes(order.status) && (
            <aside className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              <strong>Returned for correction:</strong>{" "}
              <span className="whitespace-pre-wrap">{lastReturn.note}</span>
            </aside>
          )}
          {order.status === "WAITING" && (
            <BlockedWork
              order={order}
              editable={
                !!authorized ||
                admin ||
                order.blockedOwnerId === session?.user?.id
              }
              onEdit={() => setHold(true)}
            />
          )}
          <Status {...action} />
          <nav
            id="job-sections"
            aria-label="Job sections"
            className="mb-6 scroll-mt-24 flex gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-white p-3"
          >
            {[
              ["work", "Work"],
              ["checklist", "Checklist"],
              ["photos", "Photos"],
              ["tools", "Tools"],
              ["review", "Review"],
              ["history", "Work notes"],
            ].map(([key, label]) => (
              <button
                key={key}
                aria-pressed={tab === key}
                className={
                  (tab === key ? "primary-button" : "secondary-button") +
                  " shrink-0"
                }
                onClick={() => selectTab(key!)}
              >
                {label}
              </button>
            ))}
          </nav>
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
            <div className="space-y-6">
              {tab === "work" && order.sourceItem && (
                <section className="panel p-6">
                  <p className="eyebrow">Defect follow-up</p>
                  <h2 className="mt-2 font-semibold">
                    {order.sourceItem.label}
                  </h2>
                  <Link
                    className="mt-3 block text-sm font-medium text-teal-700 hover:underline"
                    to={`/work-orders/${order.sourceItem.workOrder.id}#check-${order.sourceItem.id}`}
                  >
                    Original inspection:{" "}
                    {workNumber(order.sourceItem.workOrder.number)} ·{" "}
                    {order.sourceItem.workOrder.title}
                  </Link>
                  <p className="mt-3 whitespace-pre-wrap text-sm text-slate-600">
                    Finding when this follow-up was created:{" "}
                    {order.sourceFinding}
                  </p>
                  {order.assetId && (
                    <Link
                      className="mt-3 block text-sm text-teal-700 hover:underline"
                      to={`/work-orders?assetId=${order.assetId}`}
                    >
                      View linked asset history
                    </Link>
                  )}
                </section>
              )}
              {tab === "work" && (
                <section className="panel">
                  <div className="panel-heading">
                    <h2>Job description</h2>
                    <Icon name="work" className="h-5 w-5 text-slate-400" />
                  </div>
                  <p className="whitespace-pre-wrap px-6 pb-6 text-sm leading-relaxed text-slate-600">
                    {order.description ||
                      "No additional instructions have been recorded."}
                  </p>
                  {order.plan && (
                    <div className="mx-6 mb-6 flex items-center gap-2 rounded-lg bg-teal-50 px-4 py-3 text-sm text-teal-800">
                      <Icon name="maintenance" className="h-4 w-4 shrink-0" />
                      <Link
                        className="hover:underline"
                        to={`/maintenance?plan=${order.plan.id}`}
                      >
                        Maintenance plan: {order.plan.title}
                      </Link>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-3 border-t border-slate-100 p-6">
                    <button
                      className="secondary-button"
                      onClick={() => selectTab("checklist")}
                    >
                      Open checklist
                    </button>
                    <button
                      className="secondary-button"
                      onClick={() => selectTab("history")}
                    >
                      Record a work note
                    </button>
                  </div>
                </section>
              )}
              {tab === "checklist" && (
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Maintenance checklist</h2>
                      <p>
                        {order.items?.filter((item) => item.checked).length ??
                          0}{" "}
                        of {order.items?.length ?? 0} results recorded
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-teal-700">
                      {order.items?.length
                        ? Math.round(
                            (order.items.filter((item) => item.checked).length /
                              order.items.length) *
                              100,
                          )
                        : 0}
                      %
                    </span>
                  </div>
                  {order.items?.length ? (
                    <>
                      <div className="mx-6 mb-3">
                        <progress
                          className="workload-progress text-teal-700"
                          value={
                            order.items.filter((item) => item.checked).length
                          }
                          max={order.items.length}
                          aria-label="Recorded checklist results"
                        />
                      </div>
                      {order.status === "OPEN" && (
                        <p className="px-6 py-3 text-sm text-amber-800">
                          Start this work order to record checklist results.
                        </p>
                      )}
                      <button
                        className="secondary-button mx-6 mb-4"
                        disabled={!order.items.some((i) => !i.checked)}
                        onClick={() =>
                          document
                            .getElementById(
                              "check-" +
                                order.items?.find((i) => !i.checked)?.id,
                            )
                            ?.scrollIntoView({
                              block: "start",
                              behavior: "smooth",
                            })
                        }
                      >
                        First unfinished check
                      </button>
                      <ul>
                        {order.items.map((item, index) => (
                          <Fragment key={item.id}>
                            {item.section &&
                              (index === 0 ||
                                item.section !==
                                  order.items?.[index - 1]?.section) && (
                                <li className="bg-slate-50 px-6 py-3 font-semibold">
                                  {item.section}
                                </li>
                              )}
                            <InspectionRow
                              key={`${item.id}-${item.checkedAt}-${item.note}`}
                              timeZone={order.timeZone}
                              item={item}
                              disabled={
                                !authorized || order.status !== "IN_PROGRESS"
                              }
                              onSave={async (body) => {
                                action.clearNotice();
                                const updated = await engineeringApi<WorkOrder>(
                                  `/work-orders/${id}/items/${item.id}`,
                                  "PATCH",
                                  body,
                                );
                                void updated;
                                source.reload();
                              }}
                            >
                              <DefectFollowUps
                                order={order}
                                item={item}
                                authorized={!!authorized || admin}
                              />
                            </InspectionRow>
                          </Fragment>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <Empty icon="check" title="No checklist attached">
                      This work order can be completed without checklist checks.
                    </Empty>
                  )}
                </section>
              )}
              {tab === "photos" && (
                <WorkPhotos
                  order={order}
                  canEdit={!!authorized && !closed}
                  onChanged={source.reload}
                />
              )}
              {tab === "tools" && (
                <JobTools order={order} onChanged={source.reload} />
              )}
              {tab === "review" && (
                <WorkReviews order={order} onSaved={source.reload} />
              )}
              {tab === "history" && (
                <section className="panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Work notes</h2>
                      <p>
                        Observations, actions taken and handover details.
                        Showing the latest 100 notes.
                      </p>
                    </div>
                    <Icon name="notes" className="h-5 w-5 text-slate-400" />
                  </div>
                  {order.comments?.length ? (
                    <ul className="space-y-5 px-6 pb-6">
                      {order.comments.map((note) => (
                        <li key={note.id} className="flex gap-3">
                          <span className="avatar-small mt-1 shrink-0">
                            {note.author.username.slice(0, 2).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold">
                              {note.author.username}
                              <time className="ml-3 text-xs font-normal text-slate-400">
                                {timestampLabel(
                                  note.createdAt,
                                  order.timeZone,
                                  true,
                                )}
                              </time>
                            </p>
                            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">
                              {note.body}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="px-6 pb-6 text-sm text-slate-400">
                      No notes yet.
                    </p>
                  )}
                  {(authorized || admin) && (
                    <form
                      onSubmit={addComment}
                      className="border-t border-slate-100 p-6"
                    >
                      <label className="label" htmlFor="workNote">
                        Add a work note
                      </label>
                      <textarea
                        id="workNote"
                        className="input min-h-24"
                        required
                        maxLength={5000}
                        placeholder="Record an observation or an update…"
                        value={comment}
                        onChange={(event) => setComment(event.target.value)}
                        disabled={action.busy}
                      />
                      <button
                        className="secondary-button mt-3"
                        disabled={action.busy || !comment.trim()}
                      >
                        Add note
                      </button>
                    </form>
                  )}
                </section>
              )}
            </div>
            <aside className="panel">
              <div className="panel-heading">
                <h2>Work order details</h2>
              </div>
              <dl className="space-y-5 px-6 pb-6 text-sm">
                {[
                  { label: "Equipment / asset", value: order.asset },
                  {
                    label: "Assigned to",
                    value: order.assignedTo?.username ?? "Unassigned",
                  },
                  {
                    label: "Task manager",
                    value:
                      order.manager?.username ??
                      "All active managers / administrators",
                  },
                  { label: "Due date", value: dateLabel(order.dueAt) },
                  { label: "Created by", value: order.createdBy.username },
                  {
                    label: "Created",
                    value: timestampLabel(order.createdAt, order.timeZone),
                  },
                  {
                    label: "Closed",
                    value: order.closedAt
                      ? timestampLabel(order.closedAt, order.timeZone)
                      : "Awaiting closure",
                  },
                  {
                    label: "Started",
                    value: order.startedAt
                      ? timestampLabel(order.startedAt, order.timeZone)
                      : "Not started",
                  },
                  {
                    label: "Submitted for review",
                    value: order.completedAt
                      ? timestampLabel(order.completedAt, order.timeZone)
                      : "Not completed",
                  },
                ].map((row) => (
                  <div key={row.label}>
                    <dt className="text-xs text-slate-400">{row.label}</dt>
                    <dd className="mt-1.5 font-medium text-slate-700">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
              {(authorized || admin) && <NotifyWork order={order} />}
              {!authorized && (
                <p className="mx-6 mb-6 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-500">
                  {admin
                    ? "You can coordinate this job and review it at your authorized stage. Its assignee records results and submits the work."
                    : "This work order is read-only for you. Its assignee and administrators can record work."}
                </p>
              )}
              {admin && !closed && (
                <div className="border-t border-slate-100 p-6">
                  <button
                    className="text-sm font-medium text-red-700 hover:underline"
                    disabled={action.busy}
                    onClick={() => setCancel(true)}
                  >
                    Cancel work order
                  </button>
                </div>
              )}
            </aside>
          </div>
        </>
      )}
      {edit && order && (
        <WorkOrderForm
          order={order}
          onClose={() => setEdit(false)}
          onSaved={() => {
            setEdit(false);
            source.reload();
          }}
        />
      )}
      {hold && order && (
        <BlockedWorkForm
          order={order}
          onClose={() => setHold(false)}
          onSaved={() => {
            setHold(false);
            source.reload();
          }}
        />
      )}
      {cancel && (
        <Dialog
          title="Cancel this work order?"
          busy={action.busy}
          onClose={() => setCancel(false)}
        >
          <p className="text-sm leading-relaxed text-slate-500">
            The work order will remain in the department history and cannot be
            edited afterward. A linked maintenance plan will keep its current
            due date.
          </p>
          <div className="mt-7 flex justify-end gap-3">
            <button
              className="secondary-button"
              disabled={action.busy}
              onClick={() => setCancel(false)}
            >
              Keep work order
            </button>
            <button
              className="danger-button"
              disabled={action.busy}
              onClick={() =>
                void action.run(
                  () => update("CANCELLED"),
                  "Work order cancelled.",
                )
              }
            >
              Cancel work order
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
