import type { WorkOrder } from "../../engineering/api";
import { timestampLabel } from "../../engineering/api";
import { jobProgress } from "../../engineering/jobWorkflow";
export function JobProgress({ order }: { order: WorkOrder }) {
  const progress = jobProgress(order);
  const steps = [
    {
      key: "WORK",
      label: "Technician submission",
      review: progress.submission,
      done: order.status === "COMPLETED" || !!order.closedAt,
    },
    {
      key: "SUPERVISOR",
      label: "Supervisor review",
      review: progress.supervisor,
      done: !!progress.supervisor,
    },
    {
      key: "MANAGEMENT",
      label: "Manager approval",
      review: progress.management,
      done: !!progress.management,
    },
    {
      key: "CLOSED",
      label: "Closed",
      done: !!order.closedAt,
      review: undefined,
    },
  ];
  return (
    <section
      aria-label="Job progress"
      className="mb-6 rounded-2xl border border-slate-200 bg-white p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{progress.label}</h2>
          <p className="mt-1 text-sm text-slate-600">
            {progress.stage === "CANCELLED"
              ? "This job was cancelled. No further action is required."
              : progress.owner
                ? `Next: ${progress.owner}`
                : "All required steps are complete."}
          </p>
        </div>
        <span className="text-xs text-slate-500">
          Review round {order.reviewRound}
        </span>
      </div>
      {!order.approvalRequired ? (
        <p className="mt-4 text-sm text-slate-500">
          This historical job does not require staged review.
        </p>
      ) : (
        <ol className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {steps.map((step, index) => {
            const current = progress.stage === step.key && !step.done;
            return (
              <li
                key={step.key}
                aria-current={current ? "step" : undefined}
                className={`rounded-xl border p-3 ${step.done ? "border-teal-200 bg-teal-50" : current ? "border-teal-600 bg-white" : "border-slate-200 bg-slate-50"}`}
              >
                <p className="text-sm font-semibold">
                  {index + 1}. {step.label}
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  {step.done
                    ? "Complete"
                    : progress.stage === "CANCELLED"
                      ? "Not completed"
                      : current
                        ? "Action needed"
                        : "Upcoming"}
                </p>
                {step.review && (
                  <p className="mt-2 text-xs text-slate-600">
                    {step.review.actor.fullName || step.review.actor.username} ·{" "}
                    {timestampLabel(
                      step.review.createdAt,
                      order.timeZone,
                      true,
                    )}
                  </p>
                )}
                {step.key === "CLOSED" && order.closedAt && (
                  <p className="mt-2 text-xs text-slate-600">
                    {timestampLabel(order.closedAt, order.timeZone, true)}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
