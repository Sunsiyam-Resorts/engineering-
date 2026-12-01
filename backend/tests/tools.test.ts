import { beforeAll, beforeEach, afterAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createServer } from "node:http";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/auth/auth.service.js";
import { ToolsService } from "../src/tools/tools.service.js";
import { randomUUID } from "node:crypto";
import {
  dateValue,
  todayValue,
} from "../src/engineering/engineering.schemas.js";
import { createDatabase } from "../src/database/client.js";
import { createRedis } from "../src/database/redis.js";
import { opaqueToken } from "../src/auth/challenges.js";
import type { Config } from "../src/config.js";
const dbURL = process.env.TEST_DATABASE_URL,
  redisURL = process.env.TEST_REDIS_URL;
if (
  !dbURL ||
  !new URL(dbURL).pathname.endsWith("_test") ||
  !redisURL ||
  new URL(redisURL).pathname !== "/15"
)
  throw new Error(
    "Use a dedicated TEST_DATABASE_URL ending _test and TEST_REDIS_URL ending /15. Tests erase their data.",
  );
const config: Config = {
  NODE_ENV: "test",
  WHATSAPP_ENABLED: false,
  TELEGRAM_ENABLED: false,
  PORT: 3000,
  DATABASE_URL: dbURL,
  REDIS_URL: redisURL,
  APP_ORIGIN: "http://localhost:5173",
  OPERATIONS_TIME_ZONE: "Indian/Maldives",
  TRUST_PROXY_HOPS: 0,
};
const db = createDatabase(dbURL),
  redis = createRedis(redisURL);
const auth = new AuthService(db, redis.store, config);
const server = createServer(createApp(auth));
let admin: Awaited<ReturnType<typeof db.user.create>>,
  tech: typeof admin,
  other: typeof admin;
let adminCookie: string, techCookie: string, otherCookie: string;
let powerCategoryId: string, electricalCategoryId: string;
const post = (path: string, body: object = {}, c = adminCookie) =>
  request(server)
    .post("/api/engineering" + path)
    .set("Origin", config.APP_ORIGIN)
    .set("Cookie", c)
    .send(body);
const patch = (path: string, body: object, c = adminCookie) =>
  request(server)
    .patch("/api/engineering" + path)
    .set("Origin", config.APP_ORIGIN)
    .set("Cookie", c)
    .send(body);
const get = (path: string, c = adminCookie) =>
  request(server)
    .get("/api/engineering" + path)
    .set("Cookie", c);
const authPost = (path: string, body: object, c = "") =>
  request(server)
    .post("/api/auth" + path)
    .set("Origin", config.APP_ORIGIN)
    .set("Cookie", c)
    .send(body);
async function sessionFor(userId: string) {
  const session = auth.sessions.fresh(userId);
  await db.session.create({ data: session.data });
  return "nfc_session=" + session.token;
}
beforeAll(async () => {
  await db.$connect();
  await redis.client.connect();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
});
afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  await redis.client.quit();
  await db.$disconnect();
});
beforeEach(async () => {
  await db.messagingWorker.deleteMany();
  await db.messagingIntegration.deleteMany();
  await db.telegramCursor.deleteMany();
  await db.workPhoto.deleteMany();
  await db.notification.deleteMany();
  await db.workOrder.updateMany({ data: { sourceItemId: null } });
  await db.toolIssue.deleteMany();
  await db.tool.deleteMany();
  await db.toolCategory.deleteMany();
  powerCategoryId = (await db.toolCategory.create({data:{name:"Power tools",code:"PWT"}})).id;
  electricalCategoryId = (await db.toolCategory.create({data:{name:"Electrical tools",code:"ELT"}})).id;
  await db.workReview.deleteMany();
  await db.workOrderComment.deleteMany();
  await db.workOrderItem.deleteMany();
  await db.workOrder.deleteMany();
  await db.maintenanceItem.deleteMany();
  await db.maintenancePlan.deleteMany();
  await db.assetConditionChange.deleteMany();
  await db.utilityReadingChange.deleteMany();await db.utilityReading.deleteMany();await db.utilityMeter.deleteMany();
  await db.asset.deleteMany();
  await db.session.deleteMany();
  await db.smsLoginChallenge.deleteMany();
  await db.user.deleteMany();
  await db.auditLog.deleteMany();
  await redis.client.flushDb();
  admin = await db.user.create({
    data: {
      username: "supervisor",
      role: "ADMIN",
    },
  });
  tech = await db.user.create({
    data: { username: "technician" },
  });
  other = await db.user.create({
    data: { username: "other-technician" },
  });
  adminCookie = await sessionFor(admin.id);
  techCookie = await sessionFor(tech.id);
  otherCookie = await sessionFor(other.id);
});

