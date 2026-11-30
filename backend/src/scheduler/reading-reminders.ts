import type {AuthService} from "../auth/auth.service.js";
import type {Prisma} from "../generated/prisma/client.js";
import type {Database} from "../database/client.js";
import {notifyRecipients} from "../notifications/notifications.service.js";
type Schedule={reminderEnabled:boolean;reminderFirstDueAt:Date|null;readingEveryHours:number};
export function readingWindow(meter:Schedule,now:Date){
  if(!meter.reminderEnabled || !meter.reminderFirstDueAt || now<meter.reminderFirstDueAt) return null;
  const interval=meter.readingEveryHours*3600000;
  const end=new Date(meter.reminderFirstDueAt.getTime()+Math.floor((now.getTime()-meter.reminderFirstDueAt.getTime())/interval)*interval);
  return {start:new Date(end.getTime()-interval),end};
}
export async function readingRecipients(db:Pick<Database,"user">|Prisma.TransactionClient,technicianId:string|null){
  const technician=technicianId ? await db.user.findFirst({where:{id:technicianId,active:true,role:"TECHNICIAN"},select:{id:true}}):null;
  return technician ? [technician.id] : (await db.user.findMany({where:{active:true,role:{in:["ADMIN","MANAGER","SUPERVISOR"]}},select:{id:true}})).map(u=>u.id);
}
export async function remindMissingReadings(auth:AuthService,now:Date,actor:(tx:Prisma.TransactionClient)=>Promise<string>){
  let reminded=0,failed=0,cursor:string|undefined;
  while(true){
    const meters:{id:string}[]=await auth.db.utilityMeter.findMany({where:{active:true,reminderEnabled:true,reminderFirstDueAt:{lte:now},...(cursor?{id:{gt:cursor}}:{})},select:{id:true},orderBy:{id:"asc"},take:100});
    if(!meters.length) break;
    for(const {id} of meters) try{
      const sent=await auth.db.$transaction(async tx=>{
        const locked=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "UtilityMeter" WHERE id=${id}::uuid FOR UPDATE SKIP LOCKED`;
        if(!locked.length)return false;
        const meter=await tx.utilityMeter.findUnique({where:{id},include:{asset:true}});
        if(!meter?.active || !meter.asset.active) return false;
        const period=readingWindow(meter,now);
        if(!period || (meter.lastRemindedAt && now.getTime()-meter.lastRemindedAt.getTime()<meter.reminderEveryMinutes*60000)) return false;
        if(await tx.utilityReading.findFirst({where:{meterId:id,observedAt:{gte:period.start,lt:period.end}},select:{id:true}}))return false;
        const recipients=await readingRecipients(tx,meter.responsibleTechnicianId);
        if(!recipients.length)return false;
        const actorId=await actor(tx);
        const format=(date:Date)=>new Intl.DateTimeFormat("en-GB",{timeZone:auth.config.OPERATIONS_TIME_ZONE,dateStyle:"medium",timeStyle:"short"}).format(date);
        const count=await notifyRecipients(tx,{whatsapp:auth.config.WHATSAPP_ENABLED,telegram:auth.config.TELEGRAM_ENABLED},actorId,recipients,
          {meterId:id,meterPeriodStart:period.start,meterPeriodEnd:period.end,meterScheduleVersion:meter.reminderVersion},"MISSING_UTILITY_READING",
          `${meter.code} · ${meter.name}: missing ${meter.kind==="GENERATOR"?"generator kW":"water-meter"} reading for ${format(period.start)} – ${format(period.end)} (${auth.config.OPERATIONS_TIME_ZONE}). Enter a reading observed within this interval.${recipients.includes(meter.responsibleTechnicianId ?? "") ? "":" The assigned technician is unavailable; assign an active technician."}`);
        if(!count)return false;
        await tx.utilityMeter.update({where:{id},data:{lastRemindedAt:now}});
        await tx.auditLog.create({data:{actorId,event:"missing_utility_reading_reminded",entityType:"asset",entityId:meter.assetId,ip:"system-scheduler",reason:`${meter.code}: ${period.start.toISOString()} – ${period.end.toISOString()}`}});
        return true;
      });
      if(sent)reminded++;
    }catch{failed++;console.error("Missing utility reading reminder failed; it will be retried.");}
    cursor=meters[meters.length-1]!.id;
  }
  return {reminded,failed};
}
export async function readingReminderIsCurrent(db:Database,n:{meterId?:string|null;meterPeriodStart?:Date|null;meterPeriodEnd?:Date|null;meterScheduleVersion?:number|null;recipientId:string},now=new Date()){
  if(!n.meterId || !n.meterPeriodStart || !n.meterPeriodEnd)return false;
  const meter=await db.utilityMeter.findUnique({where:{id:n.meterId},include:{asset:true}});
  if(!meter?.active || !meter.asset.active || meter.reminderVersion!==n.meterScheduleVersion)return false;
  const period=readingWindow(meter,now);
  if(!period || period.start.getTime()!==n.meterPeriodStart.getTime() || period.end.getTime()!==n.meterPeriodEnd.getTime())return false;
  if(!(await readingRecipients(db,meter.responsibleTechnicianId)).includes(n.recipientId))return false;
  return !await db.utilityReading.findFirst({where:{meterId:meter.id,observedAt:{gte:period.start,lt:period.end}},select:{id:true}});
}
