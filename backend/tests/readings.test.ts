import {beforeAll,beforeEach,afterAll,describe,it,expect} from "vitest";
import request from "supertest";
import {createServer} from "node:http";
import {createDatabase} from "../src/database/client.js";
import {AuthService} from "../src/auth/auth.service.js";
import {createApp} from "../src/app.js";
import type {Config} from "../src/config.js";
import {ReadingsService} from "../src/readings/readings.service.js";
const url=process.env.TEST_DATABASE_URL;
if(!url || !new URL(url).pathname.endsWith("_test")) throw new Error("Use a dedicated TEST_DATABASE_URL ending _test; tests erase data.");
const db=createDatabase(url);
const config:Config={NODE_ENV:"test",DATABASE_URL:url,REDIS_URL:"redis://localhost:6379/15",APP_ORIGIN:"http://localhost:5173",PORT:3000,
  OPERATIONS_TIME_ZONE:"Indian/Maldives",TRUST_PROXY_HOPS:0,WHATSAPP_ENABLED:false,TELEGRAM_ENABLED:false};
const auth=new AuthService(db,{put:async()=>{},take:async()=>null,hit:async()=>0},config);
const server=createServer(createApp(auth));
let coordinator:Awaited<ReturnType<typeof db.user.create>>,tech:typeof coordinator,other:typeof coordinator,asset:Awaited<ReturnType<typeof db.asset.create>>;
let coordinatorCookie:string,techCookie:string,otherCookie:string;
const post=(path:string,body:object,c=techCookie)=>request(server).post("/api/engineering/utilities"+path).set("Origin",config.APP_ORIGIN).set("Cookie",c).send(body);
const patch=(path:string,body:object,c=coordinatorCookie)=>request(server).patch("/api/engineering/utilities"+path).set("Origin",config.APP_ORIGIN).set("Cookie",c).send(body);
const get=(path:string,c=techCookie)=>request(server).get("/api/engineering/utilities"+path).set("Cookie",c);
beforeAll(async()=>{await db.$connect();await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));});
afterAll(async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));await db.$disconnect();});
beforeEach(async()=>{
  await db.$executeRawUnsafe('TRUNCATE TABLE "User" CASCADE');
  await db.utilityMeter.deleteMany();await db.asset.deleteMany();await db.auditLog.deleteMany();
  config.OPERATIONS_TIME_ZONE="Indian/Maldives";
  coordinator=await db.user.create({data:{username:"coordinator",role:"SUPERVISOR"}});
  tech=await db.user.create({data:{username:"technician"}});other=await db.user.create({data:{username:"other"}});
  async function session(userId:string){const s=auth.sessions.fresh(userId);await db.session.create({data:s.data});return "nfc_session="+s.token;}
  coordinatorCookie=await session(coordinator.id);techCookie=await session(tech.id);otherCookie=await session(other.id);
  asset=await db.asset.create({data:{assetTag:"GENERATOR-01",name:"Generator 01"}});
});
async function meter(extra:object={}){return (await post("/meters",{code:"GEN-01",name:"Generator 01 hourly load",kind:"GENERATOR",unit:"KW",assetId:asset.id,...extra},coordinatorCookie).expect(201)).body;}
const reading=(value:string,observedAt="2026-11-29T03:00:00.000Z",extra:object={})=>({value,observedAt,note:"Recorded on site",...extra});
async function add(meterId:string,value:string,when?:string){return (await post(`/meters/${meterId}/readings`,reading(value,when)).expect(201)).body;}
describe("generator and water-meter registration",()=>{
  it("requires authentication and reserves registration and editing for coordinators",async()=>{
    await get("/meters","").expect(401);
    await post("/meters",{code:"NO",name:"No",kind:"GENERATOR",unit:"KW",assetId:asset.id},techCookie).expect(403);
    for(const role of ["SUPERVISOR","MANAGER","ADMIN"] as const){
      await db.user.update({where:{id:coordinator.id},data:{role}});
      const m=await meter({code:"GEN-"+role});
      expect(m.unit).toBe("KW");
      await patch(`/meters/${m.id}`,{name:"Renamed",active:true,expectedUpdatedAt:m.updatedAt},techCookie).expect(403);
      await patch(`/meters/${m.id}`,{name:"Renamed",active:true,expectedUpdatedAt:m.updatedAt}).expect(200);
    }
  });
  it("requires correct units, unique codes and an active registered asset",async()=>{
    await meter();
    await post("/meters",{code:"gen-01",name:"Duplicate",kind:"GENERATOR",unit:"KW",assetId:asset.id},coordinatorCookie).expect(409);
    await post("/meters",{code:"BAD",name:"Bad",kind:"GENERATOR",unit:"L",assetId:asset.id},coordinatorCookie).expect(400);
    await post("/meters",{code:"BAD",name:"Bad",kind:"WATER",unit:"KW",assetId:asset.id},coordinatorCookie).expect(400);
    await db.asset.update({where:{id:asset.id},data:{active:false}});
    await post("/meters",{code:"INACTIVE",name:"Offline",kind:"WATER",unit:"L",assetId:asset.id},coordinatorCookie).expect(400);
  });
  it("lists latest readings and filters by type and asset without exposing private user fields",async()=>{
    const g=await meter();await add(g.id,"12.5");
    await meter({code:"WATER-01",kind:"WATER",unit:"L"});
    const all=(await get("/meters")).body;expect(all.total).toBe(2);
    expect((await get("/meters?kind=GENERATOR")).body.meters[0].readings[0].value).toBe("12.5");
    expect((await get("/meters?kind=WATER&assetId="+asset.id)).body.total).toBe(1);
    expect((await get("/meters?page=2")).body.meters).toHaveLength(0);
    expect(JSON.stringify(all)).not.toContain("phoneNumber");
  });
});
describe("hourly generator kW readings",()=>{
  it("records decimal load, timestamp, actor and audit without converting it to energy",async()=>{
    const m=await meter();const saved=await add(m.id,"123.456");
    expect(saved).toMatchObject({value:"123.456",recordedById:tech.id,observedAt:"2026-11-29T03:00:00.000Z"});
    const result=(await get(`/meters/${m.id}/readings`)).body;
    expect(result.readings[0].increase).toBeNull();expect(result.summary.average).toBe("123.456");
    expect(await db.auditLog.count({where:{event:"utility_reading_recorded"}})).toBe(1);
    expect(result.readings[0].recordedBy).not.toHaveProperty("phoneNumber");
  });
  it("allows one entry per local hour even with concurrent staff submissions",async()=>{
    const m=await meter();
    const results=await Promise.all([post(`/meters/${m.id}/readings`,reading("10","2026-11-29T03:05:00Z"),techCookie),post(`/meters/${m.id}/readings`,reading("11","2026-11-29T03:55:00Z"),otherCookie)]);
    expect(results.map(r=>r.status).sort()).toEqual([201,409]);
    await add(m.id,"15","2026-11-29T04:00:00Z");
    expect(await db.utilityReading.count()).toBe(2);
  });
  it("uses local hour boundaries in timezones with fractional-hour offsets",async()=>{
    config.OPERATIONS_TIME_ZONE="Asia/Kolkata";
    const m=await meter();
    await add(m.id,"10","2026-11-29T03:35:00Z"); // 09:05 local
    await post(`/meters/${m.id}/readings`,reading("11","2026-11-29T04:25:00Z")).expect(409); // 09:55 local
    await add(m.id,"12","2026-11-29T04:30:00Z"); // 10:00 local
  });
  it("rejects negative, non-finite, excessive precision, future values and forged actor fields",async()=>{
    const m=await meter();
    for(const value of ["-1","NaN","1.0001","1000000000","1e3"])
      await post(`/meters/${m.id}/readings`,reading(value)).expect(400);
    await post(`/meters/${m.id}/readings`,reading("10",new Date(Date.now()+86400000).toISOString())).expect(400);
    await post(`/meters/${m.id}/readings`,reading("10",undefined,{recordedById:other.id})).expect(400);
    expect(await db.utilityReading.count()).toBe(0);
  });
  it("keeps history readable but blocks new entries when the meter or asset is inactive",async()=>{
    const m=await meter();await add(m.id,"10");
    await patch(`/meters/${m.id}`,{name:m.name,active:false,expectedUpdatedAt:m.updatedAt}).expect(200);
    await post(`/meters/${m.id}/readings`,reading("11","2026-11-29T04:00:00Z")).expect(409);
    expect((await get(`/meters/${m.id}/readings`)).body.total).toBe(1);
    await db.utilityMeter.update({where:{id:m.id},data:{active:true}});
    await db.asset.update({where:{id:asset.id},data:{active:false}});
    await post(`/meters/${m.id}/readings`,reading("11","2026-11-29T04:00:00Z")).expect(400);
  });
});
describe("cumulative water readings in litres",()=>{
  it("calculates precise increases, including the baseline outside the selected range",async()=>{
    const m=await meter({kind:"WATER",unit:"L"});
    await add(m.id,"100.001","2026-11-27T03:00:00Z");await add(m.id,"105.123","2026-11-28T03:00:00Z");await add(m.id,"112.456","2026-11-29T03:00:00Z");
    const all=(await get(`/meters/${m.id}/readings`)).body;
    expect(all.summary.increase).toBe("12.455");expect(all.summary.average).toBeNull();
    expect(all.readings[0].increase).toBe("7.333");
    const filtered=(await get(`/meters/${m.id}/readings?from=2026-11-29T00:00:00Z&to=2026-11-30T00:00:00Z`)).body;
    expect(filtered.total).toBe(1);expect(filtered.readings[0].increase).toBe("7.333");expect(filtered.summary.increase).toBeNull();
  });
  it("checks both chronological neighbours for backdated entries",async()=>{
    const m=await meter({kind:"WATER",unit:"L"});
    await add(m.id,"100","2026-11-27T03:00:00Z");await add(m.id,"120","2026-11-29T03:00:00Z");
    for(const value of ["99","121"]) await post(`/meters/${m.id}/readings`,reading(value,"2026-11-28T03:00:00Z")).expect(409);
    await add(m.id,"110","2026-11-28T03:00:00Z");
    const rows=(await get(`/meters/${m.id}/readings`)).body.readings;
    expect(rows.map((r:{increase:string|null})=>r.increase)).toEqual(["10","10",null]);
  });
  it("supports unchanged meter totals and distinct timestamped readings",async()=>{
    const m=await meter({kind:"WATER",unit:"L"});await add(m.id,"100");
    await add(m.id,"100","2026-11-29T03:15:00Z");
    expect((await get(`/meters/${m.id}/readings`)).body.readings[0].increase).toBe("0");
    await post(`/meters/${m.id}/readings`,reading("100","2026-11-29T03:15:00Z")).expect(409);
  });
});
describe("reading corrections and evidence",()=>{
  it("requires coordinator authority, preserves original attribution and records before/after values",async()=>{
    const m=await meter();const original=await add(m.id,"10");
    const body={...reading("12"),reason:"Transcription error",expectedUpdatedAt:original.updatedAt};
    await patch(`/meters/${m.id}/readings/${original.id}`,body,techCookie).expect(403);
    const saved=(await patch(`/meters/${m.id}/readings/${original.id}`,body).expect(200)).body;
    expect(saved.recordedById).toBe(tech.id);expect(saved.value).toBe("12");
    const history=(await get(`/meters/${m.id}/readings/${original.id}/history`)).body;
    expect(history.changes[0]).toMatchObject({before:{value:"10"},after:{value:"12"},reason:"Transcription error",actor:{id:coordinator.id}});
    await patch(`/meters/${m.id}/readings/${original.id}`,body).expect(409);
    expect(await db.auditLog.count({where:{event:"utility_reading_corrected"}})).toBe(1);
  });
  it("rejects corrections that collide with another hour or break water chronology",async()=>{
    const g=await meter();const r=await add(g.id,"10");await add(g.id,"11","2026-11-29T04:00:00Z");
    await patch(`/meters/${g.id}/readings/${r.id}`,{...reading("12","2026-11-29T04:30:00Z"),reason:"Wrong hour",expectedUpdatedAt:r.updatedAt}).expect(409);
    const w=await meter({code:"WATER",kind:"WATER",unit:"L"});const first=await add(w.id,"100");await add(w.id,"110","2026-11-29T04:00:00Z");
    await patch(`/meters/${w.id}/readings/${first.id}`,{...reading("120"),reason:"Correction",expectedUpdatedAt:first.updatedAt}).expect(409);
    expect(await db.utilityReadingChange.count()).toBe(0);
  });
  it("rechecks revoked sessions for writes and blocks cross-origin requests",async()=>{
    const m=await meter();
    const actor=await auth.sessions.resolve(techCookie.split("=")[1]);
    await db.user.update({where:{id:tech.id},data:{sessionsRevokedAt:new Date()}});
    await expect(new ReadingsService(auth).createReading(actor!,m.id,reading("10"),"test")).rejects.toMatchObject({status:401});
    await request(server).post(`/api/engineering/utilities/meters/${m.id}/readings`).set("Cookie",otherCookie).set("Origin","https://evil.example").send(reading("10")).expect(403);
  });
  it("rejects attempts to move a reading to a different meter or change immutable meter units",async()=>{
    const first=await meter();const second=await meter({code:"GEN-02"});const r=await add(first.id,"10");
    await patch(`/meters/${second.id}/readings/${r.id}`,{...reading("12"),reason:"Wrong meter",expectedUpdatedAt:r.updatedAt}).expect(404);
    await patch(`/meters/${first.id}`,{name:first.name,active:true,unit:"L",expectedUpdatedAt:first.updatedAt}).expect(400);
  });
});

