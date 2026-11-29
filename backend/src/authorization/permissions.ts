// Keep account/card administration separate from operational coordination.
export const coordinatorRoles = ["ADMIN", "SUPERVISOR", "MANAGER"] as const;
export const managerRoles = ["ADMIN", "MANAGER"] as const;
export const canCoordinate = (role: string | undefined) =>
  coordinatorRoles.some((value) => value === role);
export const canReviewStage = (
  role: string | undefined,
  stage: "SUPERVISOR" | "MANAGEMENT",
) =>
  role === "ADMIN" ||
  role === (stage === "SUPERVISOR" ? "SUPERVISOR" : "MANAGER");
export const canReview = canCoordinate;
