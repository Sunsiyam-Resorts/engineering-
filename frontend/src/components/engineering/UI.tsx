import { blockedReasons } from "../../engineering/jobWorkflow";
import { useEffect, useId, useRef, type ReactNode } from "react";
import {
  statuses,
  priorities,
  dateLabel,
  overdue,
  workNumber,
  type WorkStatus,
  type Priority,
  type WorkOrder,
} from "../../engineering/api";
import { Link } from "react-router-dom";
import { Icon } from "./Icon";
import { roleLabel } from "../../authorization";
function BlockerSummary({ order, today }: { order: WorkOrder; today: string }) {
  return order.status === "WAITING" ? (
    <span className="mt-2 block text-sm text-amber-800">
      {order.blockedReason
        ? blockedReasons[order.blockedReason]
        : "Work blocked"}{" "}
      · Follow-up:{" "}
      {order.blockedOwner?.fullName ||
        order.blockedOwner?.username ||
        "Owner needed"}
      {order.blockedFollowUpAt
        ? ` · ${dateLabel(order.blockedFollowUpAt)}${order.blockedFollowUpAt.slice(0, 10) < today ? " (overdue)" : ""}`
        : " · Date needed"}
    </span>
  ) : null;
}
export function RoleBadge({ role }: { role: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${role === "ADMIN" ? "bg-teal-50 text-teal-800" : "bg-slate-50 text-slate-600"}`}
    >
      <Icon
        name={role === "ADMIN" ? "shield" : "user"}
        className="h-3.5 w-3.5"
      />
      {roleLabel(role)}
      {role === "ADMIN" && <span>· All rights</span>}
    </span>
  );
}
export function StatusBadge({
  status,
  closedAt,
}: {
  status: WorkStatus;
  closedAt?: string | null;
}) {
  return (
    <span
      className={`status-pill status-${status === "COMPLETED" && !closedAt ? "review" : status.toLowerCase()}`}
    >
      {closedAt
        ? "Closed"
        : status === "COMPLETED"
          ? "Ready for review"
          : statuses[status]}
    </span>
  );
}
export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={`priority-label priority-${priority.toLowerCase()}`}>
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full bg-current"
      />
      {priorities[priority]}
    </span>
  );
}
export function Empty({
  icon = "work",
  title,
  children,
  action,
}: {
  icon?: string;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-500">
        <Icon name={icon} />
      </span>
      <h3 className="font-semibold text-slate-800">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
        {children}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
export function LoadState({
  loading,
  error,
  retry,
}: {
  loading: boolean;
  error: string;
  retry: () => void;
}) {
  if (error)
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800"
      >
        {error}
        <button onClick={retry} className="ml-3 underline">
          Retry
        </button>
      </div>
    );
  return loading ? (
    <div
      role="status"
      className="flex items-center gap-3 py-12 text-sm text-slate-500"
    >
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-teal-700" />
      Loading…
    </div>
  ) : null;
}
export function Dialog({
  title,
  children,
  onClose,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("input, textarea, select")?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className="ops-dialog"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div className="p-6 sm:p-8">
        <div className="mb-6 flex items-center justify-between gap-4">
          <h2 id={id} className="text-xl font-semibold tracking-tight">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close dialog"
            className="icon-button"
            disabled={busy}
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function WorkTable({
  orders,
  today,
  compact = false,
}: {
  orders: WorkOrder[];
  today: string;
  compact?: boolean;
}) {
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className={`ops-table ${compact ? "ops-table-compact" : ""}`}>
          <thead>
            <tr>
              <th>Work order</th>
              <th>Priority</th>
              <th>Status</th>
              {!compact && <th>Assigned to</th>}
              <th>Due date</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => (
              <tr key={order.id}>
                <td>
                  <Link to={`/work-orders/${order.id}`} className="group block">
                    <span className="mb-1 block text-xs font-medium text-teal-700">
                      {workNumber(order.number)}
                    </span>
                    <span className="font-medium text-slate-800 group-hover:text-teal-700">
                      {order.title}
                    </span>
                    {order.reviewRound > 1 &&
                      ["OPEN", "IN_PROGRESS", "WAITING"].includes(
                        order.status,
                      ) && (
                        <span className="mt-2 block text-sm font-medium text-amber-800">
                          Correction requested · round {order.reviewRound}
                        </span>
                      )}
                    <span className="mt-1 block text-sm text-slate-500">
                      {order.asset}
                    </span>
                    <BlockerSummary order={order} today={today} />
                  </Link>
                </td>
                <td>
                  <PriorityBadge priority={order.priority} />
                </td>
                <td>
                  <StatusBadge
                    status={order.status}
                    closedAt={order.closedAt}
                  />
                  {order.status === "COMPLETED" &&
                    order.approvalRequired &&
                    !order.closedAt && (
                      <span className="mt-2 block text-sm text-teal-700">
                        {order.reviews?.some(
                          (r) =>
                            r.round === order.reviewRound &&
                            r.stage === "MANAGEMENT",
                        )
                          ? "Management approved"
                          : order.reviews?.some(
                                (r) =>
                                  r.round === order.reviewRound &&
                                  r.stage === "SUPERVISOR",
                              )
                            ? "Awaiting management"
                            : "Awaiting supervisor"}
                      </span>
                    )}
                </td>
                {!compact && (
                  <td>
                    {order.assignedTo ? (
                      <span className="flex items-center gap-2">
                        <span className="avatar-small">
                          {order.assignedTo.username.slice(0, 2).toUpperCase()}
                        </span>
                        {order.assignedTo.username}
                      </span>
                    ) : (
                      <span className="text-slate-400">Unassigned</span>
                    )}
                  </td>
                )}
                <td
                  className={
                    overdue(order, today)
                      ? "font-medium text-red-700"
                      : "text-slate-500"
                  }
                >
                  {dateLabel(order.dueAt)}
                  {overdue(order, today) && (
                    <span className="mt-1 block text-xs">Overdue</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="divide-y divide-slate-100 md:hidden">
        {orders.map((order) => (
          <Link
            key={order.id}
            to={`/work-orders/${order.id}`}
            className="block px-5 py-5 hover:bg-slate-50"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-teal-700">
                {workNumber(order.number)}
              </span>
              <StatusBadge status={order.status} closedAt={order.closedAt} />
              {order.status === "COMPLETED" &&
                order.approvalRequired &&
                !order.closedAt && (
                  <span className="mt-2 block text-sm text-teal-700">
                    {order.reviews?.some(
                      (r) =>
                        r.round === order.reviewRound &&
                        r.stage === "MANAGEMENT",
                    )
                      ? "Management approved"
                      : order.reviews?.some(
                            (r) =>
                              r.round === order.reviewRound &&
                              r.stage === "SUPERVISOR",
                          )
                        ? "Awaiting management"
                        : "Awaiting supervisor"}
                  </span>
                )}
            </div>
            <h3 className="font-semibold text-slate-800">{order.title}</h3>
            <p className="mt-1 text-sm text-slate-500">{order.asset}</p>
            <BlockerSummary order={order} today={today} />
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <PriorityBadge priority={order.priority} />
              <span
                className={`text-sm ${overdue(order, today) ? "font-medium text-red-700" : "text-slate-500"}`}
              >
                {overdue(order, today) ? "Overdue · " : ""}
                {dateLabel(order.dueAt)}
              </span>
            </div>
            <p className="mt-3 text-xs text-slate-400">
              Assigned to {order.assignedTo?.username ?? "nobody yet"}
            </p>
          </Link>
        ))}
      </div>
    </>
  );
}