describe("water chronology after corrections and pagination",()=>{
  it("recalculates neighbouring increases after an audited middle-reading correction",async()=>{
    const m=await meter({kind:"WATER",unit:"L"});
    await add(m.id,"100","2026-11-27T03:00:00Z");
    const middle=await add(m.id,"110","2026-11-28T03:00:00Z");
    await add(m.id,"120","2026-11-29T03:00:00Z");
    await patch(`/meters/${m.id}/readings/${middle.id}`,{...reading("115","2026-11-28T03:00:00Z"),reason:"Corrected transcription",expectedUpdatedAt:middle.updatedAt}).expect(200);
    expect((await get(`/meters/${m.id}/readings`)).body.readings.map((r:{increase:string|null})=>r.increase)).toEqual(["5","15",null]);
  });
  it("keeps water increases correct at a page boundary",async()=>{
    const m=await meter({kind:"WATER",unit:"L"});
    for(let i=0;i<22;i++) await add(m.id,String(100+i),`2026-11-28T${String(i).padStart(2,"0")}:00:00Z`);
    const result=(await get(`/meters/${m.id}/readings?page=2`)).body;
    expect(result.total).toBe(22);expect(result.readings).toHaveLength(2);
    expect(result.readings.map((r:{increase:string|null})=>r.increase)).toEqual(["1",null]);
  });
});

