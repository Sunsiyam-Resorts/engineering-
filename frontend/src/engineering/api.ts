import {
  requestErrorMessage,
  connectionErrorMessage,
} from "../services/requestError";
import type { Role } from "../authorization";
export type WorkStatus =
  | "OPEN"
  | "IN_PROGRESS"
  | "WAITING"
  | "COMPLETED"
  | "CANCELLED";
export type Priority = "LOW" | "NORMAL" | "HIGH" | "URGENT";
export type Person = {
  id: string;
  username: string;
  fullName?: string;
  role?: Role;
};
export type InspectionResult = "OK" | "DEFECT" | "NA";
export type ItemResult = {
  result?: InspectionResult | null;
  reading?: number | null;
  actions?: string[];
  note?: string;
};
export type Review = {
  id: string;
  round: number;
  decision: "APPROVED" | "RETURNED";
  snapshot?: {
    title: string;
    asset: string;
    photos?: { id: string; caption: string; itemId: string | null }[];
    items: {
      label: string;
      result: InspectionResult | null;
      reading: number | null;
      readingUnit: string;
      note: string;
    }[];
  } | null;
  stage: "TECHNICIAN" | "SUPERVISOR" | "MANAGEMENT";
  actor: Person;
  note: string;
  createdAt: string;
};
export type Check = {
  section: string;
  readingUnit: string;
  result: InspectionResult | null;
  reading: number | null;
  actions: string[];
  id: string;
  label: string;
  required: boolean;
  position: number;
  followUps: {
    id: string;
    number: number;
    title: string;
    status: WorkStatus;
    closedAt: string | null;
  }[];
  _count: { followUps: number };
  checked: boolean;
  note: string;
  checkedAt: string | null;
  checkedBy: Person | null;
};
export type WorkOrder = {
  timeZone?: string;
  id: string;
  number: number;
  title: string;
  asset: string;
  managerId: string | null;
  manager?: Person | null;
  assetId: string | null;
  description: string;
  priority: Priority;
  status: WorkStatus;
  dueAt: string | null;
  assignedToId: string | null;
  assignedTo: Person | null;
  createdBy: Person;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  closedAt: string | null;
  reviewRound: number;
  waitingReason: string;
  blockedReason:
    | "PARTS"
    | "ACCESS"
    | "SPECIALIST"
    | "SHUTDOWN"
    | "OTHER"
    | null;
  blockedOwnerId: string | null;
  blockedOwner?: Person | null;
  blockedFollowUpAt: string | null;
  today?: string;
  assetRecord?: { location: string; department: string } | null;
  submittedById: string | null;
  supervisedById: string | null;
  cancelledAt: string | null;
  sourceItemId: string | null;
  sourceFinding: string;
  sourceItem?: {
    id: string;
    label: string;
    note: string;
    workOrder: { id: string; number: number; title: string };
  } | null;
  planId: string | null;
  plan: { id: string; title: string } | null;
  _count: { items: number; comments: number };
  approvalRequired: boolean;
  reviews?: Review[];
  toolIssues?: (import("./tools").ToolIssue & {
    tool: { id: string; assetTag: string; name: string };
  })[];
  items?: Check[];
  comments?: { id: string; body: string; author: Person; createdAt: string }[];
};
export type ReminderSettings = {blockedReminderTime:string;blockedReminderEveryDays:number;updatedAt:string|null;timeZone:string};
export type Plan = {
  defaultTechnicianId:string|null;
  defaultTechnician?:Person|null;
  updatedAt: string;
  id: string;
  title: string;
  asset: string;
  managerId: string | null;
  manager?: Person | null;
  assetId: string | null;
  description: string;
  intervalDays: number;
  nextDueAt: string;
  lastCompletedAt: string | null;
  active: boolean;
  items?: {
    id: string;
    label: string;
    required: boolean;
    readingUnit: string;
    section: string;
    position: number;
  }[];
  workOrders: { id: string; number: number }[];
  _count: { items?: number; workOrders?: number };
};
export type DashboardData = {
  today: string;
  timeZone: string;
  stats: {
    active: number;
    overdue: number;
    dueMaintenance: number;
    completed: number;
  };
  orders: WorkOrder[];
  plans: Plan[];
  distribution: { status: WorkStatus; count: number }[];
  recent: {
    id: string;
    event: string;
    entityId: string;
    entityType: string;
    actor: string;
    reason: string | null;
    createdAt: string;
  }[];
};
export const statuses: Record<WorkStatus, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  WAITING: "Waiting",
  COMPLETED: "Finished work",
  CANCELLED: "Cancelled",
};
export const priorities: Record<Priority, string> = {
  LOW: "Low",
  NORMAL: "Normal",
  HIGH: "High",
  URGENT: "Urgent",
};
const errors: Record<string, string> = {
  utility_meter_not_found: "This meter was not found.",
  utility_reading_not_found: "This reading was not found for the selected meter.",
  utility_meter_inactive: "This meter is inactive. Ask a coordinator to reactivate it before recording readings.",
  reading_in_future: "Reading time cannot be in the future. Check the date and department timezone.",
  reading_already_recorded: "A reading already exists for this meter and time. Generators allow one reading per hour; use Correct to amend it.",
  water_reading_out_of_order: "A cumulative water reading must fit between the previous and next readings. Check the value and date. Register a new meter log after a reset or replacement.",
  default_technician_unavailable: "Choose an active technician for the maintenance plan, or leave it unassigned.",
  tool_id_conflict: "These tool IDs would conflict with existing IDs. Choose another category code; no changes were saved.",
  tool_id_number_missing: "A legacy tool ID has no trailing number to preserve. Ask the server operator to correct it before changing this category code; no changes were saved.",
  tool_category_required: "Choose a registered tool category.",
  tool_category_inactive: "This category is inactive. Choose an active category.",
  tool_category_not_found: "This tool category was not found.",
  recent_admin_signin_required:
    "For this action, sign in with your administrator account again using an SMS code within the last 15 minutes.",
  integration_key_unavailable:
    "The server encryption key is not ready. Contact the server operator.",
  integration_secret_unavailable:
    "The saved secret could not be opened. Check the private encryption key or enter a replacement token.",
  telegram_token_required:
    "Enter the bot token from your existing BotFather bot.",
  telegram_token_invalid:
    "Telegram rejected this bot token. Check it privately in BotFather and enter it again.",
  telegram_verification_failed:
    "The bot could not be verified with Telegram. Check the token and network connection, then try again.",
  telegram_webhook_configured:
    "This bot already has a webhook configured elsewhere. Use a dedicated bot or remove that webhook before connecting it here.",
  telegram_test_assignment_required:
    "Assign two different people as staff member and task manager before testing.",
  telegram_recipients_not_ready:
    "Both the assigned staff member and manager must connect their own Telegram accounts and opt in first.",
  telegram_not_configured:
    "Your administrator has not configured Telegram delivery yet.",
  telegram_link_expired:
    "This connection expired or belongs to an earlier sign-in. Create a new Telegram connection link.",
  telegram_start_required:
    "Open Telegram and press Start in the bot’s private chat, then refresh this page.",
  telegram_chat_in_use:
    "This private Telegram account is already linked to another staff account.",
  staff_not_found: "This staff account could not be found.",
  username_taken:
    "This username is already in use. Choose another permanent username.",
  staff_number_taken:
    "This staff number is already assigned to another account.",
  self_access_change_forbidden:
    "Ask another administrator to change your access role or deactivate your account.",
  last_administrator: "At least one active administrator must remain.",
  photo_not_found: "This photo is unavailable.",
  photo_in_submission:
    "This photo belongs to a submitted review and must remain in the evidence history.",
  tool_job_assignee_mismatch:
    "Assign this job to the tool holder before linking the issue.",
  condition_unchanged: "Choose a different equipment condition.",
  blocker_details_required:
    "Choose a blocker category, explain the problem, and select a follow-up owner and date.",
  blocker_follow_up_past:
    "Choose today or a future date in the department calendar.",
  blocker_owner_forbidden:
    "Choose yourself or this job’s manager to follow up. A supervisor can assign another person.",
  blocker_owner_unavailable: "Choose an active staff member to follow up.",
  record_version_required:
    "Refresh this job before saving the blocker details.",
  waiting_reason_required:
    "Explain what is blocking this job before putting it on hold.",
  whatsapp_contact_conflict:
    "That WhatsApp number is already assigned to another account.",
  manager_unavailable: "Choose an active manager or administrator as manager.",
  defect_required: "Save a Defect found result before creating a follow-up.",
  follow_up_already_active:
    "This defect already has an active follow-up. Refresh and open that job.",
  defect_has_follow_up:
    "This defect has linked work history. Keep the finding and record the repair in its follow-up.",
  linked_asset_immutable:
    "The asset is fixed for jobs linked to defect follow-ups, preserving their shared equipment history.",
  notification_not_found: "This notification is unavailable.",
  notification_no_recipients:
    "No active recipients are available. Assign a staff member or manager first.",
  asset_unavailable:
    "Choose an active registered asset, or keep this equipment unlinked.",
  asset_not_found: "This asset could not be found.",
  result_reason_required:
    "Record a reason or finding for Defect and N/A results.",
  reading_unit_required:
    "This checklist item has no reading unit. Configure the unit in the template for future jobs.",
  reading_required:
    "Enter the numeric reading and its displayed unit before saving this result.",
  review_not_ready: "Complete the job before recording its reviews.",
  already_reviewed:
    "This stage has already been signed. Refresh the work order.",
  independent_reviewer_required:
    "A different administrator must sign each review, separate from the person completing the work.",
  supervisor_review_required:
    "Record the supervisor review before management approval.",
  tool_not_found: "This tool could not be found.",
  tool_tag_exists:
    "That tool tag is already registered. Give each physical tool a unique tag.",
  tool_unavailable:
    "This tool is under maintenance or retired and cannot be issued.",
  tool_already_issued:
    "This tool is already issued to a staff member. Record its return first.",
  tool_already_returned:
    "This assignment has already been returned. Refresh to see the current history.",
  tool_issue_not_found: "This assignment does not belong to the selected tool.",
  tool_return_date_in_past:
    "The expected return date cannot be before today in the department calendar.",
  tool_still_issued:
    "Record the physical return before moving this tool out of service.",
  tool_record_changed:
    "This tool changed while the form was open. Close the form, refresh and try again.",
  record_changed:
    "This record changed while you were editing it. Close this form, refresh, and try again.",
  record_conflict:
    "This record conflicts with an existing entry. Refresh and try again.",
  authentication_required:
    "Your session has ended. Please sign in again using an SMS code.",
  coordination_required:
    "Supervisor, manager or administrator access is required.",
  review_role_forbidden:
    "Supervisor verification requires a supervisor; closure approval requires a manager. Administrators retain both permissions.",
  administrator_required: "Administrator access is required for this action.",
  work_order_forbidden:
    "Only the assigned staff member or an administrator can update this work order.",
  assignment_forbidden:
    "You can only assign work to yourself. Ask an administrator to assign another staff member.",
  assignee_not_found:
    "That staff account is unavailable. Choose an active staff member.",
  checklist_incomplete:
    "Complete all required checklist items before closing this work order.",
  invalid_status_transition: "Start the work order before completing it.",
  work_order_closed: "This work order is closed and can no longer be edited.",
  start_work_first:
    "Start the work order before updating its checklist. Closed work orders cannot be changed.",
  maintenance_already_active:
    "This plan already has an active work order. Open the existing job instead.",
  maintenance_plan_paused:
    "This maintenance plan is paused. Ask an administrator to resume it.",
  work_order_not_found: "This work order could not be found.",
  maintenance_plan_not_found: "This maintenance plan could not be found.",
  invalid_request:
    "Check the entered fields, dates and required items, then try again.",
  rate_limited: "Too many requests. Please wait a minute and try again.",
  origin_rejected: "This request did not come from an authorized origin.",
};
export async function engineeringApi<T>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch("/api/engineering" + path, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  }).catch((error: unknown) => {
    if (signal?.aborted) throw error;
    throw new Error(connectionErrorMessage);
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    if (response.status === 401)
      window.dispatchEvent(new Event("session-expired"));
    throw new Error(requestErrorMessage(response.status, data?.error, errors));
  }
  if (method !== "GET")
    window.dispatchEvent(new Event("notifications-changed"));
  return response.json();
}
export const workNumber = (number: number) =>
  "WO-" + String(number).padStart(4, "0");
export function dateLabel(value: string | null | undefined) {
  return value
    ? new Date(value.slice(0, 10) + "T12:00:00").toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "No due date";
}
export const overdue = (order: WorkOrder, today: string) =>
  !!order.dueAt &&
  order.dueAt.slice(0, 10) < today &&
  ["OPEN", "IN_PROGRESS", "WAITING"].includes(order.status);

export function timestampLabel(
  value: string | null | undefined,
  timeZone = "Indian/Maldives",
  withTime = false,
) {
  return value
    ? new Date(value).toLocaleString("en-GB", {
        timeZone,
        day: "numeric",
        month: "short",
        year: "numeric",
        ...(withTime ? ({ hour: "2-digit", minute: "2-digit" } as const) : {}),
      })
    : "Not recorded";
}
