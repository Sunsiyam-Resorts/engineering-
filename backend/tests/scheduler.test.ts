import {beforeAll,beforeEach,afterAll,describe,it,expect,vi} from "vitest";
import {createDatabase} from "../src/database/client.js";
import {AuthService} from "../src/auth/auth.service.js";
import type {Config} from "../src/config.js";
import {OperationsScheduler} from "../src/scheduler/scheduler.service.js";
import {scheduledReminderIsCurrent} from "../src/scheduler/reminder-validity.js";
import {WhatsAppWorker} from "../src/notifications/whatsapp.worker.js";
import {TelegramWorker} from "../src/notifications/telegram.worker.js";
const url=process.env.TEST_DATABASE_URL;
if(!url || !new URL(url).pathname.endsWith("_test")) throw new Error("Use a dedicated TEST_DATABASE_URL ending _test; tests erase data.");
const db=createDatabase(url);
const config:Config={NODE_ENV:"test",DATABASE_URL:url,REDIS_URL:"redis://localhost:6379/15",APP_ORIGIN:"http://localhost:5173",PORT:3000,
  OPERATIONS_TIME_ZONE:"Indian/Maldives",TRUST_PROXY_HOPS:0,WHATSAPP_ENABLED:false,TELEGRAM_ENABLED:false};
