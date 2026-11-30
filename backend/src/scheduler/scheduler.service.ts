import {remindMissingReadings} from "./reading-reminders.js";
import {readSchedulerSettings,reminderTimeReached} from "./settings.js";
import type { AuthService } from "../auth/auth.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import { todayValue } from "../engineering/engineering.schemas.js";
import { notifyWork } from "../notifications/notifications.service.js";
import { maintenanceOrderData } from "./maintenance-order.js";
const active = ["OPEN","IN_PROGRESS","WAITING"] as const;
export class OperationsScheduler {
  constructor(private auth:AuthService) {}
  private async actor(tx:Prisma.TransactionClient) {
    // An inactive service identity cannot authenticate or receive assignments/messages.
    const user = await tx.user.upsert({where:{username:"system-scheduler"},
      create:{username:"system-scheduler",fullName:"Automatic scheduler",active:false,role:"TECHNICIAN"},update:{}});
    if (user.active || user.phoneNumber || user.role !== "TECHNICIAN") throw new Error("Scheduler identity is unavailable");
    return user.id;
  }
  private channels() { return {whatsapp:this.auth.config.WHATSAPP_ENABLED,telegram:this.auth.config.TELEGRAM_ENABLED}; }
  async runOnce(now=new Date()) {
    const today = todayValue(this.auth.config.OPERATIONS_TIME_ZONE,now);
    let created=0, reminded=0, failed=0;
    // Paginate by stable UUID, so a paused/unavailable plan cannot starve later plans.
    let cursor:string|undefined;
    while(true) {
      const plans=await this.auth.db.maintenancePlan.findMany({
        where:{active:true,nextDueAt:{lte:today},...(cursor ? {id:{gt:cursor}} : {})},
        select:{id:true},orderBy:{id:"asc"},take:100,
      });
      if(!plans.length) break;
      for(const candidate of plans) {
        try { if(await this.generate(candidate.id,today)) created++; }
        catch { failed++; console.error("Scheduled maintenance creation failed; it will be retried."); }
      }
      cursor=plans[plans.length-1]!.id;
    }
    const settings=await readSchedulerSettings(this.auth.db,this.auth.config);
    if(reminderTimeReached(now,settings.timeZone,settings.blockedReminderTime)) {
      cursor=undefined;
      while(true) {
        const orders:{id:string}[]=await this.auth.db.workOrder.findMany({where:{status:"WAITING",blockedFollowUpAt:{lte:today},
          OR:[{blockedReminderSentOn:null},{blockedReminderSentOn:{lt:today}}],...(cursor ? {id:{gt:cursor}} : {})},
          select:{id:true},orderBy:{id:"asc"},take:100});
        if(!orders.length) break;
        for(const candidate of orders) {
          try {if(await this.remind(candidate.id,today,now)) reminded++;}
          catch {failed++;console.error("Blocked follow-up reminder failed; it will be retried.");}
        }
        cursor=orders[orders.length-1]!.id;
      }
    }
    const readingReminders=await remindMissingReadings(this.auth,now,tx=>this.actor(tx));
    reminded+=readingReminders.reminded;failed+=readingReminders.failed;
    const state={heartbeatAt:new Date(),lastErrorCode:failed ? "SCHEDULER_CYCLE_FAILED" : null,...(!failed ? {lastSucceededAt:new Date()} : {})};
    await this.auth.db.schedulerState.upsert({where:{id:"operations"},create:{id:"operations",...state},update:state});
    return {created,reminded,failed};
  }
  private async generate(id:string,today:Date) {
    return this.auth.db.$transaction(async tx => {
      const locked=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "MaintenancePlan" WHERE id=${id}::uuid FOR UPDATE SKIP LOCKED`;
      if(!locked.length) return false;
      const plan=await tx.maintenancePlan.findUnique({where:{id},include:{items:{orderBy:{position:"asc"}},defaultTechnician:true}});
      if(!plan?.active || plan.nextDueAt > today) return false;
      if(await tx.workOrder.findFirst({where:{planId:id,OR:[{status:{in:[...active]}},{scheduledFor:plan.nextDueAt}]},select:{id:true}})) return false;
      if(plan.assetId) {
        await tx.$queryRaw`SELECT id FROM "Asset" WHERE id=${plan.assetId}::uuid FOR UPDATE`;
        if(!await tx.asset.findFirst({where:{id:plan.assetId,active:true}})) return false;
      }
      const actorId=await this.actor(tx);
      const assignedToId=plan.defaultTechnician?.active && plan.defaultTechnician.role === "TECHNICIAN" ? plan.defaultTechnician.id : null;
      const order=await tx.workOrder.create({data:{...maintenanceOrderData(plan,actorId,assignedToId),scheduledFor:plan.nextDueAt}});
      await notifyWork(tx,this.channels(),actorId,order,"MAINTENANCE_SCHEDULED",`Scheduled maintenance due ${plan.nextDueAt.toISOString().slice(0,10)}: ${order.title}.${assignedToId ? " Assigned to the plan’s default technician." : " Assign a technician."}`);
      await tx.auditLog.create({data:{event:"maintenance_automatically_scheduled",actorId,entityType:"work_order",entityId:order.id,ip:"system-scheduler",reason:`plan:${id}; due:${plan.nextDueAt.toISOString().slice(0,10)}`}});
      return true;
    });
  }
  private async remind(id:string,today:Date,now:Date) {
    return this.auth.db.$transaction(async tx => {
      const locked=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "WorkOrder" WHERE id=${id}::uuid FOR UPDATE SKIP LOCKED`;
      if(!locked.length) return false;
      const order=await tx.workOrder.findUnique({where:{id}});
      if(!order || order.status!=="WAITING" || !order.blockedFollowUpAt || order.blockedFollowUpAt>today ||
         (order.blockedReminderSentOn && order.blockedReminderSentOn>=today)) return false;
      const settings=await readSchedulerSettings(tx,this.auth.config);
      if(!reminderTimeReached(now,settings.timeZone,settings.blockedReminderTime)) return false;
      if(order.blockedReminderSentOn && Math.round((today.getTime()-order.blockedReminderSentOn.getTime())/86400000)<settings.blockedReminderEveryDays) return false;
      const actorId=await this.actor(tx);
      const due=order.blockedFollowUpAt.toISOString().slice(0,10);
      const count=await notifyWork(tx,this.channels(),actorId,order,"BLOCKED_FOLLOW_UP",
        `${order.title}: blocked-work follow-up ${order.blockedFollowUpAt<today ? "overdue since" : "due today,"} ${due}. ${order.waitingReason}`,
        order.blockedOwnerId ? [order.blockedOwnerId] : [],order.blockedFollowUpAt);
      if(!count) return false;
      await tx.workOrder.update({where:{id},data:{blockedReminderSentOn:today}});
      await tx.auditLog.create({data:{event:"blocked_follow_up_reminded",actorId,entityType:"work_order",entityId:id,ip:"system-scheduler",reason:`follow-up:${due}; reminder:${today.toISOString().slice(0,10)}`}});
      return true;
    });
  }
}
