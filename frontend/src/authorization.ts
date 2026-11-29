export type Role = "TECHNICIAN" | "SUPERVISOR" | "MANAGER" | "ADMIN";
export const roleLabels: Record<Role, string> = {
  TECHNICIAN: "Technician",
  SUPERVISOR: "Supervisor",
  MANAGER: "Manager",
  ADMIN: "Administrator",
};
export const roleLabel = (role?: string) =>
  roleLabels[role as Role] ?? "Technician";
export const canCoordinate = (role?: string) =>
  ["SUPERVISOR", "MANAGER", "ADMIN"].includes(role ?? "");
export const isManager = (role?: string) =>
  role === "MANAGER" || role === "ADMIN";
export const canReviewStage = (
  role: string | undefined,
  stage: "SUPERVISOR" | "MANAGEMENT",
) =>
  role === "ADMIN" ||
  role === (stage === "SUPERVISOR" ? "SUPERVISOR" : "MANAGER");
