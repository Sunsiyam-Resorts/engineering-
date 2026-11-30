import type { Person, WorkStatus } from "./api";
export type Inbox = {
  notifications: {
    id: string;
    kind: string;
    message: string;
    createdAt: string;
    readAt: string | null;
    actor: Person;
    workOrder: {
      id: string;
      number: number;
      title: string;
      status: WorkStatus;
    }|null;
    meter:{id:string;code:string;name:string}|null;
    telegram?: {
      status: string;
      attempts: number;
      lastErrorCode: string | null;
    } | null;
    whatsapp?: {
      status: string;
      attempts: number;
      lastErrorCode: string | null;
    } | null;
  }[];
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
  timeZone: string;
};
