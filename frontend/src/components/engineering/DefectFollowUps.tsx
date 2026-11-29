import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  workNumber,
  statuses,
  type WorkOrder,
  type Check,
} from "../../engineering/api";
import { WorkOrderForm } from "./WorkOrderForm";
export function DefectFollowUps({
  order,
  item,
  authorized,
}: {
  order: WorkOrder;
  item: Check;
  authorized: boolean;
}) {
  const [create, setCreate] = useState(false);
  const navigate = useNavigate();
  const jobs = item.followUps ?? [];
  const active = jobs.some(
    (job) =>
      ["OPEN", "IN_PROGRESS", "WAITING"].includes(job.status) ||
      (job.status === "COMPLETED" && !job.closedAt),
  );
  if (item.result !== "DEFECT" && !jobs.length) return null;
  return (
    <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
      <h4 className="text-sm font-semibold text-amber-950">Corrective work</h4>
      {jobs.length ? (
        <ul className="mt-3 space-y-2">
          {jobs.map((job) => (
            <li key={job.id}>
              <Link
                className="text-sm font-medium text-teal-800 hover:underline"
                to={`/work-orders/${job.id}`}
              >
                {workNumber(job.number)} · {job.title}
              </Link>
              <p className="mt-1 text-sm text-slate-500">
                {statuses[job.status]}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-amber-900">
          No follow-up recorded for this defect.
        </p>
      )}
      {!!item._count?.followUps && (
        <Link
          className="mt-3 block text-sm font-medium text-teal-800 hover:underline"
          to={`/work-orders?sourceItemId=${item.id}`}
        >
          View all {item._count.followUps} follow-up jobs
        </Link>
      )}
      {authorized &&
        order.status !== "CANCELLED" &&
        item.result === "DEFECT" &&
        !active && (
          <button
            type="button"
            className="secondary-button mt-3"
            onClick={() => setCreate(true)}
          >
            Create defect follow-up
          </button>
        )}
      {active && (
        <p className="mt-3 text-sm text-slate-600">
          An active follow-up already covers this finding.
        </p>
      )}
      {create && (
        <WorkOrderForm
          followUp={{ order, item }}
          onClose={() => setCreate(false)}
          onSaved={(job) => {
            setCreate(false);
            navigate(`/work-orders/${job.id}`);
          }}
        />
      )}
    </div>
  );
}
