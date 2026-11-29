import type { WorkOrder } from "../../engineering/api";
import { dateLabel } from "../../engineering/api";
export function GuidedJob({
  order,
  reviewer,
  label,
  onNext,
  busy,
  canAct,
  onSection,
}: {
  order: WorkOrder;
  reviewer: boolean;
  label: string;
  onNext: () => void;
  busy: boolean;
  canAct: boolean;
  onSection: (section: string) => void;
}) {
  const items = order.items ?? [],
    required = items.filter((item) => item.required),
    done = required.filter((item) => item.checked).length;
  return (
    <section
      aria-label="Job guide"
      className="mb-6 rounded-2xl border border-teal-200 bg-teal-50 p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-teal-950">Your next step</h2>
          <p className="mt-2 text-sm text-teal-900">
            {order.status === "WAITING"
              ? canAct
                ? "Follow up on the blocker, then resume when work can continue."
                : "Track the blocker below. The assigned technician resumes work when it is resolved."
              : order.status === "OPEN"
                ? "Read the instructions and check the equipment before starting."
                : order.status === "IN_PROGRESS"
                  ? required.length && done < required.length
                    ? "Record the remaining checklist results, then submit your work."
                    : "Check your results, evidence and work notes before submitting."
                  : order.closedAt
                    ? "This job is closed. Its evidence and decisions remain available."
                    : order.status === "CANCELLED"
                      ? "Review the job history if you need more information."
                      : reviewer
                        ? "Review the recorded checklist, photos and defects before making a decision."
                        : "This job is awaiting independent review. You can view its progress and recorded evidence."}
          </p>
          <p className="mt-2 text-sm text-teal-900">
            {order.assetRecord?.location && (
              <>
                Location: <strong>{order.assetRecord.location}</strong> ·{" "}
              </>
            )}
            Assigned to:{" "}
            <strong>
              {order.assignedTo?.fullName ||
                order.assignedTo?.username ||
                "Unassigned"}
            </strong>
            {order.dueAt && <> · Due {dateLabel(order.dueAt)}</>}
          </p>
        </div>
        {canAct && (
          <button
            className="primary-button hidden sm:inline-flex"
            disabled={busy}
            onClick={onNext}
          >
            {label}
          </button>
        )}
      </div>
      {order.description && (
        <p className="mt-4 whitespace-pre-wrap rounded-lg bg-white/70 p-3 text-sm text-slate-700">
          {order.description}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          className="secondary-button text-sm"
          onClick={() => onSection("checklist")}
        >
          Checklist
          {required.length
            ? ` · ${done}/${required.length} required saved`
            : items.length
              ? ` · ${items.length} items`
              : " · No items"}
        </button>
        <button
          className="secondary-button text-sm"
          onClick={() => onSection("photos")}
        >
          Photos
        </button>
        <button
          className="secondary-button text-sm"
          onClick={() => onSection("history")}
        >
          Work notes
        </button>
        <button
          className="secondary-button text-sm"
          onClick={() => onSection("tools")}
        >
          Tools
        </button>
      </div>
      {canAct && (
        <>
          <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:hidden">
            <button
              className="primary-button w-full"
              disabled={busy}
              onClick={onNext}
            >
              {label}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