const toolBody = (extra: object = {}) => ({
  name: "Cordless drill",
  categoryId: powerCategoryId,
  serialNumber: "DR-001",
  description: "Includes battery and case.",
  ...extra,
});
async function createTool(extra: object = {}) {
  return (await post("/tools", toolBody(extra)).expect(201)).body;
}
async function issueTool(
  id: string,
  staffId = tech.id,
  extra: object = {},
  c = adminCookie,
) {
  return post(`/tools/${id}/issues`, { staffId, ...extra }, c);
}
const futureDate = (days = 1) => {
  const date = todayValue(config.OPERATIONS_TIME_ZONE);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
describe("Tool register, staff custody and recorded returns", () => {
  it("requires card authentication and blocks setup-only access", async () => {
    await get("/tools", "").expect(401);
    await post("/tools", toolBody(), "").expect(401);
    const expired = auth.sessions.fresh(admin.id);
    await db.session.create({ data: { ...expired.data, expiresAt: new Date(0) } });
    await get("/tools", "nfc_session=" + expired.token).expect(401);
    await get("/tools", techCookie).expect(200);
  });
  it("registers a uniquely tagged physical tool and audits it", async () => {
    const tool = await createTool();
    expect(tool.assetTag).toBe("PWT-001");
    expect(tool.serviceStatus).toBe("ACTIVE");
    const detail = await get("/tools/" + tool.id).expect(200);
    expect(detail.body.tool.currentIssue).toBeNull();
    expect(detail.body.issues).toEqual([]);
    expect(
      await db.auditLog.count({
        where: { entityId: tool.id, event: "tool_registered" },
      }),
    ).toBe(1);
    const next = await post("/tools", toolBody()).expect(201);
    expect(next.body.assetTag).toBe("PWT-002");
  });
  it("supports optional model numbers, editing, clearing and search", async () => {
    const withoutModel = await createTool();
    expect(withoutModel.modelNumber).toBe("");
    const tool = await createTool({ modelNumber: "  DHP486Z  " });
    expect(tool.modelNumber).toBe("DHP486Z");
    expect((await get(`/tools/${tool.id}`)).body.tool.modelNumber).toBe("DHP486Z");
    expect((await get("/tools?search=dhp486z")).body.tools.map((t:{id:string}) => t.id)).toEqual([tool.id]);
    const edited = (await patch(`/tools/${tool.id}`, { modelNumber: "DHP487", expectedUpdatedAt:tool.updatedAt }).expect(200)).body;
    expect(edited.modelNumber).toBe("DHP487");
    const preserved = (await patch(`/tools/${tool.id}`, { name:"Updated drill", expectedUpdatedAt:edited.updatedAt }).expect(200)).body;
    expect(preserved.modelNumber).toBe("DHP487");
    await patch(`/tools/${tool.id}`, { modelNumber:"X".repeat(121), expectedUpdatedAt:preserved.updatedAt }).expect(400);
    const cleared = (await patch(`/tools/${tool.id}`, { modelNumber:"", expectedUpdatedAt:preserved.updatedAt }).expect(200)).body;
    expect(cleared.modelNumber).toBe("");
  });
  it("allows staff to read but reserves register/edit/issue/receive for administrators", async () => {
    await post("/tools", toolBody(), techCookie).expect(403);
    const tool = await createTool();
    await get("/tools/" + tool.id, techCookie).expect(200);
    await patch(
      "/tools/" + tool.id,
      { name: "Changed", expectedUpdatedAt: tool.updatedAt },
      techCookie,
    ).expect(403);
    expect((await issueTool(tool.id, tech.id, {}, techCookie)).status).toBe(
      403,
    );
    const issued = await issueTool(tool.id);
    expect(issued.status).toBe(201);
    await post(
      `/tools/${tool.id}/issues/${issued.body.id}/return`,
      { condition: "GOOD" },
      techCookie,
    ).expect(403);
  });
  it("records the correct staff, issuer and server timestamps, then marks the tool unavailable", async () => {
    const tool = await createTool();
    const before = Date.now();
    const issued = await issueTool(tool.id, tech.id, {
      expectedReturnAt: futureDate(2),
      issueNote: "Generator inspection",
    });
    expect(issued.status).toBe(201);
    expect(issued.body.staff.id).toBe(tech.id);
    expect(issued.body.issuedBy.id).toBe(admin.id);
    expect(new Date(issued.body.issuedAt).getTime()).toBeGreaterThanOrEqual(
      before - 1000,
    );
    expect(issued.body.returnedAt).toBeNull();
    const detail = await get("/tools/" + tool.id);
    expect(detail.body.tool.currentIssue.staff.id).toBe(tech.id);
    expect(detail.body.issues[0].issueNote).toBe("Generator inspection");
    expect((await issueTool(tool.id, other.id)).status).toBe(409);
    expect(await db.toolIssue.count({ where: { toolId: tool.id } })).toBe(1);
  });
  it("prevents two administrators issuing the same tool concurrently", async () => {
    const tool = await createTool();
    await db.user.update({ where: { id: other.id }, data: { role: "ADMIN" } });
    const results = await Promise.all([
      issueTool(tool.id, tech.id),
      issueTool(tool.id, other.id, {}, otherCookie),
    ]);
    expect(results.map((row) => row.status).sort()).toEqual([201, 409]);
    expect(
      await db.toolIssue.count({
        where: { toolId: tool.id, returnedAt: null },
      }),
    ).toBe(1);
  });
  it("backs duplicate-issue prevention with a PostgreSQL unique index", async () => {
    const tool = await createTool();
    expect((await issueTool(tool.id)).status).toBe(201);
    await expect(
      db.toolIssue.create({
        data: { toolId: tool.id, staffId: other.id, issuedById: admin.id },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });
  it("rejects inactive or unknown staff, missing fields, spoofed timestamps and invalid dates", async () => {
    const tool = await createTool();
    await db.user.update({ where: { id: other.id }, data: { active: false } });
    expect((await issueTool(tool.id, other.id)).status).toBe(400);
    expect((await issueTool(tool.id, randomUUID())).status).toBe(400);
    expect(
      (await issueTool(tool.id, tech.id, { expectedReturnAt: futureDate(-1) }))
        .status,
    ).toBe(400);
    expect(
      (await issueTool(tool.id, tech.id, { expectedReturnAt: "2026-02-30" }))
        .status,
    ).toBe(400);
    expect(
      (
        await issueTool(tool.id, tech.id, {
          issuedAt: "2020-01-01T00:00:00Z",
          issuedById: tech.id,
        })
      ).status,
    ).toBe(400);
    await post(`/tools/${tool.id}/issues`, {}).expect(400);
    expect(
      (await issueTool(tool.id, tech.id, { expectedReturnAt: futureDate(0) }))
        .status,
    ).toBe(201);
  });
  it("records a physical return with receiver, time, condition and notes", async () => {
    const tool = await createTool();
    const issued = await issueTool(tool.id);
    await db.user.update({ where: { id: other.id }, data: { role: "ADMIN" } });
    const returned = await post(
      `/tools/${tool.id}/issues/${issued.body.id}/return`,
      { condition: "GOOD", returnNote: "Battery and case received." },
      otherCookie,
    ).expect(200);
    expect(returned.body.staff.id).toBe(tech.id);
    expect(returned.body.receivedBy.id).toBe(other.id);
    expect(returned.body.returnCondition).toBe("GOOD");
    expect(new Date(returned.body.returnedAt).getTime()).toBeGreaterThanOrEqual(
      new Date(returned.body.issuedAt).getTime(),
    );
    const detail = await get("/tools/" + tool.id);
    expect(detail.body.tool.currentIssue).toBeNull();
    expect(detail.body.issues[0].returnNote).toBe("Battery and case received.");
    expect(
      await db.auditLog.count({
        where: { entityId: tool.id, event: "tool_returned" },
      }),
    ).toBe(1);
    expect((await issueTool(tool.id, other.id)).status).toBe(201);
  });
  it("does not allow duplicate or concurrent returns to overwrite history", async () => {
    const tool = await createTool();
    const issued = await issueTool(tool.id);
    await db.user.update({ where: { id: other.id }, data: { role: "ADMIN" } });
    const path = `/tools/${tool.id}/issues/${issued.body.id}/return`;
    const results = await Promise.all([
      post(path, { condition: "GOOD", returnNote: "First receipt" }),
      post(
        path,
        { condition: "GOOD", returnNote: "Other receipt" },
        otherCookie,
      ),
    ]);
    expect(results.map((row) => row.status).sort()).toEqual([200, 409]);
    const stored = await db.toolIssue.findUniqueOrThrow({
      where: { id: issued.body.id },
    });
    await post(path, {
      condition: "DAMAGED",
      returnNote: "Attempt to overwrite",
    }).expect(409);
    expect(
      (await db.toolIssue.findUniqueOrThrow({ where: { id: issued.body.id } }))
        .returnNote,
    ).toBe(stored.returnNote);
    expect(
      await db.auditLog.count({
        where: { entityId: tool.id, event: "tool_returned" },
      }),
    ).toBe(1);
  });
  it("rejects a return ID belonging to another tool", async () => {
    const first = await createTool();
    const second = await createTool();
    const issued = await issueTool(first.id);
    await post(`/tools/${second.id}/issues/${issued.body.id}/return`, {
      condition: "GOOD",
    }).expect(404);
    expect(
      (await db.toolIssue.findUniqueOrThrow({ where: { id: issued.body.id } }))
        .returnedAt,
    ).toBeNull();
  });
  it("marks damaged returns for maintenance and requires damage notes", async () => {
    const tool = await createTool();
    const issued = await issueTool(tool.id);
    const path = `/tools/${tool.id}/issues/${issued.body.id}/return`;
    await post(path, { condition: "DAMAGED" }).expect(400);
    await post(path, {
      condition: "DAMAGED",
      returnNote: "Chuck will not lock.",
    }).expect(200);
    const detail = await get("/tools/" + tool.id);
    expect(detail.body.tool.serviceStatus).toBe("MAINTENANCE");
    expect(detail.body.tool.currentIssue).toBeNull();
    expect((await issueTool(tool.id)).status).toBe(409);
    await patch("/tools/" + tool.id, {
      serviceStatus: "ACTIVE",
      expectedUpdatedAt: detail.body.tool.updatedAt,
    }).expect(200);
    expect((await issueTool(tool.id)).status).toBe(201);
  });
  it("does not issue tools that are under maintenance or retired", async () => {
    const maintenance = await createTool({ serviceStatus: "MAINTENANCE" });
    const retired = await createTool({
      serviceStatus: "RETIRED",
    });
    expect((await issueTool(maintenance.id)).status).toBe(409);
    expect((await issueTool(retired.id)).status).toBe(409);
    expect(await db.toolIssue.count()).toBe(0);
  });
  it("blocks moving an issued tool out of service and rejects stale editor versions", async () => {
    const tool = await createTool();
    const issued = await issueTool(tool.id);
    expect(issued.status).toBe(201);
    await patch("/tools/" + tool.id, {
      name: "Stale edit",
      expectedUpdatedAt: tool.updatedAt,
    }).expect(409);
    const detail = await get("/tools/" + tool.id);
    await patch("/tools/" + tool.id, {
      serviceStatus: "RETIRED",
      expectedUpdatedAt: detail.body.tool.updatedAt,
    }).expect(409);
    await patch("/tools/" + tool.id, { name: "New name" }).expect(400);
    await patch("/tools/" + tool.id, {
      name: "Cordless drill kit",
      expectedUpdatedAt: detail.body.tool.updatedAt,
    }).expect(200);
    await patch("/tools/" + tool.id, {
      assetTag: "NEW",
      expectedUpdatedAt: detail.body.tool.updatedAt,
    }).expect(400);
  });
  it("preserves service status, serial and notes when only the tool name is edited", async () => {
    const tool = await createTool({ serviceStatus: "MAINTENANCE" });
    await patch("/tools/" + tool.id, {
      name: "Drill kit",
      expectedUpdatedAt: tool.updatedAt,
    }).expect(200);
    const stored = await db.tool.findUniqueOrThrow({ where: { id: tool.id } });
    expect(stored).toMatchObject({
      name: "Drill kit",
      serviceStatus: "MAINTENANCE",
      category: "Power tools",
      serialNumber: "DR-001",
      description: "Includes battery and case.",
    });
    expect((await issueTool(tool.id)).status).toBe(409);
  });
  it("filters active assignments per staff member and keeps historical returns out of My tools", async () => {
    const one = await createTool(),
      two = await createTool({
        name: "Digital multimeter",
        categoryId: electricalCategoryId,
        serialNumber: "METER-002",
      });
    const first = await issueTool(one.id, tech.id);
    expect((await issueTool(two.id, other.id)).status).toBe(201);
    expect(
      (await get("/tools?issuedTo=me", techCookie)).body.tools.map(
        (row: { id: string }) => row.id,
      ),
    ).toEqual([one.id]);
    expect((await get("/tools?issuedTo=" + other.id)).body.total).toBe(1);
    expect((await get("/tools?search=METER-002")).body.tools[0].id).toBe(
      two.id,
    );
    await post(`/tools/${one.id}/issues/${first.body.id}/return`, {
      condition: "GOOD",
    }).expect(200);
    expect((await get("/tools?issuedTo=me", techCookie)).body.total).toBe(0);
    expect((await get("/tools/" + one.id, techCookie)).body.total).toBe(1);
  });
  it("calculates overdue and available counts using the department calendar", async () => {
    const tool = await createTool();
    const second = await createTool();
    const issued = await issueTool(tool.id, tech.id, {
      expectedReturnAt: futureDate(0),
    });
    expect((await get("/tools?status=OVERDUE")).body.total).toBe(0);
    await db.toolIssue.update({
      where: { id: issued.body.id },
      data: { expectedReturnAt: dateValue(futureDate(-1)) },
    });
    const overdue = await get("/tools?status=OVERDUE").expect(200);
    expect(overdue.body.total).toBe(1);
    expect(overdue.body.stats).toMatchObject({
      total: 2,
      available: 1,
      issued: 1,
      overdue: 1,
      maintenance: 0,
      retired: 0,
    });
    expect((await get("/tools?status=AVAILABLE")).body.tools[0].id).toBe(
      second.id,
    );
    expect(overdue.body.timeZone).toBe(config.OPERATIONS_TIME_ZONE);
    await post(`/tools/${tool.id}/issues/${issued.body.id}/return`, {
      condition: "GOOD",
    }).expect(200);
    expect((await get("/tools")).body.stats).toMatchObject({
      available: 2,
      issued: 0,
      overdue: 0,
    });
  });
  it("preserves every issue and actual return in paginated history", async () => {
    const tool = await createTool();
    for (let i = 0; i < 3; i++) {
      const issued = await issueTool(tool.id, i === 1 ? other.id : tech.id, {
        issueNote: "Handover " + i,
      });
      expect(issued.status).toBe(201);
      await post(`/tools/${tool.id}/issues/${issued.body.id}/return`, {
        condition: "GOOD",
        returnNote: "Received " + i,
      }).expect(200);
    }
    const page = await get(`/tools/${tool.id}?page=2&limit=1`).expect(200);
    expect(page.body.total).toBe(3);
    expect(page.body.issues).toHaveLength(1);
    expect(page.body.issues[0].staff.id).toBe(other.id);
    expect(page.body.issues[0].receivedBy.id).toBe(admin.id);
    expect(page.body.issues[0].returnNote).toBe("Received 1");
    await get(`/tools/${tool.id}?limit=1000`).expect(400);
  });
  it("allows a supervisor to receive tools from a staff member whose account is now inactive", async () => {
    const tool = await createTool();
    const issued = await issueTool(tool.id);
    await db.user.update({ where: { id: tech.id }, data: { active: false } });
    await post(`/tools/${tool.id}/issues/${issued.body.id}/return`, {
      condition: "GOOD",
    }).expect(200);
    expect(
      (await db.toolIssue.findUniqueOrThrow({ where: { id: issued.body.id } }))
        .returnedAt,
    ).not.toBeNull();
  });
  it("revoked or demoted administrators cannot issue tools using stale authority", async () => {
    const tool = await createTool();
    const stale = await auth.sessions.resolve(adminCookie.split("=")[1]);
    expect(stale).not.toBeNull();
    await db.user.update({
      where: { id: admin.id },
      data: { role: "TECHNICIAN" },
    });
    await expect(
      new ToolsService(auth).issue(
        stale!,
        tool.id,
        { staffId: tech.id, issueNote: "" },
        "test",
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect((await issueTool(tool.id)).status).toBe(403);
    await db.user.update({ where: { id: admin.id }, data: { sessionsRevokedAt: new Date() } });
    await get("/tools", adminCookie).expect(401);
    expect(await db.toolIssue.count()).toBe(0);
  });
  it("logs tool activity on the dashboard without exposing card or session data", async () => {
    const tool = await createTool();
    const issued = await issueTool(tool.id);
    await post(`/tools/${tool.id}/issues/${issued.body.id}/return`, {
      condition: "GOOD",
    }).expect(200);
    const dashboard = await get("/dashboard").expect(200);
    const recent = dashboard.body.recent.filter(
      (row: { entityType: string }) => row.entityType === "tool",
    );
    expect(recent).toHaveLength(3);
    expect(
      recent.every((row: { entityId: string }) => row.entityId === tool.id),
    ).toBe(true);
    expect(recent[0]).not.toHaveProperty("ip");
    expect(JSON.stringify(recent)).not.toContain("nfc_session");
  });
  it("validates tool inputs and applies existing origin and rate-limit controls", async () => {
    await post("/tools", toolBody({ assetTag: "", name: "" })).expect(400);
    await post("/tools", toolBody({ assetTag: "A".repeat(41) })).expect(400);
    await post("/tools", toolBody({ serviceStatus: "BROKEN" })).expect(400);
    await request(server)
      .post("/api/engineering/tools")
      .set("Origin", "https://evil.example")
      .set("Cookie", adminCookie)
      .send(toolBody())
      .expect(403);
    await get("/tools?status=UNKNOWN").expect(400);
    for (let i = 0; i < 180; i++)
      await redis.store.hit("engineering:" + tech.id, 60);
    await get("/tools", techCookie).expect(429);
    await get("/tools", otherCookie).expect(200);
  });
});

describe("administrator-managed categories and numbering", () => {
  it("requires an active category and rejects manually supplied tool IDs", async () => {
    const {categoryId:_,...missing} = toolBody();
    await post("/tools",missing).expect(400);
    await post("/tools",toolBody({categoryId:randomUUID()})).expect(400);
    await post("/tools",toolBody({assetTag:"PWT-999"})).expect(400);
    await db.toolCategory.update({where:{id:powerCategoryId},data:{active:false}});
    await post("/tools",toolBody()).expect(409);
    expect(await db.tool.count()).toBe(0);
  });
  it("keeps separate sequences and allocates unique numbers concurrently", async () => {
    await db.user.update({where:{id:other.id},data:{role:"ADMIN"}});
    const results = await Promise.all(Array.from({length:5},(_,i)=>post("/tools",toolBody(),i%2 ? adminCookie : otherCookie)));
    expect(results.every(r=>r.status===201)).toBe(true);
    expect(results.map(r=>r.body.assetTag).sort()).toEqual(["PWT-001","PWT-002","PWT-003","PWT-004","PWT-005"]);
    expect((await createTool({categoryId:electricalCategoryId})).assetTag).toBe("ELT-001");
  });
  it("allows only global administrators to create or deactivate categories", async () => {
    await post("/tools/categories",{name:"Lifting equipment",code:"LFT"},techCookie).expect(403);
    const category=(await post("/tools/categories",{name:"Lifting equipment",code:"lft"}).expect(201)).body;
    expect(category.code).toBe("LFT");
    const tool=await createTool({categoryId:category.id});
    expect(tool.assetTag).toBe("LFT-001");
    await patch(`/tools/categories/${category.id}`,{active:false,expectedUpdatedAt:category.updatedAt},techCookie).expect(403);
    const latest=(await get("/tools/categories")).body.categories.find((c:{id:string})=>c.id===category.id);
    await patch(`/tools/categories/${category.id}`,{active:false,expectedUpdatedAt:latest.updatedAt}).expect(200);
    await get(`/tools/${tool.id}`).expect(200);
    await post("/tools",toolBody({categoryId:category.id})).expect(409);
    expect(await db.auditLog.count({where:{event:"tool_category_created",entityId:category.id}})).toBe(1);
  });
  it("rejects duplicate names and codes, invalid codes and stale updates", async () => {
    await post("/tools/categories",{name:"POWER TOOLS",code:"NEW"}).expect(409);
    await post("/tools/categories",{name:"Another category",code:"PWT"}).expect(409);
    for(const code of ["P","1PT","P-WT","TOOLONGCODE"]) await post("/tools/categories",{name:"Invalid",code}).expect(400);
    const category=(await get("/tools/categories")).body.categories.find((c:{id:string})=>c.id===powerCategoryId);
    await patch(`/tools/categories/${category.id}`,{code:"1INVALID",active:true,expectedUpdatedAt:category.updatedAt}).expect(400);
    await patch(`/tools/categories/${category.id}`,{active:false,expectedUpdatedAt:new Date(0).toISOString()}).expect(409);
  });
  it("retains allocated IDs beyond 999 and skips existing legacy tag collisions", async () => {
    await db.toolCategory.update({where:{id:powerCategoryId},data:{lastNumber:999}});
    const tool=await createTool();expect(tool.assetTag).toBe("PWT-1000");
    await db.toolCategory.update({where:{id:powerCategoryId},data:{lastNumber:999}});
    expect((await createTool()).assetTag).toBe("PWT-1001");
    await patch(`/tools/${tool.id}`,{categoryId:electricalCategoryId,expectedUpdatedAt:tool.updatedAt}).expect(400);
  });
});

describe("category name and code editing", () => {
  it("updates existing tool prefixes and continues numbering for new IDs", async () => {
    const first = await createTool();
    const category = (await get("/tools/categories")).body.categories.find((c:{id:string})=>c.id===powerCategoryId);
    const body={name:"Powered equipment",code:"pwr",expectedUpdatedAt:category.updatedAt};
    await patch(`/tools/categories/${category.id}`,body,techCookie).expect(403);
    const updated=(await patch(`/tools/categories/${category.id}`,body).expect(200)).body;
    expect(updated).toMatchObject({name:"Powered equipment",code:"PWR",lastNumber:1});
    const stored=(await get(`/tools/${first.id}`)).body.tool;
    expect(stored).toMatchObject({assetTag:"PWR-001",category:"Powered equipment",categoryId:category.id});
    expect((await get("/tools?search=Powered")).body.total).toBe(1);
    expect((await createTool()).assetTag).toBe("PWR-002");
    expect(await db.auditLog.count({where:{event:"tool_category_updated",entityId:category.id}})).toBe(1);
    await patch(`/tools/categories/${category.id}`,body).expect(409);
  });
  it("rejects duplicate names and codes on edit without changing existing tools",async()=>{
    const tool=await createTool();
    const category=(await get("/tools/categories")).body.categories.find((c:{id:string})=>c.id===powerCategoryId);
    await patch(`/tools/categories/${category.id}`,{name:"ELECTRICAL TOOLS",expectedUpdatedAt:category.updatedAt}).expect(409);
    await patch(`/tools/categories/${category.id}`,{code:"ELT",expectedUpdatedAt:category.updatedAt}).expect(409);
    expect((await get(`/tools/${tool.id}`)).body.tool.category).toBe("Power tools");
    await patch(`/tools/categories/${category.id}`,{expectedUpdatedAt:category.updatedAt}).expect(400);
  });
});

describe("category code changes preserve tool numbers and history", () => {
  it("updates issued, returned and retired tools while preserving all history references",async()=>{
    await db.toolCategory.update({where:{id:powerCategoryId},data:{lastNumber:6}});
    const issued=await createTool();
    const returned=await createTool();
    const retired=await createTool({serviceStatus:"RETIRED"});
    const openIssue=(await issueTool(issued.id)).body;
    const pastIssue=(await issueTool(returned.id)).body;
    await post(`/tools/${returned.id}/issues/${pastIssue.id}/return`,{condition:"GOOD"}).expect(200);
    const before=await db.toolIssue.findMany({orderBy:{id:"asc"}});
    const category=(await get("/tools/categories")).body.categories.find((c:{id:string})=>c.id===powerCategoryId);
    await patch(`/tools/categories/${category.id}`,{code:"PWR",expectedUpdatedAt:category.updatedAt}).expect(200);
    for(const [tool,tag] of [[issued,"PWR-007"],[returned,"PWR-008"],[retired,"PWR-009"]] as const){
      const stored=(await get(`/tools/${tool.id}`)).body.tool;
      expect(stored.assetTag).toBe(tag);expect(stored.id).toBe(tool.id);
      expect(stored.createdAt).toBe(tool.createdAt);
    }
    expect(await db.toolIssue.findMany({orderBy:{id:"asc"}})).toEqual(before);
    expect((await get(`/tools/${issued.id}`)).body.tool.currentIssue.id).toBe(openIssue.id);
    expect((await get("/tools?search=PWR-007")).body.total).toBe(1);
    expect((await createTool()).assetTag).toBe("PWR-010");
    const events=await db.auditLog.findMany({where:{event:"tool_id_updated"}});
    expect(events).toHaveLength(3);
    expect(events.some(e=>e.entityId===issued.id&&e.reason==="PWT-007 -> PWR-007")).toBe(true);
    await post(`/tools/${issued.id}/issues/${openIssue.id}/return`,{condition:"GOOD"}).expect(200);
  });
  it("rolls back category and tool changes on an ID collision",async()=>{
    const tool=await createTool();
    const otherTool=await createTool({categoryId:electricalCategoryId});
    await db.tool.update({where:{id:otherTool.id},data:{assetTag:"PWR-001"}});
    const category=(await get("/tools/categories")).body.categories.find((c:{id:string})=>c.id===powerCategoryId);
    await patch(`/tools/categories/${category.id}`,{name:"New name",code:"PWR",expectedUpdatedAt:category.updatedAt}).expect(409);
    expect((await db.toolCategory.findUniqueOrThrow({where:{id:category.id}})).code).toBe("PWT");
    expect((await get(`/tools/${tool.id}`)).body.tool).toMatchObject({assetTag:"PWT-001",category:"Power tools"});
    expect(await db.auditLog.count({where:{event:"tool_id_updated"}})).toBe(0);
  });
  it("preserves legacy suffixes and rejects unnumbered IDs atomically",async()=>{
    const tool=await createTool();
    await db.tool.update({where:{id:tool.id},data:{assetTag:"OLD-T0042"}});
    let category=(await get("/tools/categories")).body.categories.find((c:{id:string})=>c.id===powerCategoryId);
    await patch(`/tools/categories/${category.id}`,{code:"PWR",expectedUpdatedAt:category.updatedAt}).expect(200);
    expect((await get(`/tools/${tool.id}`)).body.tool.assetTag).toBe("PWR-0042");
    await db.tool.update({where:{id:tool.id},data:{assetTag:"UNNUMBERED"}});
    category=(await get("/tools/categories")).body.categories.find((c:{id:string})=>c.id===powerCategoryId);
    const result=await patch(`/tools/categories/${category.id}`,{code:"PWT",expectedUpdatedAt:category.updatedAt}).expect(409);
    expect(result.body.error).toBe("tool_id_number_missing");
    expect((await db.toolCategory.findUniqueOrThrow({where:{id:category.id}})).code).toBe("PWR");
  });
});
