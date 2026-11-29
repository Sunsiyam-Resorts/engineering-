import { jobProgress } from "../../engineering/jobWorkflow";
import { canReviewStage } from "../../authorization";
import { useState, type FormEvent } from "react";
import { useAuth } from "../../hooks/useAuth";
import { useCeremony } from "../../hooks/useCeremony";
import {
  engineeringApi,
  timestampLabel,
  type WorkOrder,
} from "../../engineering/api";
import { Status } from "../Status";
export function WorkReviews({
  order,
  onSaved,
}: {
  order: WorkOrder;
  onSaved: () => void;
}) {
  const progress = jobProgress(order);
  const { session } = useAuth(),
    action = useCeremony();
  const [note, setNote] = useState("");
  const [decision, setDecision] = useState("APPROVED");
  const current = (order.reviews ?? []).filter(
      (r) => r.round === order.reviewRound,
    ),
    previous = (order.reviews ?? []).filter(
      (r) => r.round !== order.reviewRound,
    );
  const next = current.some(
    (r) => r.stage === "SUPERVISOR" && r.decision === "APPROVED",
  )
    ? "MANAGEMENT"
    : "SUPERVISOR";
  const canReview =
    canReviewStage(session?.user?.role, next) &&
    !current.some((r) => r.actor.id === session?.user?.id);
  function submit(e: FormEvent) {
    e.preventDefault();
    void action.run(
      async () => {
        await engineeringApi(`/work-orders/${order.id}/reviews`, "POST", {
          stage: next,
          decision,
          note,
          expectedRound: order.reviewRound,
          expectedUpdatedAt: order.updatedAt,
        });
        setNote("");
        onSaved();
      },
      decision === "RETURNED" ? "Returned for correction." : "Review recorded.",
    );
  }
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Review & closure</h2>
          <p>
            {!order.approvalRequired
              ? "Historical job: staged review was not required."
              : order.closedAt
                ? `Verified and closed · ${timestampLabel(order.closedAt, order.timeZone, true)}`
                : `Review round ${order.reviewRound} · ${order.status === "COMPLETED" ? "Awaiting independent review" : "Work must be submitted before review"}`}
          </p>
        </div>
      </div>
      {order.approvalRequired &&
        !order.closedAt &&
        order.status !== "CANCELLED" && (
          <p className="px-6 pb-5 text-sm text-teal-800">
            <strong>{progress.label}</strong> · Next: {progress.owner}
          </p>
        )}
      <ol className="space-y-3 px-6 pb-6">
        {(["TECHNICIAN", "SUPERVISOR", "MANAGEMENT"] as const).map(
          (stage, index) => {
            const review = current.find((r) => r.stage === stage);
            return (
              <li
                key={stage}
                className="rounded-xl border border-slate-200 p-4"
              >
                <h3 className="text-sm font-semibold">
                  {index + 1}.{" "}
                  {stage === "TECHNICIAN"
                    ? "Technician submission"
                    : stage === "SUPERVISOR"
                      ? "Supervisor verification"
                      : "Management closure"}
                </h3>
                <p className="mt-2 text-sm text-slate-500">
                  {review
                    ? `${review.decision === "RETURNED" ? "Returned for correction · " : "Confirmed · "}${review.actor.username} · ${timestampLabel(review.createdAt, order.timeZone, true)}`
                    : order.approvalRequired
                      ? "Pending"
                      : "Not required"}
                </p>
                {review && (
                  <p className="mt-2 whitespace-pre-wrap text-sm">
                    {review.note}
                  </p>
                )}
              </li>
            );
          },
        )}
      </ol>
      {order.approvalRequired &&
        order.status === "COMPLETED" &&
        !order.closedAt && (
          <div className="border-t border-slate-100 p-6">
            {canReview ? (
              <form onSubmit={submit}>
                <label className="label" htmlFor="reviewDecision">
                  {next === "SUPERVISOR"
                    ? "Supervisor decision"
                    : "Management decision"}
                </label>
                <select
                  id="reviewDecision"
                  className="input"
                  value={decision}
                  disabled={action.busy}
                  onChange={(e) => setDecision(e.target.value)}
                >
                  <option value="APPROVED">
                    {next === "SUPERVISOR"
                      ? "Verify and send to management"
                      : "Approve and close job"}
                  </option>
                  <option value="RETURNED">Return for correction</option>
                </select>
                <label className="label mt-4" htmlFor="reviewNote">
                  {decision === "RETURNED"
                    ? "Correction required (reason)"
                    : "Verification / closure note"}
                </label>
                <textarea
                  id="reviewNote"
                  className="input min-h-24"
                  required
                  maxLength={2000}
                  disabled={action.busy}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <p className="my-3 text-sm text-slate-500">
                  {decision === "RETURNED"
                    ? "The assignee is notified and the job reopens. Existing submissions and sign-offs remain in history."
                    : "Confirm the recorded work and any outstanding defects. Closing this job does not change the equipment’s condition."}
                </p>
                <button className="primary-button" disabled={action.busy}>
                  {decision === "RETURNED"
                    ? "Return for correction"
                    : next === "SUPERVISOR"
                      ? "Confirm supervisor verification"
                      : "Approve and close job"}
                </button>
              </form>
            ) : (
              <p className="text-sm text-slate-600">
                This stage requires an independent{" "}
                {next === "SUPERVISOR" ? "supervisor" : "manager"} or
                administrator. Each stage requires a different person.
              </p>
            )}
            <Status {...action} />
          </div>
        )}
      {!!previous.length && (
        <details className="border-t border-slate-100 p-6">
          <summary className="cursor-pointer text-sm font-semibold text-teal-800">
            Previous submissions & decisions ({previous.length})
          </summary>
          <ul className="mt-4 space-y-4">
            {previous.map((r) => (
              <li key={r.id} className="rounded-lg bg-slate-50 p-4 text-sm">
                <p className="font-semibold">
                  Round {r.round} · {r.stage.toLowerCase()} ·{" "}
                  {r.decision === "RETURNED"
                    ? "Returned for correction"
                    : "Confirmed"}
                </p>
                <p className="mt-1 text-slate-500">
                  {r.actor.username} ·{" "}
                  {timestampLabel(r.createdAt, order.timeZone, true)}
                </p>
                <p className="mt-2 whitespace-pre-wrap">{r.note}</p>
                {r.snapshot != null && (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-teal-800">
                      Saved submission snapshot
                    </summary>
                    <div className="mt-3 rounded-lg bg-white p-3">
                      <p className="font-semibold">{r.snapshot.title}</p>
                      <p className="mt-1 text-slate-500">{r.snapshot.asset}</p>
                      <ul className="mt-3 space-y-3">
                        {r.snapshot.items.map((item, i) => (
                          <li key={i}>
                            <p className="font-medium">
                              {item.label} ·{" "}
                              {item.result === "DEFECT"
                                ? "Defect"
                                : item.result === "NA"
                                  ? "Not applicable"
                                  : (item.result ?? "Not recorded")}
                            </p>
                            {item.reading !== null && (
                              <p>
                                {item.reading} {item.readingUnit}
                              </p>
                            )}
                            {item.note && (
                              <p className="mt-1 whitespace-pre-wrap text-slate-600">
                                {item.note}
                              </p>
                            )}
                          </li>
                        ))}
                      </ul>
                      {!!r.snapshot.photos?.length && (
                        <div className="mt-4 border-t border-slate-100 pt-3">
                          <p className="font-semibold">
                            Photos included in this submission
                          </p>
                          <ul className="mt-2 space-y-2">
                            {r.snapshot.photos.map((photo) => (
                              <li key={photo.id}>
                                <a
                                  className="text-teal-800 underline"
                                  href={`/api/engineering/work-orders/${order.id}/photos/${photo.id}/content`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {photo.caption}
                                </a>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
