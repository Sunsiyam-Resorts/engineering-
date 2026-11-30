import {beforeAll,beforeEach,afterAll,it,expect,vi} from "vitest";
import {createDatabase} from "../src/database/client.js";
import {AuthService} from "../src/auth/auth.service.js";
import type {Config} from "../src/config.js";
import {OperationsScheduler} from "../src/scheduler/scheduler.service.js";
import {readingWindow,readingReminderIsCurrent} from "../src/scheduler/reading-reminders.js";
import {TelegramWorker} from "../src/notifications/telegram.worker.js";
import {WhatsAppWorker} from "../src/notifications/whatsapp.worker.js";
const url=process.env.TEST_DATABASE_URL;
if(!url || !new URL(url).pathname.endsWith("_test"))throw new Error("Dedicated test database required");
const db=createDatabase(url);
const config:Config={NODE_ENV:"test",DATABASE_URL:url,REDIS_URL:"redis://localhost:6379/15",APP_ORIGIN:"http://localhost:5173",PORT:3000,OPERATIONS_TIME_ZONE:"Indian/Maldives",TRUST_PROXY_HOPS:0,WHATSAPP_ENABLED:false,TELEGRAM_ENABLED:false};
const auth=new AuthService(db,{put:async()=>{},take:async()=>null,hit:async()=>0},config),scheduler=new OperationsScheduler(auth);
const due=new Date("2026-11-30T04:00:00Z"),at=(minutes:number)=>new Date(due.getTime()+minutes*60000);
let tech:Awaited<ReturnType<typeof db.user.create>>,manager:typeof tech,asset:Awaited<ReturnType<typeof db.asset.create>>;
beforeAll(()=>db.$connect());afterAll(()=>db.$disconnect());
beforeEach(async()=>{
 await db.$executeRawUnsafe('TRUNCATE TABLE "User" CASCADE');await db.utilityMeter.deleteMany();await db.asset.deleteMany();await db.auditLog.deleteMany();await db.operationsSettings.deleteMany();
 config.WHATSAPP_ENABLED=false;config.TELEGRAM_ENABLED=false;
 tech=await db.user.create({data:{username:"reader"}});manager=await db.user.create({data:{username:"manager",role:"MANAGER"}});
 asset=await db.asset.create({data:{assetTag:"GEN-01",name:"Generator"}});
});
async function meter(extra:object={}){return db.utilityMeter.create({data:{assetId:asset.id,code:"GEN-01",name:"Generator",kind:"GENERATOR",unit:"KW",reminderEnabled:true,responsibleTechnicianId:tech.id,reminderFirstDueAt:due,readingEveryHours:1,reminderEveryMinutes:30,reminderVersion:1,...extra}});}
async function reading(meterId:string,observedAt:Date){return db.utilityReading.create({data:{meterId,observedAt,slotAt:observedAt,value:"10",recordedById:tech.id}});}
it("selects latest completed intervals with precise boundaries and no backlog",()=>{
 const s={reminderEnabled:true,reminderFirstDueAt:due,readingEveryHours:1};
 expect(readingWindow(s,at(-1))).toBeNull();expect(readingWindow({...s,reminderEnabled:false},due)).toBeNull();
 expect(readingWindow(s,due)).toEqual({start:at(-60),end:due});expect(readingWindow(s,at(179))).toEqual({start:at(60),end:at(120)});
});
it("sends once across concurrent workers and repeats durably on cadence",async()=>{
 const m=await meter();await scheduler.runOnce(at(-1));expect(await db.notification.count()).toBe(0);
 await Promise.all([scheduler.runOnce(due),new OperationsScheduler(auth).runOnce(due)]);expect(await db.notification.count({where:{meterId:m.id}})).toBe(1);
 expect(await scheduler.runOnce(at(29))).toMatchObject({reminded:0});expect(await new OperationsScheduler(auth).runOnce(at(30))).toMatchObject({reminded:1});
 expect(await db.notification.count({where:{recipientId:tech.id}})).toBe(2);
 const n=await db.notification.findFirstOrThrow();expect(n.workOrderId).toBeNull();expect(n.meterPeriodStart).toEqual(at(-60));
 expect(await db.auditLog.count({where:{event:"missing_utility_reading_reminded"}})).toBe(2);
});
it.each(["GENERATOR","WATER"] as const)("stops after a late %s reading and checks the next interval",async kind=>{
 const m=await meter({kind,unit:kind==="WATER"?"L":"KW"});await scheduler.runOnce(due);const n=await db.notification.findFirstOrThrow();expect(await readingReminderIsCurrent(db,n,at(1))).toBe(true);
 await reading(m.id,at(-30));expect(await readingReminderIsCurrent(db,n,at(1))).toBe(false);expect((await scheduler.runOnce(at(30))).reminded).toBe(0);
 expect((await scheduler.runOnce(at(60))).reminded).toBe(1);expect(await readingReminderIsCurrent(db,n,at(60))).toBe(false);
});
it("uses inclusive starts and exclusive ends with daily water cadence",async()=>{
 const m=await meter({kind:"WATER",unit:"L",readingEveryHours:24});await reading(m.id,at(-1440));expect((await scheduler.runOnce(due)).reminded).toBe(0);
 await db.utilityReading.deleteMany();await reading(m.id,due);expect((await scheduler.runOnce(due)).reminded).toBe(1);expect((await scheduler.runOnce(at(1440))).reminded).toBe(0);
});
it("ignores disabled/inactive meters and assets and avoids a downtime backlog",async()=>{
 const m=await meter({reminderEnabled:false});expect((await scheduler.runOnce(due)).reminded).toBe(0);
 await db.utilityMeter.update({where:{id:m.id},data:{reminderEnabled:true,active:false}});expect((await scheduler.runOnce(due)).reminded).toBe(0);
 await db.utilityMeter.update({where:{id:m.id},data:{active:true}});await db.asset.update({where:{id:asset.id},data:{active:false}});expect((await scheduler.runOnce(due)).reminded).toBe(0);
 await db.asset.update({where:{id:asset.id},data:{active:true}});await scheduler.runOnce(at(10000));expect(await db.notification.count()).toBe(1);
 expect((await db.notification.findFirstOrThrow()).meterPeriodEnd).toEqual(at(9960));
});
it("routes unavailable technicians to coordinators and invalidates edited reminders",async()=>{
 const m=await meter();await scheduler.runOnce(due);const original=await db.notification.findFirstOrThrow();
 await db.user.update({where:{id:tech.id},data:{active:false}});expect(await readingReminderIsCurrent(db,original,due)).toBe(false);
 await scheduler.runOnce(at(30));const fallback=await db.notification.findFirstOrThrow({where:{recipientId:manager.id}});expect(await readingReminderIsCurrent(db,fallback,at(30))).toBe(true);
 await db.user.update({where:{id:tech.id},data:{active:true}});expect(await readingReminderIsCurrent(db,fallback,at(30))).toBe(false);
 await db.utilityMeter.update({where:{id:m.id},data:{reminderVersion:{increment:1}}});expect(await readingReminderIsCurrent(db,original,at(30))).toBe(false);
});
it.each(["telegram","whatsapp"] as const)("renders %s meter links and skips queued alerts once a reading arrives",async channel=>{
 const now=new Date(),first=new Date(now.getTime()-60000);config.TELEGRAM_ENABLED=true;config.WHATSAPP_ENABLED=true;
 await db.messagingIntegration.deleteMany();
 await db.telegramContact.create({data:{userId:tech.id,botId:"test-bot",chatId:"123",optedIn:true}});
 await db.whatsAppContact.create({data:{userId:tech.id,number:"+9607777777",optedIn:true,optedInAt:now}});
 const m=await meter({reminderFirstDueAt:first,reminderEveryMinutes:15});await scheduler.runOnce(now);
 const send=vi.fn(async()=>"sent");const worker=channel==="telegram"?new TelegramWorker(db,config.APP_ORIGIN,send,"test-bot"):new WhatsAppWorker(db,config.APP_ORIGIN,send);
 await worker.runOnce();expect(send).toHaveBeenCalledWith(expect.objectContaining({workNumber:m.code,title:m.name,link:`${config.APP_ORIGIN}/utilities?meter=${m.id}`}));
 await db.utilityMeter.update({where:{id:m.id},data:{lastRemindedAt:new Date(now.getTime()-3600000)}});await scheduler.runOnce(now);
 await reading(m.id,new Date(first.getTime()-1800000));await worker.runOnce();expect(send).toHaveBeenCalledTimes(1);
 const rows=channel==="telegram"?await db.telegramDelivery.findMany():await db.whatsAppDelivery.findMany();expect(rows.map(r=>r.status)).toContain("SKIPPED");
});
