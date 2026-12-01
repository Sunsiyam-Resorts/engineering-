import type { Person } from "./api";
export type ServiceStatus = "ACTIVE" | "MAINTENANCE" | "RETIRED";
export type ToolIssue = {
  id: string;
  toolId: string;
  workOrderId: string | null;
  workOrder?: { id: string; number: number; title: string } | null;
  staffId: string;
  staff: Person;
  issuedBy: Person;
  issuedAt: string;
  expectedReturnAt: string | null;
  issueNote: string;
  returnedAt: string | null;
  receivedBy: Person | null;
  returnCondition: "GOOD" | "DAMAGED" | null;
  returnNote: string;
};
export type Tool = {
  id: string;
  assetTag: string;
  name: string;
  category: string;
  categoryId: string;
  modelNumber: string;
  serialNumber: string;
  description: string;
  serviceStatus: ServiceStatus;
  createdAt: string;
  updatedAt: string;
  currentIssue: ToolIssue | null;
};
export type ToolsData = {
  tools: Tool[];
  total: number;
  page: number;
  limit: number;
  today: string;
  timeZone: string;
  stats: {
    total: number;
    available: number;
    issued: number;
    overdue: number;
    maintenance: number;
    retired: number;
  };
};
export type ToolDetailData = {
  tool: Tool;
  issues: ToolIssue[];
  total: number;
  page: number;
  limit: number;
  today: string;
  timeZone: string;
};
export const toolStatuses = {
  AVAILABLE: "Available",
  ISSUED: "Issued",
  OVERDUE: "Overdue",
  MAINTENANCE: "Maintenance",
  RETIRED: "Retired",
};
export const toolStatus = (tool: Tool) =>
  tool.currentIssue
    ? "ISSUED"
    : tool.serviceStatus === "ACTIVE"
      ? "AVAILABLE"
      : tool.serviceStatus;
export const issueOverdue = (issue: ToolIssue, today: string) =>
  !issue.returnedAt &&
  !!issue.expectedReturnAt &&
  issue.expectedReturnAt.slice(0, 10) < today;

export type ToolCategory = {
  id:string; name:string; code:string; active:boolean; updatedAt:string;
  _count:{tools:number};
};
export type ToolCategories = {categories:ToolCategory[]};