const auth=new AuthService(db,{put:async()=>{},take:async()=>null,hit:async()=>0},config);
const scheduler=new OperationsScheduler(auth);
const morning=new Date("2026-11-30T04:00:00Z"); // 09:00 Maldives
let manager:Awaited<ReturnType<typeof db.user.create>>,tech:typeof manager,owner:typeof manager;
beforeAll(()=>db.$connect());afterAll(()=>db.$disconnect());
beforeEach(async()=>{
  await db.$executeRawUnsafe('TRUNCATE TABLE "User" CASCADE');
  await db.utilityReadingChange.deleteMany();await db.utilityReading.deleteMany();await db.utilityMeter.deleteMany();
  await db.asset.deleteMany();await db.operationsSettings.deleteMany();await db.schedulerState.deleteMany();await db.auditLog.deleteMany();
  config.WHATSAPP_ENABLED=false;config.TELEGRAM_ENABLED=false;config.OPERATIONS_TIME_ZONE="Indian/Maldives";config.BLOCKED_REMINDER_HOUR=9;
  manager=await db.user.create({data:{username:"manager",role:"MANAGER"}});
  tech=await db.user.create({data:{username:"technician"}});
  owner=await db.user.create({data:{username:"follow-up-owner"}});
});
async function plan(extra:object={}){
  return db.maintenancePlan.create({data:{title:"Monthly pump service",asset:"Pump 01",description:"Inspect and lubricate",managerId:manager.id,
    intervalDays:30,nextDueAt:new Date("2026-11-30"),items:{create:[{position:0,label:"Pressure",readingUnit:"bar",section:"Hydraulics",required:true}]},...extra}});
}
async function blocked(extra:object={}){
  return db.workOrder.create({data:{title:"Awaiting pump seal",asset:"Pump 01",createdById:manager.id,managerId:manager.id,assignedToId:tech.id,
    status:"WAITING",waitingReason:"Seal required",blockedReason:"PARTS",blockedOwnerId:owner.id,blockedFollowUpAt:new Date("2026-11-30"),...extra}});
}
async function categorylessRun(planId:string,extra:object={}){
  return db.workOrder.create({data:{title:"Manual run",asset:"Pump 01",createdById:manager.id,planId,...extra}});
}
describe("automatic recurring maintenance",()=>{
  it("creates one due unassigned job with a checklist snapshot, notifications and system audit",async()=>{
    const p=await plan();
    expect(await scheduler.runOnce(morning)).toEqual({created:1,reminded:0,failed:0});
    const order=await db.workOrder.findFirstOrThrow({where:{planId:p.id},include:{items:true,createdBy:true}});
    expect(order).toMatchObject({title:p.title,status:"OPEN",assignedToId:null,managerId:manager.id,approvalRequired:true,scheduledFor:p.nextDueAt,dueAt:p.nextDueAt});
    expect(order.items[0]).toMatchObject({label:"Pressure",readingUnit:"bar",section:"Hydraulics",required:true});
    expect(order.createdBy).toMatchObject({username:"system-scheduler",active:false,phoneNumber:null});
    expect(await db.notification.count({where:{workOrderId:order.id,kind:"MAINTENANCE_SCHEDULED",recipientId:manager.id}})).toBe(1);
    expect(await db.auditLog.count({where:{event:"maintenance_automatically_scheduled",entityId:order.id}})).toBe(1);
    expect((await db.maintenancePlan.findUniqueOrThrow({where:{id:p.id}})).nextDueAt).toEqual(p.nextDueAt);
    expect((await scheduler.runOnce(morning)).created).toBe(0);
  });
  it("catches up after downtime without creating a backlog or duplicates across workers",async()=>{
    const p=await plan({nextDueAt:new Date("2026-08-01")});
    await Promise.all([scheduler.runOnce(morning),new OperationsScheduler(auth).runOnce(morning)]);
    expect(await db.workOrder.count({where:{planId:p.id}})).toBe(1);
    expect((await scheduler.runOnce(morning)).created).toBe(0);
  });
  it("skips future, paused, inactive-asset plans and manual active runs",async()=>{
    await plan({active:false});await plan({nextDueAt:new Date("2026-12-01")});
    const asset=await db.asset.create({data:{assetTag:"INACTIVE",name:"Offline pump",active:false}});
    await plan({assetId:asset.id});
    const p=await plan();await categorylessRun(p.id);
    expect((await scheduler.runOnce(morning)).created).toBe(0);
    expect(await db.workOrder.count()).toBe(1);
  });
  it("does not recreate a cancelled automatic occurrence and creates the next scheduled date",async()=>{
    const p=await plan();await scheduler.runOnce(morning);
    await db.workOrder.updateMany({where:{planId:p.id},data:{status:"CANCELLED",cancelledAt:morning}});
    expect((await scheduler.runOnce(morning)).created).toBe(0);
    await db.maintenancePlan.update({where:{id:p.id},data:{nextDueAt:new Date("2026-12-30")}});
    expect((await scheduler.runOnce(new Date("2026-12-30T04:00Z"))).created).toBe(1);
    expect(await db.workOrder.count({where:{planId:p.id}})).toBe(2);
  });
  it("uses the department date across the UTC midnight boundary",async()=>{
    await plan({nextDueAt:new Date("2026-12-01")});
    expect((await scheduler.runOnce(new Date("2026-11-30T18:59:59Z"))).created).toBe(0);
    expect((await scheduler.runOnce(new Date("2026-11-30T19:00:00Z"))).created).toBe(1);
  });
  it("serializes a manual creation against scheduler creation using the existing plan lock",async()=>{
    const p=await plan();
    await Promise.all([scheduler.runOnce(morning),db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "MaintenancePlan" WHERE id=${p.id}::uuid FOR UPDATE`;
      if(!await tx.workOrder.findFirst({where:{planId:p.id,status:{in:["OPEN","IN_PROGRESS","WAITING"]}}}))
        await tx.workOrder.create({data:{title:"Manual",asset:p.asset,planId:p.id,createdById:tech.id}});
    })]);
    expect(await db.workOrder.count({where:{planId:p.id}})).toBe(1);
  });
});
describe("scheduled blocked-work reminders",()=>{
  it("waits until 9am local, sends to current owner/technician/manager, and deduplicates daily",async()=>{
    const order=await blocked();
    expect((await scheduler.runOnce(new Date("2026-11-30T03:59:59Z"))).reminded).toBe(0);
    expect((await scheduler.runOnce(morning)).reminded).toBe(1);
    const notifications=await db.notification.findMany({where:{workOrderId:order.id,kind:"BLOCKED_FOLLOW_UP"}});
    expect(notifications.map(n=>n.recipientId).sort()).toEqual([manager.id,tech.id,owner.id].sort());
    expect(notifications.every(n=>n.followUpDate?.toISOString().slice(0,10)==="2026-11-30")).toBe(true);
    expect((await scheduler.runOnce(new Date("2026-11-30T12:00Z"))).reminded).toBe(0);
    expect((await scheduler.runOnce(new Date("2026-12-01T04:00Z"))).reminded).toBe(1);
    expect(await db.notification.count({where:{kind:"BLOCKED_FOLLOW_UP"}})).toBe(6);
  });
  it("sends one catch-up reminder after downtime and cannot duplicate across workers",async()=>{
    await blocked({blockedFollowUpAt:new Date("2026-10-01")});
    await Promise.all([scheduler.runOnce(morning),new OperationsScheduler(auth).runOnce(morning)]);
    expect(await db.auditLog.count({where:{event:"blocked_follow_up_reminded"}})).toBe(1);
    expect(await db.notification.count({where:{kind:"BLOCKED_FOLLOW_UP"}})).toBe(3);
  });
  it("skips future, resumed, cancelled, completed and unstructured legacy blockers",async()=>{
    await blocked({blockedFollowUpAt:new Date("2026-12-01")});
    for(const status of ["IN_PROGRESS","CANCELLED","COMPLETED"] as const) await blocked({status});
    await blocked({blockedFollowUpAt:null,blockedOwnerId:null});
    expect((await scheduler.runOnce(morning)).reminded).toBe(0);
  });
  it("uses active management fallback and never notifies an inactive owner",async()=>{
    await blocked();await db.user.update({where:{id:owner.id},data:{active:false}});
    await db.user.update({where:{id:manager.id},data:{active:false}});
    const fallback=await db.user.create({data:{username:"fallback",role:"ADMIN"}});
    await scheduler.runOnce(morning);
    const notifications=await db.notification.findMany({where:{kind:"BLOCKED_FOLLOW_UP"}});
    expect(notifications.map(n=>n.recipientId).sort()).toEqual([tech.id,fallback.id].sort());
  });
  it("keeps the reminder retryable if its transaction fails",async()=>{
    const order=await blocked();
    const original=notifyFailure();
    expect((await scheduler.runOnce(morning)).failed).toBe(1);
    original.mockRestore();
    expect((await db.workOrder.findUniqueOrThrow({where:{id:order.id}})).blockedReminderSentOn).toBeNull();
    expect((await scheduler.runOnce(morning)).reminded).toBe(1);
  });
  it("suppresses queued messages after resuming work or moving the follow-up date",async()=>{
    config.WHATSAPP_ENABLED=true;config.TELEGRAM_ENABLED=true;
    await db.whatsAppContact.create({data:{userId:owner.id,number:"+9607000001",optedIn:true}});
    await db.telegramContact.create({data:{userId:owner.id,botId:"test-bot",chatId:"123",optedIn:true}});
    const order=await blocked();await scheduler.runOnce(morning);
    await db.workOrder.update({where:{id:order.id},data:{status:"IN_PROGRESS"}});
    const sendWA=vi.fn().mockResolvedValue("wa-id"), sendTG=vi.fn().mockResolvedValue("tg-id");
    await new WhatsAppWorker(db,config.APP_ORIGIN,sendWA).runOnce();
    await new TelegramWorker(db,config.APP_ORIGIN,sendTG,"test-bot").runOnce();
    expect(sendWA).not.toHaveBeenCalled();expect(sendTG).not.toHaveBeenCalled();
    expect((await db.whatsAppDelivery.findFirstOrThrow()).status).toBe("SKIPPED");
    expect((await db.telegramDelivery.findFirstOrThrow()).status).toBe("SKIPPED");
    await db.workOrder.update({where:{id:order.id},data:{status:"WAITING",blockedFollowUpAt:new Date("2026-12-02")}});
    const note=await db.notification.findFirstOrThrow({where:{kind:"BLOCKED_FOLLOW_UP"},include:{workOrder:true}});
    expect(await scheduledReminderIsCurrent(db,note)).toBe(false);
  });
});
function notifyFailure(){return vi.spyOn(db,"$transaction").mockRejectedValueOnce(new Error("database unavailable"));}

describe("configurable reminder schedules and plan technicians",()=>{
  it("uses saved local hours and minutes instead of the environment hour",async()=>{
    await db.operationsSettings.create({data:{id:"operations",blockedReminderTime:"10:30",blockedReminderEveryDays:1}});
    await blocked();
    expect((await scheduler.runOnce(new Date("2026-11-30T05:29:59Z"))).reminded).toBe(0);
    expect((await scheduler.runOnce(new Date("2026-11-30T05:30:00Z"))).reminded).toBe(1);
    expect((await scheduler.runOnce(new Date("2026-11-30T05:31:00Z"))).reminded).toBe(0);
  });
  it("repeats every configured number of days and catches up only once after downtime",async()=>{
    await db.operationsSettings.create({data:{id:"operations",blockedReminderTime:"09:00",blockedReminderEveryDays:7}});
    await blocked();
    expect((await scheduler.runOnce(morning)).reminded).toBe(1);
    expect((await scheduler.runOnce(new Date("2026-12-06T04:00Z"))).reminded).toBe(0);
    expect((await scheduler.runOnce(new Date("2026-12-07T04:00Z"))).reminded).toBe(1);
    expect((await scheduler.runOnce(new Date("2026-12-30T04:00Z"))).reminded).toBe(1);
    expect((await scheduler.runOnce(new Date("2026-12-30T05:00Z"))).reminded).toBe(0);
    expect(await db.notification.count({where:{kind:"BLOCKED_FOLLOW_UP"}})).toBe(9);
  });
  it("applies schedule edits without resending an already-sent reminder today",async()=>{
    await blocked();await scheduler.runOnce(morning);
    await db.operationsSettings.create({data:{id:"operations",blockedReminderTime:"08:15",blockedReminderEveryDays:2}});
    expect((await scheduler.runOnce(new Date("2026-11-30T04:30Z"))).reminded).toBe(0);
    expect((await scheduler.runOnce(new Date("2026-12-01T04:00Z"))).reminded).toBe(0);
    expect((await scheduler.runOnce(new Date("2026-12-02T04:00Z"))).reminded).toBe(1);
  });
  it("assigns the default technician and sends that technician a scheduled-job notification",async()=>{
    const p=await plan({defaultTechnicianId:tech.id});
    await scheduler.runOnce(morning);
    const order=await db.workOrder.findFirstOrThrow({where:{planId:p.id}});
    expect(order.assignedToId).toBe(tech.id);
    expect(await db.notification.count({where:{workOrderId:order.id,recipientId:tech.id,kind:"MAINTENANCE_SCHEDULED"}})).toBe(1);
  });
  it.each(["inactive","changed-role"])("leaves work unassigned when the default technician is %s",async change=>{
    const p=await plan({defaultTechnicianId:tech.id});
    await db.user.update({where:{id:tech.id},data:change==="inactive" ? {active:false} : {role:"SUPERVISOR"}});
    expect((await scheduler.runOnce(morning)).created).toBe(1);
    const order=await db.workOrder.findFirstOrThrow({where:{planId:p.id}});
    expect(order.assignedToId).toBeNull();
    expect(await db.notification.count({where:{workOrderId:order.id,recipientId:manager.id}})).toBe(1);
  });
});