describe("missing-reading reminder configuration",()=>{
  const settings=()=>({reminderEnabled:true,responsibleTechnicianId:tech.id,reminderFirstDueAt:"2026-11-30T04:00:00.000Z",readingEveryHours:1,reminderEveryMinutes:30});
  const save=(m:{id:string;updatedAt:string},extra:object={},cookie=coordinatorCookie)=>request(server).put(`/api/engineering/utilities/meters/${m.id}/reminders`).set("Origin",config.APP_ORIGIN).set("Cookie",cookie).send({...settings(),expectedUpdatedAt:m.updatedAt,...extra});
  it("allows coordinator roles, rejects technicians and stale edits, and audits settings",async()=>{
    let m=await meter();expect(m.reminderEnabled).toBe(false);await save(m,{},techCookie).expect(403);
    for(const role of ["ADMIN","MANAGER","SUPERVISOR"] as const){
      await db.user.update({where:{id:coordinator.id},data:{role}});
      const old=m;m=(await save(m).expect(200)).body;expect(m.reminderVersion).toBeGreaterThan(old.reminderVersion);await save(old).expect(409);
    }
    expect(await db.auditLog.count({where:{event:"utility_reminders_configured"}})).toBe(3);
    const detail=(await get(`/meters/${m.id}/readings`)).body;expect(detail.meter.responsibleTechnician.username).toBe(tech.username);expect(detail.meter.responsibleTechnician.phoneNumber).toBeUndefined();
  });
  it("requires an active technician and valid cadence and permits disabling",async()=>{
    let m=await meter();
    for(const extra of [{responsibleTechnicianId:null},{reminderFirstDueAt:null},{responsibleTechnicianId:coordinator.id},{readingEveryHours:0},{reminderEveryMinutes:14},{reminderEveryMinutes:10081}])await save(m,extra).expect(400);
    await db.user.update({where:{id:tech.id},data:{active:false}});await save(m).expect(400);
    m=(await save(m,{reminderEnabled:false,responsibleTechnicianId:null}).expect(200)).body;expect(m.reminderEnabled).toBe(false);
  });
  it("rechecks coordinator authority after a role change",async()=>{
    const m=await meter();await db.user.update({where:{id:coordinator.id},data:{role:"TECHNICIAN"}});await save(m).expect(403);
    expect((await db.utilityMeter.findUniqueOrThrow({where:{id:m.id}})).reminderVersion).toBe(0);
  });
});
