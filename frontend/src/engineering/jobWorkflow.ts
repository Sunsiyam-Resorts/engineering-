import type { WorkOrder } from "./api";
export const blockedReasons = {
  PARTS: "Waiting for parts",
  ACCESS: "Access unavailable",
  SPECIALIST: "Specialist needed",
  SHUTDOWN: "Awaiting shutdown",
  OTHER: "Other blocker",
} as const;
export function jobProgress(order: WorkOrder) {
  const reviews = (order.reviews ?? []).filter(
    (r) => r.round === order.reviewRound,
  );
  const supervisor = reviews.find(
    (r) => r.stage === "SUPERVISOR" && r.decision === "APPROVED",
  );
  const management = reviews.find(
    (r) => r.stage === "MANAGEMENT" && r.decision === "APPROVED",
  );
  const submission = reviews.find((r) => r.stage === "TECHNICIAN");
  const stage = order.closedAt
    ? "CLOSED"
    : order.status === "CANCELLED"
      ? "CANCELLED"
      : order.status !== "COMPLETED"
        ? "WORK"
        : supervisor
          ? "MANAGEMENT"
          : "SUPERVISOR";
  const owner =
    stage === "WORK"
      ? order.status === "WAITING"
        ? order.blockedOwner?.fullName ||
          order.blockedOwner?.username ||
          "Follow-up owner to be recorded"
        : order.assignedTo?.fullName ||
          order.assignedTo?.username ||
          "Supervisor to assign staff"
      : stage === "SUPERVISOR"
        ? "An independent supervisor or administrator"
        : stage === "MANAGEMENT"
          ? order.managerId &&
            reviews.some((r) => r.actor.id === order.managerId)
            ? "Another independent manager or administrator"
            : `${order.manager?.fullName || order.manager?.username || "A manager"} (independent reviewer required)`
          : null;
  return {
    reviews,
    supervisor,
    management,
    submission,
    stage,
    owner,
    label:
      stage === "CLOSED"
        ? "Closed"
        : stage === "CANCELLED"
          ? "Cancelled"
          : stage === "WORK"
            ? order.status === "WAITING"
              ? "Work blocked"
              : "Technician work"
            : stage === "SUPERVISOR"
              ? "Waiting for supervisor review"
              : "Waiting for manager approval",
  };
}
