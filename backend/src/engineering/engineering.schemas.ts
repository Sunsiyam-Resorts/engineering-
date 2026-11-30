import { z } from "zod";
export const status = z.enum([
  "OPEN",
  "IN_PROGRESS",
  "WAITING",
  "COMPLETED",
  "CANCELLED",
]);
export const priority = z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]);
const title = z.string().trim().min(1).max(160);
const description = z.string().trim().max(5000);
export const checklist = z
  .array(
    z
      .object({
        label: z.string().trim().min(1).max(300),
        section: z.string().trim().max(80).default(""),
        required: z.boolean().default(true),
        readingUnit: z.string().trim().max(30).default(""),
      })
      .strict(),
  )
  .min(1)
  .max(50);
export const planBody = z
  .object({
    defaultTechnicianId: z.uuid().nullable().optional(),
    title,
    asset: title,
    assetId: z.uuid().nullable().optional(),
    managerId: z.uuid().nullable().optional(),
    description: description.default(""),
    intervalDays: z.number().int().min(1).max(3650),
    nextDueAt: z.iso.date(),
    items: checklist,
  })
  .strict();
export const planUpdate = planBody
  .omit({ description: true })
  .partial()
  .extend({
    description: description.optional(),
    active: z.boolean().optional(),
    expectedUpdatedAt: z.iso.datetime().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0);
export const workBody = z
  .object({
    title,
    asset: title,
    assetId: z.uuid().nullable().optional(),
    managerId: z.uuid().nullable().optional(),
    description: description.default(""),
    priority: priority.default("NORMAL"),
    dueAt: z.iso.date().nullable().optional(),
    assignedToId: z.uuid().nullable().optional(),
    items: checklist.optional(),
  })
  .strict();
export const workUpdate = z
  .object({
    title: title.optional(),
    asset: title.optional(),
    assetId: z.uuid().nullable().optional(),
    managerId: z.uuid().nullable().optional(),
    description: description.optional(),
    priority: priority.optional(),
    dueAt: z.iso.date().nullable().optional(),
    assignedToId: z.uuid().nullable().optional(),
    status: status.optional(),
    waitingReason: z.string().trim().min(1).max(2000).optional(),
    blockedReason: z
      .enum(["PARTS", "ACCESS", "SPECIALIST", "SHUTDOWN", "OTHER"])
      .optional(),
    blockedOwnerId: z.uuid().optional(),
    blockedFollowUpAt: z.iso.date().optional(),
    expectedUpdatedAt: z.iso.datetime().optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0);
export const workQuery = z
  .object({
    sourceItemId: z.uuid().optional(),
    planId: z.uuid().optional(),
    assetId: z.uuid().optional(),
    active: z.literal("true").optional(),
    overdue: z.literal("true").optional(),
    review: z.enum(["PENDING", "APPROVED"]).optional(),
    search: z.string().trim().max(160).optional(),
    status: status.optional(),
    priority: priority.optional(),
    assignedTo: z
      .union([z.literal("me"), z.literal("unassigned"), z.uuid()])
      .optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
export const dateValue = (value: string) => new Date(value + "T00:00:00.000Z");
export function todayValue(timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = (type: string) =>
    parts.find((part) => part.type === type)!.value;
  return dateValue(`${value("year")}-${value("month")}-${value("day")}`);
}
export type PlanBody = z.infer<typeof planBody>;
export type PlanUpdate = z.infer<typeof planUpdate>;
export type WorkBody = z.infer<typeof workBody>;
export type WorkUpdate = z.infer<typeof workUpdate>;
export type WorkQuery = z.infer<typeof workQuery>;

export const itemUpdate = z
  .object({
    checked: z.boolean().optional(),
    result: z.enum(["OK", "DEFECT", "NA"]).nullable().optional(),
    reading: z.number().finite().min(-1e12).max(1e12).nullable().optional(),
    actions: z
      .array(
        z.enum([
          "INSPECTED",
          "CLEANED",
          "LUBRICATED",
          "ADJUSTED",
          "REPAIRED",
          "REPLACED",
        ]),
      )
      .max(6)
      .optional(),
    note: z.string().trim().max(2000).optional(),
  })
  .strict()
  .refine(
    (body) =>
      Object.keys(body).length > 0 &&
      !(body.checked !== undefined && body.result !== undefined),
  );
export type ItemUpdate = z.infer<typeof itemUpdate>;

export const followUpBody = workBody
  .pick({
    title: true,
    description: true,
    priority: true,
    dueAt: true,
    assignedToId: true,
    managerId: true,
  })
  .strict();
export type FollowUpBody = z.infer<typeof followUpBody>;
