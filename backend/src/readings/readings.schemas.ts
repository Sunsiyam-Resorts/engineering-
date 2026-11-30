import {z} from "zod";
const name=z.string().trim().min(1).max(160);
export const meterCreate=z.object({
  code:z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9._/-]{0,39}$/),
  name,kind:z.enum(["GENERATOR","WATER"]),unit:z.enum(["KW","M3","L"]),assetId:z.uuid(),
}).strict().refine(v=>v.kind==="GENERATOR" ? v.unit==="KW" : v.unit!=="KW");
export const meterUpdate=z.object({name,active:z.boolean(),expectedUpdatedAt:z.iso.datetime()}).strict();
const value=z.preprocess(v=>typeof v==="number" ? String(v) : v,z.string().regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,3})?$/));
export const readingCreate=z.object({observedAt:z.iso.datetime({offset:true}),value,note:z.string().trim().max(1000).default("")}).strict();
export const readingUpdate=readingCreate.extend({reason:z.string().trim().min(1).max(1000),expectedUpdatedAt:z.iso.datetime()}).strict();
export const meterQuery=z.object({kind:z.enum(["GENERATOR","WATER"]).optional(),assetId:z.uuid().optional(),
  active:z.enum(["true","false"]).optional(),search:z.string().trim().max(160).default(""),page:z.coerce.number().int().min(1).max(100000).default(1)}).strict();
export const readingQuery=z.object({from:z.iso.datetime({offset:true}).optional(),to:z.iso.datetime({offset:true}).optional(),
  page:z.coerce.number().int().min(1).max(100000).default(1)}).strict().refine(q=>!q.from || !q.to || new Date(q.from)<new Date(q.to));
export type MeterCreate=z.infer<typeof meterCreate>;
export type MeterUpdate=z.infer<typeof meterUpdate>;
export type ReadingCreate=z.infer<typeof readingCreate>;
export type ReadingUpdate=z.infer<typeof readingUpdate>;

export const meterReminders=z.object({
  reminderEnabled:z.boolean(),responsibleTechnicianId:z.uuid().nullable(),
  reminderFirstDueAt:z.iso.datetime({offset:true}).nullable(),
  readingEveryHours:z.number().int().min(1).max(8760),
  reminderEveryMinutes:z.number().int().min(15).max(10080),
  expectedUpdatedAt:z.iso.datetime(),
}).strict().refine(v=>!v.reminderEnabled || (v.responsibleTechnicianId && v.reminderFirstDueAt),{message:"Enabled reminders require a technician and first check time"});
export type MeterReminders=z.infer<typeof meterReminders>;
