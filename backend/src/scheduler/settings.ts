import {z} from "zod";
import type {Prisma} from "../generated/prisma/client.js";
import type {Config} from "../config.js";
export const schedulerSettingsBody=z.object({
  blockedReminderTime:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  blockedReminderEveryDays:z.number().int().min(1).max(365),
  expectedUpdatedAt:z.iso.datetime().nullable(),
}).strict();
export async function readSchedulerSettings(db:Pick<Prisma.TransactionClient,"operationsSettings">,config:Config) {
  const saved=await db.operationsSettings.findUnique({where:{id:"operations"}});
  return {blockedReminderTime:saved?.blockedReminderTime ?? `${String(config.BLOCKED_REMINDER_HOUR ?? 9).padStart(2,"0")}:00`,
    blockedReminderEveryDays:saved?.blockedReminderEveryDays ?? 1,
    updatedAt:saved?.updatedAt ?? null,timeZone:config.OPERATIONS_TIME_ZONE};
}
export function reminderTimeReached(now:Date,timeZone:string,time:string) {
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now);
  const hour=parts.find(p=>p.type==="hour")!.value,minute=parts.find(p=>p.type==="minute")!.value;
  return `${hour}:${minute}`>=time;
}
