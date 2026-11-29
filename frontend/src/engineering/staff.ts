import type { Role } from "../authorization";
export type Staff = {
  id: string;
  username: string;
  fullName: string;
  staffNumber: string | null;
  jobTitle: string;
  department: string;
  email: string;
  role: Role;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: {
    credentials: number;
    assignedWorkOrders: number;
    toolHoldings: number;
    managedWorkOrders?: number;
    managedPlans?: number;
  };
};
export type StaffList = {
  users: Staff[];
  total: number;
  page: number;
  limit: number;
  stats: { active: number; inactive: number; admins: number };
};
export type StaffDetail = Staff & {
  timeZone: string;
  activeSessions: number;
  credentials: {
    id: string;
    label: string;
    kind: string;
    createdAt: string;
    lastUsedAt: string | null;
    revokedAt: string | null;
  }[];
  assignedWorkOrders: {
    id: string;
    number: number;
    title: string;
    status: string;
  }[];
  toolHoldings: {
    id: string;
    tool: { id: string; assetTag: string; name: string };
    issuedAt: string;
    expectedReturnAt: string | null;
  }[];
};
