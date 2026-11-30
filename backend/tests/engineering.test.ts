import { OperationsScheduler } from "../src/scheduler/scheduler.service.js";
import { TelegramWorker } from "../src/notifications/telegram.worker.js";
import {
  receiveTelegramUpdate,
  TelegramPoller,
} from "../src/notifications/telegram.poller.js";
import {
  TelegramError,
  type TelegramMessage,
  type TelegramUpdate,
} from "../src/notifications/telegram.provider.js";
import sharp from "sharp";
import { WhatsAppWorker } from "../src/notifications/whatsapp.worker.js";
import { DeliveryError } from "../src/notifications/whatsapp.provider.js";
import {
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  vi,
  describe,
  expect,
  it,
} from "vitest";
import request from "supertest";
import { createServer } from "node:http";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/auth/auth.service.js";
import { EngineeringService } from "../src/engineering/engineering.service.js";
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
const work = (extra: object = {}) => ({
  title: "Inspect generator cooling system",
  asset: "Generator 01",
  description: "Check the cooling circuit.",
  priority: "HIGH",
  ...extra,
});
const plan = (extra: object = {}) => ({
  title: "Weekly generator inspection",
  asset: "Generator 01",
  description: "Follow the equipment manufacturer instructions.",
  intervalDays: 7,
  nextDueAt: "2026-11-24",
  items: [
    { label: "Inspect coolant level", required: true },
    { label: "Record general observations", required: false },
  ],
  ...extra,
});
async function createWork(extra: object = {}, c = adminCookie) {
  const result = await post("/work-orders", work(extra), c).expect(201);
  return result.body;
}
async function blocker(id: string, note: string, extra: object = {}) {
  const job = await db.workOrder.findUniqueOrThrow({ where: { id } });
  return {
    status: "WAITING",
    waitingReason: note,
    blockedReason: "PARTS",
    blockedOwnerId: tech.id,
    blockedFollowUpAt: new EngineeringService(auth).today
      .toISOString()
      .slice(0, 10),
    expectedUpdatedAt: job.updatedAt.toISOString(),
    ...extra,
  };
}
async function createPlan(extra: object = {}) {
  const result = await post("/maintenance-plans", plan(extra)).expect(201);
  return result.body;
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
  config.INTEGRATION_ENCRYPTION_KEY = undefined;
  config.TELEGRAM_ENABLED = false;
  config.TELEGRAM_BOT_USERNAME = undefined;
  await db.operationsSettings.deleteMany();
  await db.messagingWorker.deleteMany();
  await db.messagingIntegration.deleteMany();
  await db.telegramCursor.deleteMany();
  await db.workPhoto.deleteMany();
  await db.notification.deleteMany();
  await db.workOrder.updateMany({ data: { sourceItemId: null } });
  await db.toolIssue.deleteMany();
  await db.tool.deleteMany();
  await db.toolCategory.deleteMany();
  await db.toolCategory.create({data:{name:"Power tools",code:"PWT"}});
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
describe("Session-authenticated engineering operations", () => {
  it("requires a current session and rejects expired sessions", async () => {
    await get("/dashboard", "").expect(401);
    await post("/work-orders", work(), "").expect(401);
    const expired = auth.sessions.fresh(admin.id);
    await db.session.create({ data: { ...expired.data, expiresAt: new Date(0) } });
    await get("/dashboard", "nfc_session=" + expired.token).expect(401);
    await get("/dashboard", techCookie).expect(200);
  });
  it("creates persistent work orders, assigns staff and records audit events", async () => {
    const order = await createWork({
      assignedToId: tech.id,
      dueAt: "2026-11-24",
    });
    expect(order.number).toBeGreaterThan(0);
    expect(order.assignedTo.id).toBe(tech.id);
    expect(order.createdBy.id).toBe(admin.id);
    const read = await get("/work-orders/" + order.id, techCookie).expect(200);
    expect(read.body.title).toBe(order.title);
    expect(
      await db.auditLog.count({
        where: { entityId: order.id, event: "work_order_created" },
      }),
    ).toBe(1);
  });
  it("allows staff to report work assigned to themselves and prevents assignment to others", async () => {
    const order = await createWork({}, techCookie);
    expect(order.assignedTo.id).toBe(tech.id);
    await post(
      "/work-orders",
      work({ assignedToId: other.id }),
      techCookie,
    ).expect(403);
    await post("/work-orders", work({ assignedToId: null }), techCookie).expect(
      403,
    );
  });
  it("restricts maintenance templates to administrators and validates schedule and checklist input", async () => {
    await post("/maintenance-plans", plan(), techCookie).expect(403);
    await post("/maintenance-plans", plan({ intervalDays: 0 })).expect(400);
    await post("/maintenance-plans", plan({ items: [] })).expect(400);
    await post("/maintenance-plans", plan({ nextDueAt: "2026-02-30" })).expect(
      400,
    );
    const created = await createPlan();
    expect(created.items).toHaveLength(2);
    await patch(
      "/maintenance-plans/" + created.id,
      { active: false },
      techCookie,
    ).expect(403);
  });
  it("copies checklist snapshots and preserves them when the template is edited", async () => {
    const template = await createPlan();
    const run = await post(
      `/maintenance-plans/${template.id}/work-orders`,
      {},
      techCookie,
    ).expect(201);
    expect(run.body.assignedToId).toBe(tech.id);
    await patch("/maintenance-plans/" + template.id, {
      title: "Revised title",
      items: [{ label: "Different check", required: true }],
    }).expect(200);
    const order = await get("/work-orders/" + run.body.id).expect(200);
    expect(order.body.title).toBe("Weekly generator inspection");
    expect(
      order.body.items.map((item: { label: string }) => item.label),
    ).toEqual(["Inspect coolant level", "Record general observations"]);
  });
  it("requires work to start, then all required checks, before completion", async () => {
    const template = await createPlan();
    const run = await post(
      `/maintenance-plans/${template.id}/work-orders`,
      {},
      techCookie,
    ).expect(201);
    const id = run.body.id;
    const loaded = await get("/work-orders/" + id);
    const check = loaded.body.items[0];
    await patch(
      "/work-orders/" + id,
      { status: "COMPLETED" },
      techCookie,
    ).expect(409);
    await patch(
      `/work-orders/${id}/items/${check.id}`,
      { checked: true },
      techCookie,
    ).expect(409);
    await patch(
      "/work-orders/" + id,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    await patch(
      "/work-orders/" + id,
      { status: "COMPLETED" },
      techCookie,
    ).expect(409);
    const checked = await patch(
      `/work-orders/${id}/items/${check.id}`,
      { checked: true, note: "Level within specified range" },
      techCookie,
    ).expect(200);
    expect(checked.body.items[0].checkedBy.id).toBe(tech.id);
    expect(checked.body.items[0].note).toBe("Level within specified range");
    await patch(
      "/work-orders/" + id,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    const updated = await db.maintenancePlan.findUniqueOrThrow({
      where: { id: template.id },
    });
    const next = todayValue(config.OPERATIONS_TIME_ZONE);
    next.setUTCDate(next.getUTCDate() + 7);
    expect(updated.nextDueAt).toEqual(next);
    expect(updated.lastCompletedAt).not.toBeNull();
  });
  it("enforces assignee authorization on status, checklist and notes", async () => {
    const order = await createWork({
      assignedToId: tech.id,
      items: [{ label: "Check guards", required: true }],
    });
    await patch(
      "/work-orders/" + order.id,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    const detail = await get("/work-orders/" + order.id);
    const item = detail.body.items[0];
    await patch(
      "/work-orders/" + order.id,
      { status: "COMPLETED" },
      otherCookie,
    ).expect(403);
    await patch(
      `/work-orders/${order.id}/items/${item.id}`,
      { checked: true },
      otherCookie,
    ).expect(403);
    await post(
      `/work-orders/${order.id}/comments`,
      { body: "Unauthorized" },
      otherCookie,
    ).expect(403);
    await patch(
      "/work-orders/" + order.id,
      { priority: "URGENT" },
      techCookie,
    ).expect(403);
    await patch(
      "/work-orders/" + order.id,
      { assignedToId: other.id },
      techCookie,
    ).expect(403);
    await patch(`/work-orders/${order.id}/items/${item.id}`, {
      checked: true,
    }).expect(200);
  });
  it("keeps completed work immutable while allowing attributed appended notes", async () => {
    const order = await createWork({ assignedToId: tech.id });
    await patch(
      "/work-orders/" + order.id,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    await patch(
      "/work-orders/" + order.id,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    await patch("/work-orders/" + order.id, { title: "Alter history" }).expect(
      409,
    );
    await patch("/work-orders/" + order.id, { status: "OPEN" }).expect(409);
    const result = await post(
      `/work-orders/${order.id}/comments`,
      { body: "Final handover recorded." },
      techCookie,
    ).expect(201);
    expect(result.body.comments[0].author.id).toBe(tech.id);
    expect(
      await db.auditLog.count({
        where: { entityId: order.id, event: "work_order_note_added" },
      }),
    ).toBe(1);
  });
  it("cancels work only as administrator and keeps the plan due date", async () => {
    const template = await createPlan();
    const first = await post(
      `/maintenance-plans/${template.id}/work-orders`,
      {},
      techCookie,
    ).expect(201);
    await patch(
      "/work-orders/" + first.body.id,
      { status: "CANCELLED" },
      techCookie,
    ).expect(403);
    await patch("/work-orders/" + first.body.id, {
      status: "CANCELLED",
    }).expect(200);
    expect(
      (
        await db.maintenancePlan.findUniqueOrThrow({
          where: { id: template.id },
        })
      ).nextDueAt,
    ).toEqual(dateValue("2026-11-24"));
    await post(
      `/maintenance-plans/${template.id}/work-orders`,
      {},
      techCookie,
    ).expect(201);
  });
  it("allows only one active maintenance run even under simultaneous requests", async () => {
    const template = await createPlan();
    const results = await Promise.all([
      post(`/maintenance-plans/${template.id}/work-orders`, {}, techCookie),
      post(`/maintenance-plans/${template.id}/work-orders`, {}, otherCookie),
    ]);
    expect(results.map((row) => row.status).sort()).toEqual([201, 409]);
    expect(await db.workOrder.count({ where: { planId: template.id } })).toBe(
      1,
    );
  });
  it("does not advance a maintenance schedule twice on repeated completion", async () => {
    const template = await createPlan({
      items: [{ label: "Optional visual check", required: false }],
    });
    const run = await post(
      `/maintenance-plans/${template.id}/work-orders`,
      {},
      techCookie,
    ).expect(201);
    await patch(
      "/work-orders/" + run.body.id,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    const results = await Promise.all([
      patch("/work-orders/" + run.body.id, { status: "COMPLETED" }, techCookie),
      patch("/work-orders/" + run.body.id, { status: "COMPLETED" }, techCookie),
    ]);
    expect(results.map((row) => row.status).sort()).toEqual([200, 409]);
    expect(
      await db.auditLog.count({
        where: { entityId: run.body.id, event: "work_order_completed" },
      }),
    ).toBe(1);
  });
  it("pauses plans without losing historical work and resumes them", async () => {
    const template = await createPlan();
    await patch("/maintenance-plans/" + template.id, { active: false }).expect(
      200,
    );
    expect(
      (
        await db.maintenancePlan.findUniqueOrThrow({
          where: { id: template.id },
        })
      ).description,
    ).toBe(template.description);
    await post(
      `/maintenance-plans/${template.id}/work-orders`,
      {},
      techCookie,
    ).expect(409);
    await patch("/maintenance-plans/" + template.id, { active: true }).expect(
      200,
    );
    await post(
      `/maintenance-plans/${template.id}/work-orders`,
      {},
      techCookie,
    ).expect(201);
  });
  it("rejects inactive assignees and limits the directory to safe active-user metadata", async () => {
    await db.user.update({ where: { id: other.id }, data: { active: false } });
    await post("/work-orders", work({ assignedToId: other.id })).expect(400);
    const team = await get("/team").expect(200);
    expect(
      team.body.users.some((row: { id: string }) => row.id === other.id),
    ).toBe(false);
    expect(team.body.users[0]).not.toHaveProperty("webauthnHandle");
  });
  it("filters, searches by displayed job number and paginates actual stored jobs", async () => {
    const one = await createWork({ assignedToId: tech.id, priority: "URGENT" });
    await createWork({ title: "Inspect water pump", priority: "LOW" });
    expect(
      (await get("/work-orders?assignedTo=me", techCookie)).body.total,
    ).toBe(1);
    expect((await get("/work-orders?assignedTo=unassigned")).body.total).toBe(
      1,
    );
    expect((await get("/work-orders?priority=URGENT")).body.orders[0].id).toBe(
      one.id,
    );
    expect(
      (
        await get(
          `/work-orders?search=WO-${String(one.number).padStart(4, "0")}`,
        )
      ).body.total,
    ).toBe(1);
    expect((await get("/work-orders?search=water")).body.total).toBe(1);
    const page = await get("/work-orders?limit=1&page=2").expect(200);
    expect(page.body.total).toBe(2);
    expect(page.body.orders).toHaveLength(1);
    await get("/work-orders?limit=1000").expect(400);
    await get("/work-orders?status=INVALID").expect(400);
  });
  it("calculates overdue and due-plan counts using the department calendar", async () => {
    const today = todayValue(config.OPERATIONS_TIME_ZONE),
      yesterday = new Date(today);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const date = today.toISOString().slice(0, 10);
    const past = yesterday.toISOString().slice(0, 10);
    await createWork({ dueAt: past });
    await createWork({ dueAt: date });
    await createPlan({ nextDueAt: date });
    const dashboard = await get("/dashboard").expect(200);
    expect(dashboard.body.stats).toEqual({
      active: 2,
      overdue: 1,
      dueMaintenance: 1,
      completed: 0,
    });
    expect(dashboard.body.recent.length).toBe(3);
    expect(dashboard.body.recent[0]).not.toHaveProperty("ip");
    expect((await get("/work-orders?overdue=true")).body.total).toBe(1);
    expect(
      todayValue("Indian/Maldives", new Date("2026-11-24T20:00:00Z")),
    ).toEqual(dateValue("2026-11-25"));
  });
  it("exposes maintenance run history without mixing different plans", async () => {
    const one = await createPlan();
    const two = await createPlan({ title: "Pump inspection" });
    await post(`/maintenance-plans/${one.id}/work-orders`, {}).expect(201);
    await post(`/maintenance-plans/${two.id}/work-orders`, {}).expect(201);
    const history = await get("/work-orders?planId=" + one.id).expect(200);
    expect(history.body.total).toBe(1);
    expect(history.body.orders[0].planId).toBe(one.id);
  });
  it("revoked and logged-out sessions cannot access the new modules", async () => {
    await db.user.update({ where: { id: tech.id }, data: { sessionsRevokedAt: new Date() } });
    await get("/dashboard", techCookie).expect(401);
    await post("/work-orders", work(), techCookie).expect(401);
    await authPost("/logout", {}, otherCookie).expect(204);
    await get("/maintenance-plans", otherCookie).expect(401);
  });
  it("rejects stale plan edits rather than overwriting a completed run's new schedule", async () => {
    const template = await createPlan({
      items: [{ label: "Visual check", required: false }],
    });
    const run = await post(
      `/maintenance-plans/${template.id}/work-orders`,
      {},
      techCookie,
    ).expect(201);
    await patch(
      "/work-orders/" + run.body.id,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    await patch(
      "/work-orders/" + run.body.id,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    await patch("/maintenance-plans/" + template.id, {
      nextDueAt: "2026-01-01",
      expectedUpdatedAt: template.updatedAt,
    }).expect(409);
    const stored = await db.maintenancePlan.findUniqueOrThrow({
      where: { id: template.id },
    });
    const next = todayValue(config.OPERATIONS_TIME_ZONE);
    next.setUTCDate(next.getUTCDate() + 7);
    expect(stored.nextDueAt).toEqual(next);
  });
  it("rechecks administrator role inside a write transaction", async () => {
    const template = await createPlan();
    const stale = await auth.sessions.resolve(adminCookie.split("=")[1]);
    expect(stale).not.toBeNull();
    await db.user.update({
      where: { id: admin.id },
      data: { role: "TECHNICIAN" },
    });
    await expect(
      new EngineeringService(auth).updatePlan(
        stale!,
        template.id,
        { active: false },
        "test",
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      (
        await db.maintenancePlan.findUniqueOrThrow({
          where: { id: template.id },
        })
      ).active,
    ).toBe(true);
  });
  it("rejects cross-origin writes and rate limits the workspace per user", async () => {
    await request(server)
      .post("/api/engineering/work-orders")
      .set("Origin", "https://evil.example")
      .set("Cookie", adminCookie)
      .send(work())
      .expect(403);
    for (let i = 0; i < 180; i++)
      await redis.store.hit("engineering:" + tech.id, 60);
    await get("/team", techCookie).expect(429);
    await get("/team", otherCookie).expect(200);
  });
});

const assetBody = (extra: object = {}) => ({
  assetTag: "GEN-001",
  name: "Main generator",
  location: "Plant room",
  department: "Engineering",
  manufacturer: "Example",
  model: "G1",
  serialNumber: "SN-001",
  active: true,
  ...extra,
});
async function registeredAsset(extra: object = {}) {
  return (await post("/assets", assetBody(extra)).expect(201)).body;
}
async function inspectionJob(extra: object = {}) {
  const order = await createWork({
    assignedToId: tech.id,
    items: [{ label: "Outlet temperature", required: true, readingUnit: "°C" }],
    ...extra,
  });
  return (
    await patch(
      `/work-orders/${order.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200)
  ).body;
}
describe("Asset register, inspection results and independent sign-offs", () => {
  it("protects asset registration, edits and reads with current sessions", async () => {
    await get("/assets", "").expect(401);
    await post("/assets", assetBody(), techCookie).expect(403);
    const asset = await registeredAsset();
    await get("/assets", techCookie).expect(200);
    await patch(
      `/assets/${asset.id}`,
      { ...assetBody(), expectedUpdatedAt: asset.updatedAt },
      techCookie,
    ).expect(403);
    expect(
      await db.auditLog.count({
        where: { entityId: asset.id, event: "asset_registered" },
      }),
    ).toBe(1);
  });
  it("normalizes permanent unique asset tags and rejects unknown fields", async () => {
    const asset = await registeredAsset({ assetTag: "gen-001" });
    expect(asset.assetTag).toBe("GEN-001");
    await post("/assets", assetBody()).expect(409);
    await post("/assets", assetBody({ assetTag: "bad tag" })).expect(400);
    const { assetTag: _tag, ...fields } = assetBody();
    await patch(`/assets/${asset.id}`, {
      ...fields,
      assetTag: "NEW",
      expectedUpdatedAt: asset.updatedAt,
    }).expect(400);
  });
  it("rejects stale edits and preserves historical links when an asset is deactivated", async () => {
    const asset = await registeredAsset();
    const order = await createWork({ assetId: asset.id });
    const { assetTag: _tag, ...fields } = assetBody();
    await patch(`/assets/${asset.id}`, {
      ...fields,
      active: false,
      expectedUpdatedAt: asset.updatedAt,
    }).expect(200);
    await patch(`/assets/${asset.id}`, {
      ...fields,
      expectedUpdatedAt: asset.updatedAt,
    }).expect(409);
    await post("/work-orders", work({ assetId: asset.id })).expect(400);
    const history = await get(`/work-orders?assetId=${asset.id}`).expect(200);
    expect(history.body.orders.map((o: { id: string }) => o.id)).toEqual([
      order.id,
    ]);
    expect(
      (await get(`/work-orders/${order.id}`)).body.assetRecord.active,
    ).toBe(false);
  });
  it("links plans and runs to permanent assets while copying reading-unit snapshots", async () => {
    const asset = await registeredAsset();
    const p = await createPlan({
      assetId: asset.id,
      items: [{ label: "Voltage", readingUnit: "V", required: true }],
    });
    const run = (
      await post(
        `/maintenance-plans/${p.id}/work-orders`,
        {},
        techCookie,
      ).expect(201)
    ).body;
    const detail = (await get(`/work-orders/${run.id}`)).body;
    expect(detail.assetId).toBe(asset.id);
    expect(detail.items[0].readingUnit).toBe("V");
    await patch(`/maintenance-plans/${p.id}`, {
      items: [{ label: "Pressure", readingUnit: "bar", required: true }],
    }).expect(200);
    expect(
      (await get(`/work-orders/${run.id}`)).body.items[0].readingUnit,
    ).toBe("V");
  });
  it("supports searchable paginated asset lists with inactive filtering", async () => {
    await registeredAsset();
    await registeredAsset({
      assetTag: "PUMP-001",
      name: "Water pump",
      active: false,
    });
    const found = await get("/assets?search=pump&active=false").expect(200);
    expect(found.body.total).toBe(1);
    expect(found.body.assets[0].assetTag).toBe("PUMP-001");
    expect((await get("/assets?page=2")).body.assets).toEqual([]);
  });
  it("rejects unknown or inactive asset references without creating partial jobs", async () => {
    const id = crypto.randomUUID();
    await post("/work-orders", work({ assetId: id })).expect(400);
    await post("/maintenance-plans", plan({ assetId: id })).expect(400);
    expect(await db.workOrder.count()).toBe(0);
    expect(await db.maintenancePlan.count()).toBe(0);
  });
  it("requires numeric readings and explanations for defects or N/A", async () => {
    const order = await inspectionJob();
    const url = `/work-orders/${order.id}/items/${order.items[0].id}`;
    await patch(url, { result: "OK" }, techCookie).expect(400);
    await patch(url, { result: "DEFECT", reading: 90 }, techCookie).expect(400);
    await patch(url, { result: "NA" }, techCookie).expect(400);
    const saved = (
      await patch(
        url,
        { result: "NA", note: "Equipment isolated for replacement" },
        techCookie,
      ).expect(200)
    ).body;
    expect(saved.items[0].checked).toBe(true);
    expect(saved.items[0].checkedBy.id).toBe(tech.id);
  });
  it("persists independent outcomes, numeric readings and action selections with server attribution", async () => {
    const order = await inspectionJob();
    const url = `/work-orders/${order.id}/items/${order.items[0].id}`;
    const saved = (
      await patch(
        url,
        {
          result: "DEFECT",
          reading: 95.5,
          actions: ["INSPECTED", "CLEANED", "CLEANED"],
          note: "High temperature; repair needed",
        },
        techCookie,
      ).expect(200)
    ).body.items[0];
    expect(saved.result).toBe("DEFECT");
    expect(saved.reading).toBe(95.5);
    expect(saved.actions).toEqual(["INSPECTED", "CLEANED"]);
    expect(saved.checkedBy.id).toBe(tech.id);
    expect(saved.checkedAt).toBeTruthy();
    await patch(
      url,
      { result: "OK", checkedById: admin.id },
      techCookie,
    ).expect(400);
    await patch(url, { actions: ["MADE_UP"] }, techCookie).expect(400);
    await patch(url, { result: "OK", reading: "95" }, techCookie).expect(400);
    await patch(url, { result: "OK" }, otherCookie).expect(403);
  });
  it("clears outcomes deliberately and blocks completion until required results are recorded", async () => {
    const order = await inspectionJob();
    const url = `/work-orders/${order.id}/items/${order.items[0].id}`;
    await patch(url, { result: "OK", reading: 25 }, techCookie).expect(200);
    await patch(url, { result: null }, techCookie).expect(200);
    await patch(
      `/work-orders/${order.id}`,
      { status: "COMPLETED" },
      techCookie,
    ).expect(409);
    expect(await db.workReview.count()).toBe(0);
  });
  it("records technician confirmation once and requires supervisor then independent management", async () => {
    const order = await inspectionJob();
    const url = `/work-orders/${order.id}`;
    await patch(
      `${url}/items/${order.items[0].id}`,
      { result: "OK", reading: 25 },
      techCookie,
    ).expect(200);
    const done = (
      await patch(url, { status: "COMPLETED" }, techCookie).expect(200)
    ).body;
    expect(done.reviews[0].stage).toBe("TECHNICIAN");
    expect(done.reviews[0].actor.id).toBe(tech.id);
    await post(`${url}/reviews`, {
      stage: "MANAGEMENT",
      note: "Checked",
    }).expect(409);
    await post(`${url}/reviews`, {
      stage: "SUPERVISOR",
      note: "Verified against recorded results",
    }).expect(200);
    await post(`${url}/reviews`, {
      stage: "SUPERVISOR",
      note: "Duplicate",
    }).expect(409);
    await post(`${url}/reviews`, {
      stage: "MANAGEMENT",
      note: "Self approval",
    }).expect(403);
    await db.user.update({ where: { id: other.id }, data: { role: "ADMIN" } });
    const approved = (
      await post(
        `${url}/reviews`,
        {
          stage: "MANAGEMENT",
          note: "Reviewed findings and accepted completed work",
        },
        otherCookie,
      ).expect(200)
    ).body;
    expect(approved.reviews.map((r: { stage: string }) => r.stage)).toEqual([
      "TECHNICIAN",
      "SUPERVISOR",
      "MANAGEMENT",
    ]);
    expect(
      await db.auditLog.count({
        where: { entityId: order.id, event: "work_order_management_signed" },
      }),
    ).toBe(1);
    await patch(
      `${url}/items/${order.items[0].id}`,
      { result: "NA", note: "Rewrite history" },
      techCookie,
    ).expect(409);
  });
  it("prevents ordinary staff, premature reviews, blank decisions and forged attribution", async () => {
    const order = await inspectionJob();
    const url = `/work-orders/${order.id}/reviews`;
    await post(
      url,
      { stage: "SUPERVISOR", note: "Checked" },
      techCookie,
    ).expect(403);
    await post(url, { stage: "SUPERVISOR", note: "Checked" }).expect(409);
    await post(url, { stage: "SUPERVISOR", note: "" }).expect(400);
    await post(url, { stage: "TECHNICIAN", note: "Skip completion" }).expect(
      400,
    );
    await post(url, {
      stage: "SUPERVISOR",
      note: "Checked",
      actorId: other.id,
    }).expect(400);
  });
  it("prevents a technician with administrator access from reviewing their own completion", async () => {
    const order = await inspectionJob({
      items: [{ label: "Inspect casing", required: true }],
    });
    await patch(
      `/work-orders/${order.id}/items/${order.items[0].id}`,
      { result: "OK" },
      techCookie,
    ).expect(200);
    await patch(
      `/work-orders/${order.id}`,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    await db.user.update({ where: { id: tech.id }, data: { role: "ADMIN" } });
    await post(
      `/work-orders/${order.id}/reviews`,
      { stage: "SUPERVISOR", note: "Checked" },
      techCookie,
    ).expect(403);
  });
  it("serializes concurrent duplicate reviews into one immutable sign-off", async () => {
    const order = await createWork();
    await patch(`/work-orders/${order.id}`, { status: "IN_PROGRESS" }).expect(
      200,
    );
    await patch(`/work-orders/${order.id}`, { status: "COMPLETED" }).expect(
      200,
    );
    await db.user.update({ where: { id: other.id }, data: { role: "ADMIN" } });
    const results = await Promise.all([
      post(
        `/work-orders/${order.id}/reviews`,
        { stage: "SUPERVISOR", note: "Verified" },
        otherCookie,
      ),
      post(
        `/work-orders/${order.id}/reviews`,
        { stage: "SUPERVISOR", note: "Verified" },
        otherCookie,
      ),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await db.workReview.count({
        where: { workOrderId: order.id, stage: "SUPERVISOR" },
      }),
    ).toBe(1);
  });
});

describe("Review queues and current authorization", () => {
  it("keeps review queues distinct from work status and includes asset audit activity", async () => {
    await registeredAsset();
    expect((await get("/dashboard")).body.recent[0].event).toBe(
      "asset_registered",
    );
    const order = await createWork({}, techCookie);
    await patch(
      `/work-orders/${order.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    await patch(
      `/work-orders/${order.id}`,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    expect((await get("/work-orders?review=PENDING")).body.total).toBe(1);
    expect((await get("/work-orders?review=APPROVED")).body.total).toBe(0);
    expect(
      (await get("/work-orders?review=PENDING&status=OPEN")).body.total,
    ).toBe(0);
    await post(`/work-orders/${order.id}/reviews`, {
      stage: "SUPERVISOR",
      note: "Checked",
    }).expect(200);
    expect((await get("/work-orders?review=PENDING")).body.total).toBe(1);
    await db.user.update({ where: { id: other.id }, data: { role: "ADMIN" } });
    await post(
      `/work-orders/${order.id}/reviews`,
      { stage: "MANAGEMENT", note: "Accepted" },
      otherCookie,
    ).expect(200);
    expect((await get("/work-orders?review=PENDING")).body.total).toBe(0);
    expect((await get("/work-orders?review=APPROVED")).body.total).toBe(1);
  });
  it("rejects revoked sessions for assets and reviews", async () => {
    const order = await createWork({}, techCookie);
    await patch(
      `/work-orders/${order.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    await patch(
      `/work-orders/${order.id}`,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    await db.user.update({ where: { id: admin.id }, data: { sessionsRevokedAt: new Date() } });
    await post("/assets", assetBody()).expect(401);
    await post(`/work-orders/${order.id}/reviews`, {
      stage: "SUPERVISOR",
      note: "Checked",
    }).expect(401);
    expect(await db.workReview.count({ where: { stage: "SUPERVISOR" } })).toBe(
      0,
    );
  });
  it("rejects readings without units and ambiguous legacy/result updates", async () => {
    const order = await inspectionJob({
      items: [{ label: "Inspect casing", required: true }],
    });
    const path = `/work-orders/${order.id}/items/${order.items[0].id}`;
    await patch(path, { result: "OK", reading: 25 }, techCookie).expect(400);
    await patch(
      path,
      { result: "DEFECT", checked: true, note: "Ambiguous" },
      techCookie,
    ).expect(400);
  });
});

const followUp = (extra: object = {}) => ({
  title: "Repair maintenance defect",
  description: "Replace the damaged part and verify operation.",
  priority: "HIGH",
  ...extra,
});
async function defectJob(extra: object = {}) {
  const order = await inspectionJob(extra);
  await patch(
    `/work-orders/${order.id}/items/${order.items[0].id}`,
    {
      result: "DEFECT",
      reading: 95,
      note: "Temperature above normal; replacement required.",
    },
    techCookie,
  ).expect(200);
  return order;
}
const followPath = (order: { id: string; items: { id: string }[] }) =>
  `/work-orders/${order.id}/items/${order.items[0]!.id}/follow-ups`;
async function contact(userId: string, number: string, optedIn = true) {
  const existing = await db.whatsAppContact.findUnique({ where: { userId } });
  return patch(`/notifications/contacts/${userId}`, {
    number,
    optedIn,
    expectedUpdatedAt: existing?.updatedAt.toISOString() ?? null,
  }).expect(200);
}
describe("Defect follow-ups and task notifications", () => {
  it("creates bidirectional provenance with the same asset and original finding snapshot", async () => {
    const asset = await registeredAsset();
    const source = await defectJob({ assetId: asset.id, managerId: admin.id });
    const job = (
      await post(
        followPath(source),
        followUp({ assignedToId: tech.id }),
      ).expect(201)
    ).body;
    expect(job.sourceItemId).toBe(source.items[0].id);
    expect(job.assetId).toBe(asset.id);
    expect(job.managerId).toBe(admin.id);
    expect(job.planId).toBeNull();
    const detail = (await get(`/work-orders/${job.id}`)).body;
    expect(detail.sourceItem.workOrder.id).toBe(source.id);
    expect(detail.sourceFinding).toContain("replacement required");
    const parent = (await get(`/work-orders/${source.id}`)).body;
    expect(parent.items[0].followUps[0].id).toBe(job.id);
    expect(
      (await get(`/work-orders?sourceItemId=${source.items[0].id}`)).body.total,
    ).toBe(1);
    expect(
      await db.notification.count({
        where: { workOrderId: job.id, kind: "DEFECT_FOLLOW_UP" },
      }),
    ).toBe(2);
  });
  it("allows authorized staff to create self-assigned follow-ups after inspection completion", async () => {
    const source = await defectJob();
    await patch(
      `/work-orders/${source.id}`,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    const job = (
      await post(followPath(source), followUp(), techCookie).expect(201)
    ).body;
    expect(job.assignedToId).toBe(tech.id);
    await patch(
      `/work-orders/${job.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    await patch(
      `/work-orders/${job.id}`,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    expect((await get(`/work-orders/${source.id}`)).body.items[0].result).toBe(
      "DEFECT",
    );
  });
  it("rejects unknown, unrelated, non-defect and cancelled sources, and forged provenance", async () => {
    const source = await inspectionJob();
    const different = await inspectionJob();
    await post(followPath(source), followUp()).expect(409);
    await post(
      `/work-orders/${different.id}/items/${source.items[0].id}/follow-ups`,
      followUp(),
    ).expect(404);
    await post(
      `/work-orders/${crypto.randomUUID()}/items/${source.items[0].id}/follow-ups`,
      followUp(),
    ).expect(404);
    await patch(
      `/work-orders/${source.id}/items/${source.items[0].id}`,
      { result: "DEFECT", reading: 95, note: "Defect" },
      techCookie,
    ).expect(200);
    await post(
      followPath(source),
      followUp({ assetId: crypto.randomUUID() }),
    ).expect(400);
    await patch(`/work-orders/${source.id}`, { status: "CANCELLED" }).expect(
      200,
    );
    await post(followPath(source), followUp()).expect(409);
  });
  it("enforces current card authority, self-assignment and administrator-only manager routing", async () => {
    const source = await defectJob();
    await post(followPath(source), followUp(), "").expect(401);
    await post(followPath(source), followUp(), otherCookie).expect(403);
    await post(
      followPath(source),
      followUp({ assignedToId: other.id }),
      techCookie,
    ).expect(403);
    await post(
      followPath(source),
      followUp({ managerId: admin.id }),
      techCookie,
    ).expect(403);
    await post(
      followPath(source),
      followUp({ managerId: null }),
      techCookie,
    ).expect(403);
    await db.user.update({ where: { id: tech.id }, data: { sessionsRevokedAt: new Date() } });
    await post(followPath(source), followUp(), techCookie).expect(401);
    expect(
      await db.workOrder.count({ where: { sourceItemId: source.items[0].id } }),
    ).toBe(0);
  });
  it("serializes duplicate creation and allows a replacement after cancellation", async () => {
    const source = await defectJob();
    const results = await Promise.all([
      post(followPath(source), followUp()),
      post(followPath(source), followUp(), techCookie),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const created = results.find((r) => r.status === 201)!.body;
    await patch(`/work-orders/${created.id}`, { status: "CANCELLED" }).expect(
      200,
    );
    await post(followPath(source), followUp()).expect(201);
    expect(
      (await get(`/work-orders?sourceItemId=${source.items[0].id}`)).body.total,
    ).toBe(2);
  });
  it("has a database constraint against two active follow-ups for one item", async () => {
    const source = await defectJob();
    await post(followPath(source), followUp()).expect(201);
    await expect(
      db.workOrder.create({
        data: {
          title: "Duplicate",
          asset: "Generator",
          sourceItemId: source.items[0].id,
          createdById: admin.id,
        },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });
  it("preserves linked defect/asset provenance while allowing notes and administrative routing edits", async () => {
    const source = await defectJob();
    const job = (await post(followPath(source), followUp()).expect(201)).body;
    await patch(
      `/work-orders/${source.id}/items/${source.items[0].id}`,
      { result: "OK" },
      techCookie,
    ).expect(409);
    await patch(`/work-orders/${source.id}`, {
      asset: "Different generator",
    }).expect(409);
    await patch(`/work-orders/${job.id}`, {
      assetId: crypto.randomUUID(),
    }).expect(409);
    await patch(`/work-orders/${job.id}`, {
      sourceItemId: crypto.randomUUID(),
    }).expect(400);
    await patch(`/work-orders/${job.id}`, {
      managerId: admin.id,
      description: "Replacement ordered",
    }).expect(200);
    expect((await get(`/work-orders/${job.id}`)).body.sourceFinding).toContain(
      "replacement required",
    );
  });
  it("retains retired asset references on corrective work", async () => {
    const asset = await registeredAsset();
    const source = await defectJob({ assetId: asset.id });
    await db.asset.update({ where: { id: asset.id }, data: { active: false } });
    expect(
      (await post(followPath(source), followUp()).expect(201)).body.assetId,
    ).toBe(asset.id);
  });
  it("notifies the designated manager and assignee, deduplicating identical recipients", async () => {
    await db.user.update({ where: { id: other.id }, data: { role: "ADMIN" } });
    const order = await createWork({
      assignedToId: tech.id,
      managerId: other.id,
    });
    expect(
      (await db.notification.findMany({ where: { workOrderId: order.id } }))
        .map((n) => n.recipientId)
        .sort(),
    ).toEqual([tech.id, other.id].sort());
    const same = await createWork({
      assignedToId: admin.id,
      managerId: admin.id,
    });
    expect(
      await db.notification.count({ where: { workOrderId: same.id } }),
    ).toBe(1);
    await post("/work-orders", work({ managerId: tech.id })).expect(400);
  });
  it("falls back to active administrators if a designated manager becomes unavailable", async () => {
    await db.user.update({ where: { id: other.id }, data: { role: "ADMIN" } });
    const order = await createWork({
      assignedToId: tech.id,
      managerId: other.id,
    });
    await db.user.update({ where: { id: other.id }, data: { active: false } });
    await post(
      `/work-orders/${order.id}/notify`,
      { message: "Please review the job." },
      techCookie,
    ).expect(200);
    const sent = await db.notification.findMany({
      where: { workOrderId: order.id, kind: "MANUAL" },
    });
    expect(sent.map((n) => n.recipientId).sort()).toEqual(
      [tech.id, admin.id].sort(),
    );
  });
  it("sends one automatic alert per status change and includes old and new holders on reassignment", async () => {
    const order = await createWork({
      assignedToId: tech.id,
      managerId: admin.id,
    });
    await patch(
      `/work-orders/${order.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    await patch(
      `/work-orders/${order.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    expect(
      await db.notification.count({
        where: { workOrderId: order.id, kind: "STATUS_CHANGED" },
      }),
    ).toBe(2);
    await patch(`/work-orders/${order.id}`, { assignedToId: other.id }).expect(
      200,
    );
    const alerts = await db.notification.findMany({
      where: { workOrderId: order.id, kind: "ASSIGNED" },
    });
    expect(new Set(alerts.map((n) => n.recipientId))).toEqual(
      new Set([tech.id, other.id, admin.id]),
    );
  });
  it("keeps inbox reads and read acknowledgments private to the recipient", async () => {
    await createWork({ assignedToId: tech.id, managerId: admin.id });
    const inbox = (await get("/notifications", techCookie).expect(200)).body;
    expect(inbox.unreadCount).toBe(1);
    expect((await get("/notifications", otherCookie)).body.total).toBe(0);
    await patch(
      `/notifications/${inbox.notifications[0].id}/read`,
      {},
      otherCookie,
    ).expect(404);
    await patch(
      `/notifications/${inbox.notifications[0].id}/read`,
      {},
      techCookie,
    ).expect(200);
    const first = await db.notification.findUnique({
      where: { id: inbox.notifications[0].id },
    });
    await patch(
      `/notifications/${inbox.notifications[0].id}/read`,
      {},
      techCookie,
    ).expect(200);
    expect(
      (await db.notification.findUnique({ where: { id: first!.id } }))!.readAt,
    ).toEqual(first!.readAt);
    expect(
      (await get("/notifications?unread=true", techCookie)).body.total,
    ).toBe(0);
    expect((await get("/notifications", adminCookie)).body.unreadCount).toBe(1);
    await get("/notifications?recipientId=" + admin.id, techCookie).expect(400);
  });
  it("authorizes and audits manual notifications without allowing arbitrary recipients", async () => {
    const order = await createWork({ assignedToId: tech.id });
    await post(
      `/work-orders/${order.id}/notify`,
      { message: "Update" },
      otherCookie,
    ).expect(403);
    await post(`/work-orders/${order.id}/notify`, {
      message: "Update",
      recipientId: other.id,
    }).expect(400);
    await post(
      `/work-orders/${order.id}/notify`,
      { message: "Please attend the job." },
      techCookie,
    ).expect(200);
    expect(
      await db.auditLog.count({
        where: { entityId: order.id, event: "work_order_notification_sent" },
      }),
    ).toBe(1);
    await post(
      `/work-orders/${order.id}/notify`,
      { message: "  " },
      techCookie,
    ).expect(400);
  });
  it("requires administrator-authorized contact edits, valid unique numbers and optimistic versions", async () => {
    await patch(
      `/notifications/contacts/${tech.id}`,
      { number: "+9607000001", optedIn: true, expectedUpdatedAt: null },
      techCookie,
    ).expect(403);
    await patch(`/notifications/contacts/${tech.id}`, {
      number: "7000001",
      optedIn: true,
      expectedUpdatedAt: null,
    }).expect(400);
    await contact(tech.id, "+9607000001");
    await patch(`/notifications/contacts/${tech.id}`, {
      number: "+9607000001",
      optedIn: false,
      expectedUpdatedAt: null,
    }).expect(409);
    await patch(`/notifications/contacts/${other.id}`, {
      number: "+9607000001",
      optedIn: true,
      expectedUpdatedAt: null,
    }).expect(409);
    await get("/notifications/contacts", techCookie).expect(403);
    expect(JSON.stringify((await get("/team", techCookie)).body)).not.toContain(
      "+960",
    );
    expect(
      (await get("/notifications/settings", techCookie)).body.maskedNumber,
    ).toBe("••••0001");
  });
  it("creates WhatsApp jobs only for opted-in recipients when enabled", async () => {
    config.WHATSAPP_ENABLED = true;
    try {
      await contact(tech.id, "+9607000001");
      const order = await createWork({
        assignedToId: tech.id,
        managerId: admin.id,
      });
      const jobs = await db.whatsAppDelivery.findMany({
        where: { notification: { workOrderId: order.id } },
      });
      expect(jobs).toHaveLength(1);
      expect(jobs[0]!.status).toBe("QUEUED");
      expect(
        await db.notification.count({ where: { workOrderId: order.id } }),
      ).toBe(2);
      const inbox = (await get("/notifications", techCookie)).body;
      expect(JSON.stringify(inbox)).not.toContain("+9607000001");
      expect(JSON.stringify(inbox)).not.toContain("destination");
    } finally {
      config.WHATSAPP_ENABLED = false;
    }
  });
  it("keeps in-app delivery working without WhatsApp configuration and never backfills skipped sends", async () => {
    await contact(tech.id, "+9607000001");
    const order = await createWork({ assignedToId: tech.id });
    const job = await db.whatsAppDelivery.findFirst({
      where: { notification: { workOrderId: order.id } },
    });
    expect(job!.status).toBe("SKIPPED");
    expect(job!.lastErrorCode).toBe("NOT_CONFIGURED");
    expect((await get("/notifications", techCookie)).body.total).toBe(1);
  });
  it("cancels queued WhatsApp sends on self opt-out and number changes", async () => {
    config.WHATSAPP_ENABLED = true;
    try {
      await contact(tech.id, "+9607000001");
      await createWork({ assignedToId: tech.id });
      await post("/notifications/whatsapp/opt-out", {}, techCookie).expect(200);
      expect(
        await db.whatsAppDelivery.count({ where: { status: "QUEUED" } }),
      ).toBe(0);
      expect(
        (await db.whatsAppContact.findUnique({ where: { userId: tech.id } }))!
          .optedIn,
      ).toBe(false);
      await contact(tech.id, "+9607000001");
      await createWork({ assignedToId: tech.id });
      await contact(tech.id, "+9607000002");
      expect(
        await db.whatsAppDelivery.count({ where: { status: "QUEUED" } }),
      ).toBe(0);
    } finally {
      config.WHATSAPP_ENABLED = false;
    }
  });
});

async function queuedDelivery() {
  config.WHATSAPP_ENABLED = true;
  try {
    await contact(tech.id, "+9607000001");
    return await createWork({ assignedToId: tech.id, managerId: admin.id });
  } finally {
    config.WHATSAPP_ENABLED = false;
  }
}
describe("Durable WhatsApp delivery worker (provider is simulated)", () => {
  it("claims one job across concurrent workers and records provider acceptance", async () => {
    const order = await queuedDelivery();
    let calls = 0;
    const worker = new WhatsAppWorker(
      db,
      config.APP_ORIGIN,
      async (message) => {
        calls++;
        expect(message.to).toBe("+9607000001");
        expect(message.link).toBe(
          `${config.APP_ORIGIN}/work-orders/${order.id}`,
        );
        return "wamid-test-1";
      },
    );
    await Promise.all([worker.runOnce(), worker.runOnce()]);
    expect(calls).toBe(1);
    const job = await db.whatsAppDelivery.findFirst();
    expect(job!.status).toBe("ACCEPTED");
    expect(job!.providerMessageId).toBe("wamid-test-1");
    expect(await worker.runOnce()).toBe(false);
  });
  it("retries transient failures with bounded backoff and fails after five attempts", async () => {
    await queuedDelivery();
    const worker = new WhatsAppWorker(db, config.APP_ORIGIN, async () => {
      throw new DeliveryError("PROVIDER_HTTP_429", true);
    });
    for (let attempt = 1; attempt <= 5; attempt++) {
      await worker.runOnce();
      const job = (await db.whatsAppDelivery.findFirst())!;
      expect(job.attempts).toBe(attempt);
      expect(job.status).toBe(attempt === 5 ? "FAILED" : "QUEUED");
      if (attempt < 5) {
        expect(job.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
        expect(await worker.runOnce()).toBe(false);
        await db.whatsAppDelivery.update({
          where: { id: job.id },
          data: { nextAttemptAt: new Date(0) },
        });
      }
    }
    expect(await worker.runOnce()).toBe(false);
    expect(await db.notification.count()).toBe(2);
  });
  it("does not retry permanent provider failures or expose exception details", async () => {
    await queuedDelivery();
    const worker = new WhatsAppWorker(db, config.APP_ORIGIN, async () => {
      throw new DeliveryError("PROVIDER_HTTP_400", false);
    });
    await worker.runOnce();
    expect((await db.whatsAppDelivery.findFirst())!.status).toBe("FAILED");
    expect((await db.whatsAppDelivery.findFirst())!.lastErrorCode).toBe(
      "PROVIDER_HTTP_400",
    );
  });
  it("rechecks consent, current number and active account before sending", async () => {
    await queuedDelivery();
    await db.whatsAppContact.update({
      where: { userId: tech.id },
      data: { optedIn: false },
    });
    let calls = 0;
    const worker = new WhatsAppWorker(db, config.APP_ORIGIN, async () => {
      calls++;
      return "never";
    });
    await worker.runOnce();
    expect(calls).toBe(0);
    expect((await db.whatsAppDelivery.findFirst())!.status).toBe("SKIPPED");
    await db.whatsAppContact.update({
      where: { userId: tech.id },
      data: { optedIn: true, number: "+9607000002" },
    });
    await db.whatsAppDelivery.updateMany({ data: { status: "QUEUED" } });
    await worker.runOnce();
    expect(calls).toBe(0);
    await db.whatsAppContact.update({
      where: { userId: tech.id },
      data: { number: "+9607000001" },
    });
    await db.user.update({ where: { id: tech.id }, data: { active: false } });
    await db.whatsAppDelivery.updateMany({ data: { status: "QUEUED" } });
    await worker.runOnce();
    expect(calls).toBe(0);
  });
  it("recovers expired leases and terminates exhausted crashed jobs", async () => {
    await queuedDelivery();
    const job = (await db.whatsAppDelivery.findFirst())!;
    await db.whatsAppDelivery.update({
      where: { id: job.id },
      data: {
        status: "PROCESSING",
        leaseUntil: new Date(0),
        leaseToken: "crashed",
        attempts: 1,
      },
    });
    const worker = new WhatsAppWorker(
      db,
      config.APP_ORIGIN,
      async () => "recovered",
    );
    await worker.runOnce();
    expect((await db.whatsAppDelivery.findFirst())!.status).toBe("ACCEPTED");
    await db.whatsAppDelivery.update({
      where: { id: job.id },
      data: { status: "PROCESSING", leaseUntil: new Date(0), attempts: 5 },
    });
    expect(await worker.runOnce()).toBe(false);
    expect((await db.whatsAppDelivery.findFirst())!.status).toBe("FAILED");
  });
});

describe("Follow-up scheduling and delivery boundaries", () => {
  it("never reschedules a preventive plan when a linked corrective job is completed", async () => {
    const p = await createPlan({
      items: [{ label: "Temperature", required: true, readingUnit: "°C" }],
      managerId: admin.id,
    });
    const run = (
      await post(`/maintenance-plans/${p.id}/work-orders`, {
        assignedToId: tech.id,
      }).expect(201)
    ).body;
    const order = (
      await patch(
        `/work-orders/${run.id}`,
        { status: "IN_PROGRESS" },
        techCookie,
      ).expect(200)
    ).body;
    await patch(
      `/work-orders/${run.id}/items/${order.items[0].id}`,
      { result: "DEFECT", reading: 95, note: "Repair needed" },
      techCookie,
    ).expect(200);
    await patch(
      `/work-orders/${run.id}`,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    const scheduled = await db.maintenancePlan.findUniqueOrThrow({
      where: { id: p.id },
    });
    const repair = (
      await post(followPath(order), followUp(), techCookie).expect(201)
    ).body;
    await patch(
      `/work-orders/${repair.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    await patch(
      `/work-orders/${repair.id}`,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    const after = await db.maintenancePlan.findUniqueOrThrow({
      where: { id: p.id },
    });
    expect(after.nextDueAt).toEqual(scheduled.nextDueAt);
    expect(after.updatedAt).toEqual(scheduled.updatedAt);
  });
  it("blocks anonymous/expired and revoked sessions from private notification access", async () => {
    await get("/notifications", "").expect(401);
    const expired = auth.sessions.fresh(admin.id);
    await db.session.create({ data: { ...expired.data, expiresAt: new Date(0) } });
    await get("/notifications", "nfc_session=" + expired.token).expect(401);
    await db.user.update({ where: { id: tech.id }, data: { sessionsRevokedAt: new Date() } });
    await get("/notifications", techCookie).expect(401);
    await post("/notifications/whatsapp/opt-out", {}, techCookie).expect(401);
  });
  it("rate-limits manual reminders independently of automatic notifications", async () => {
    const order = await createWork({
      assignedToId: tech.id,
      managerId: admin.id,
    });
    for (let i = 0; i < 10; i++)
      await post(
        `/work-orders/${order.id}/notify`,
        { message: "Reminder" },
        techCookie,
      ).expect(200);
    await post(
      `/work-orders/${order.id}/notify`,
      { message: "Too many" },
      techCookie,
    ).expect(429);
    expect(
      await db.notification.count({
        where: { workOrderId: order.id, kind: "MANUAL" },
      }),
    ).toBe(20);
  });
});

describe("My Work and unified asset pages", () => {
  it("scopes personal queues to the authenticated user and separates due, waiting and submitted work", async () => {
    const today = new EngineeringService(auth).today.toISOString().slice(0, 10);
    const due = await createWork({ assignedToId: tech.id, dueAt: today });
    const late = await createWork({
      assignedToId: tech.id,
      dueAt: "2000-01-01",
    });
    await createWork({ assignedToId: other.id, dueAt: today });
    await patch(
      `/work-orders/${late.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    await patch(
      `/work-orders/${late.id}`,
      await blocker(late.id, "Awaiting replacement filter"),
      techCookie,
    ).expect(200);
    const mine = (await get("/my-work", techCookie).expect(200)).body;
    expect(mine.total).toBe(2);
    expect(mine.stats.dueToday).toBe(1);
    expect(mine.stats.overdue).toBe(1);
    expect(mine.stats.waiting).toBe(1);
    expect(
      (await get("/my-work?view=waiting", techCookie)).body.orders[0].id,
    ).toBe(late.id);
    expect(
      (await get("/my-work?view=today", techCookie)).body.orders[0].id,
    ).toBe(due.id);
    await get("/my-work?assignedTo=" + other.id, techCookie).expect(400);
    await get("/my-work", "").expect(401);
  });
  it("shows only eligible independent review jobs and no staff review queue", async () => {
    const job = await createWork({}, techCookie);
    await patch(
      `/work-orders/${job.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    await patch(
      `/work-orders/${job.id}`,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    expect((await get("/my-work?view=reviews")).body.orders[0].id).toBe(job.id);
    expect((await get("/my-work?view=submitted", techCookie)).body.total).toBe(
      1,
    );
    expect((await get("/my-work?view=reviews", techCookie)).body.total).toBe(0);
    await post(`/work-orders/${job.id}/reviews`, {
      stage: "SUPERVISOR",
      note: "Verified",
    }).expect(200);
    expect((await get("/my-work?view=reviews")).body.total).toBe(0);
  });
  it("returns paginated personal queues without leaking other users jobs", async () => {
    await db.workOrder.createMany({
      data: Array.from({ length: 21 }, (_, i) => ({
        title: `My job ${i}`,
        asset: "Generator",
        assignedToId: tech.id,
        createdById: admin.id,
      })),
    });
    const result = (await get("/my-work?page=2", techCookie)).body;
    expect(result.total).toBe(21);
    expect(result.orders).toHaveLength(1);
    expect(result.orders[0].assignedToId).toBe(tech.id);
  });
  it("unifies only the selected assets work, defects, plans, readings and safe activity", async () => {
    const asset = await registeredAsset();
    const otherAsset = await registeredAsset({ assetTag: "OTHER" });
    const job = await defectJob({ assetId: asset.id });
    await inspectionJob({ assetId: otherAsset.id });
    await createPlan({ assetId: asset.id });
    const overview = (await get(`/assets/${asset.id}`, techCookie).expect(200))
      .body;
    expect(overview.asset.condition).toBe("UNKNOWN");
    expect(overview.stats.jobs).toBe(1);
    expect(overview.stats.defects).toBe(1);
    const pending = (
      await get(`/assets/${asset.id}?view=work&focus=review`, techCookie)
    ).body;
    expect(pending.total).toBe(0);
    expect(pending.records).toEqual([]);
    const outstanding = (
      await get(`/assets/${asset.id}?view=work&focus=outstanding`, techCookie)
    ).body;
    expect(outstanding.total).toBe(1);
    expect(outstanding.records[0].id).toBe(job.id);
    expect(
      (await get(`/assets/${asset.id}?view=work`, techCookie)).body.records.map(
        (j: { id: string }) => j.id,
      ),
    ).toEqual([job.id]);
    expect(
      (await get(`/assets/${asset.id}?view=plans`, techCookie)).body.total,
    ).toBe(1);
    expect(
      (await get(`/assets/${asset.id}?view=readings`, techCookie)).body
        .records[0].reading,
    ).toBe(95);
    expect(
      (await get(`/assets/${asset.id}?view=defects`, techCookie)).body
        .records[0].resolution,
    ).toBe("OPEN");
    const activity = (
      await get(`/assets/${asset.id}?view=activity`, techCookie)
    ).body;
    expect(activity.total).toBeGreaterThan(0);
    expect(JSON.stringify(activity.records)).not.toContain("127.0.0.1");
    expect(activity.records[0]).not.toHaveProperty("ip");
    await get(`/assets/${crypto.randomUUID()}`).expect(404);
    await get(`/assets/${asset.id}?view=unknown`).expect(400);
  });
  it("records explicit administrator asset assessments with reasons, attribution and stale-edit protection", async () => {
    const asset = await registeredAsset();
    const body = {
      condition: "OUT_OF_SERVICE",
      reason: "Unsafe bearing; isolated pending repair",
      expectedUpdatedAt: asset.updatedAt,
    };
    await post(`/assets/${asset.id}/condition`, body, techCookie).expect(403);
    await post(`/assets/${asset.id}/condition`, { ...body, reason: "" }).expect(
      400,
    );
    await post(`/assets/${asset.id}/condition`, body).expect(200);
    await post(`/assets/${asset.id}/condition`, {
      ...body,
      condition: "IN_SERVICE",
    }).expect(409);
    const history = (
      await get(`/assets/${asset.id}?view=condition`, techCookie)
    ).body;
    expect(history.records[0].from).toBe("UNKNOWN");
    expect(history.records[0].to).toBe("OUT_OF_SERVICE");
    expect(history.records[0].actor.username).toBe(admin.username);
    expect(
      await db.auditLog.count({
        where: { entityId: asset.id, event: "asset_condition_changed" },
      }),
    ).toBe(1);
  });
  it("keeps inactive assets and condition history readable", async () => {
    const asset = await registeredAsset();
    await db.asset.update({ where: { id: asset.id }, data: { active: false } });
    expect(
      (await get(`/assets/${asset.id}`, techCookie)).body.asset.active,
    ).toBe(false);
  });
});

describe("Waiting, correction rounds and verified closure", () => {
  it("requires a blocker reason, enforces permissions and preserves the first start time when resumed", async () => {
    const job = await inspectionJob();
    const started = job.startedAt;
    await patch(
      `/work-orders/${job.id}`,
      { status: "WAITING" },
      techCookie,
    ).expect(400);
    await patch(
      `/work-orders/${job.id}`,
      { status: "WAITING", waitingReason: "Parts" },
      otherCookie,
    ).expect(403);
    await patch(
      `/work-orders/${job.id}`,
      await blocker(job.id, "Replacement part ordered"),
      techCookie,
    ).expect(200);
    await patch(
      `/work-orders/${job.id}/items/${job.items[0].id}`,
      { result: "OK", reading: 25 },
      techCookie,
    ).expect(409);
    await patch(
      `/work-orders/${job.id}`,
      { status: "COMPLETED" },
      techCookie,
    ).expect(409);
    const overview = (await get("/dashboard")).body;
    expect(
      overview.distribution.find(
        (r: { status: string }) => r.status === "WAITING",
      ).count,
    ).toBe(1);
    const resumed = (
      await patch(
        `/work-orders/${job.id}`,
        { status: "IN_PROGRESS" },
        techCookie,
      ).expect(200)
    ).body;
    expect(resumed.startedAt).toBe(started);
    expect(resumed.waitingReason).toBe("");
    expect(
      await db.notification.count({
        where: { workOrderId: job.id, kind: "STATUS_CHANGED" },
      }),
    ).toBe(6);
  });
  it("returns work for correction while preserving the original submission snapshot", async () => {
    const job = await inspectionJob();
    await patch(
      `/work-orders/${job.id}/items/${job.items[0].id}`,
      { result: "OK", reading: 25, note: "Initial reading" },
      techCookie,
    ).expect(200);
    const submitted = (
      await patch(`/work-orders/${job.id}`, { status: "COMPLETED" }, techCookie)
    ).body;
    const returned = (
      await post(`/work-orders/${job.id}/reviews`, {
        stage: "SUPERVISOR",
        decision: "RETURNED",
        note: "Recheck under load",
        expectedRound: 1,
        expectedUpdatedAt: submitted.updatedAt,
      }).expect(200)
    ).body;
    expect(returned.status).toBe("IN_PROGRESS");
    expect(returned.reviewRound).toBe(2);
    expect(returned.closedAt).toBeNull();
    expect(
      returned.reviews.find((r: { stage: string }) => r.stage === "TECHNICIAN")
        .snapshot.items[0].reading,
    ).toBe(25);
    await patch(
      `/work-orders/${job.id}/items/${job.items[0].id}`,
      { result: "OK", reading: 30, note: "Rechecked under load" },
      techCookie,
    ).expect(200);
    const resubmitted = (
      await patch(
        `/work-orders/${job.id}`,
        { status: "COMPLETED" },
        techCookie,
      ).expect(200)
    ).body;
    expect(
      resubmitted.reviews.filter(
        (r: { stage: string }) => r.stage === "TECHNICIAN",
      ),
    ).toHaveLength(2);
    expect(
      resubmitted.reviews.find(
        (r: { round: number; stage: string }) =>
          r.round === 1 && r.stage === "TECHNICIAN",
      ).snapshot.items[0].reading,
    ).toBe(25);
    expect(
      resubmitted.reviews.find(
        (r: { round: number; stage: string }) =>
          r.round === 2 && r.stage === "TECHNICIAN",
      ).snapshot.items[0].reading,
    ).toBe(30);
    expect(
      await db.notification.count({
        where: { workOrderId: job.id, kind: "RETURNED_FOR_CORRECTION" },
      }),
    ).toBe(2);
  });
  it("closes only after independent approvals and retains equipment condition", async () => {
    const asset = await registeredAsset();
    await db.asset.update({
      where: { id: asset.id },
      data: { condition: "OUT_OF_SERVICE" },
    });
    const job = await createWork({ assignedToId: tech.id, assetId: asset.id });
    await patch(
      `/work-orders/${job.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    const submitted = (
      await patch(`/work-orders/${job.id}`, { status: "COMPLETED" }, techCookie)
    ).body;
    expect(submitted.closedAt).toBeNull();
    await post(`/work-orders/${job.id}/reviews`, {
      stage: "SUPERVISOR",
      note: "Inspection verified",
    }).expect(200);
    await db.user.update({ where: { id: other.id }, data: { role: "ADMIN" } });
    const closed = (
      await post(
        `/work-orders/${job.id}/reviews`,
        { stage: "MANAGEMENT", note: "Accepted recorded work" },
        otherCookie,
      ).expect(200)
    ).body;
    expect(closed.closedAt).toBeTruthy();
    expect(
      (await db.asset.findUniqueOrThrow({ where: { id: asset.id } })).condition,
    ).toBe("OUT_OF_SERVICE");
    expect((await get("/my-work?view=submitted", techCookie)).body.total).toBe(
      0,
    );
    await post(
      `/work-orders/${job.id}/reviews`,
      { stage: "MANAGEMENT", decision: "RETURNED", note: "Rewrite" },
      otherCookie,
    ).expect(409);
    expect(
      await db.auditLog.count({
        where: { entityId: job.id, event: "work_order_closed" },
      }),
    ).toBe(1);
  });
  it("blocks stale and self reviews after a correction and supports management return", async () => {
    const job = await createWork({}, techCookie);
    await patch(
      `/work-orders/${job.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    );
    await patch(`/work-orders/${job.id}`, { status: "COMPLETED" }, techCookie);
    await post(`/work-orders/${job.id}/reviews`, {
      stage: "SUPERVISOR",
      note: "Verified",
    }).expect(200);
    await db.user.update({ where: { id: other.id }, data: { role: "ADMIN" } });
    await post(
      `/work-orders/${job.id}/reviews`,
      {
        stage: "MANAGEMENT",
        decision: "RETURNED",
        note: "Need load-test evidence",
      },
      otherCookie,
    ).expect(200);
    await patch(
      `/work-orders/${job.id}`,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    await post(`/work-orders/${job.id}/reviews`, {
      stage: "SUPERVISOR",
      note: "Old round",
      expectedRound: 1,
    }).expect(409);
    await post(`/work-orders/${job.id}/reviews`, {
      stage: "SUPERVISOR",
      note: "Unversioned",
    }).expect(409);
    await post(`/work-orders/${job.id}/reviews`, {
      stage: "SUPERVISOR",
      note: "New review",
      expectedRound: 2,
    }).expect(200);
    await post(`/work-orders/${job.id}/reviews`, {
      stage: "MANAGEMENT",
      note: "Self approve",
      expectedRound: 2,
    }).expect(403);
    await post(
      `/work-orders/${job.id}/reviews`,
      { stage: "MANAGEMENT", note: "Verified round two", expectedRound: 2 },
      otherCookie,
    ).expect(200);
  });
  it("never advances a maintenance schedule twice when a job is returned and resubmitted", async () => {
    const p = await createPlan();
    const job = (
      await post(`/maintenance-plans/${p.id}/work-orders`, {}, techCookie)
    ).body;
    const started = (
      await patch(
        `/work-orders/${job.id}`,
        { status: "IN_PROGRESS" },
        techCookie,
      )
    ).body;
    await patch(
      `/work-orders/${job.id}/items/${started.items[0].id}`,
      { result: "OK" },
      techCookie,
    );
    await patch(
      `/work-orders/${job.id}`,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    const before = await db.maintenancePlan.findUniqueOrThrow({
      where: { id: p.id },
    });
    await post(`/work-orders/${job.id}/reviews`, {
      stage: "SUPERVISOR",
      decision: "RETURNED",
      note: "Clarify result",
    }).expect(200);
    await patch(
      `/work-orders/${job.id}`,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    const after = await db.maintenancePlan.findUniqueOrThrow({
      where: { id: p.id },
    });
    expect(after.nextDueAt).toEqual(before.nextDueAt);
    expect(after.updatedAt).toEqual(before.updatedAt);
  });
  it("keeps a submitted corrective job attached to an unresolved defect until verification", async () => {
    const source = await defectJob();
    const job = (await post(followPath(source), followUp(), techCookie)).body;
    await patch(
      `/work-orders/${job.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    );
    await patch(`/work-orders/${job.id}`, { status: "COMPLETED" }, techCookie);
    await post(followPath(source), followUp(), techCookie).expect(409);
    await post(`/work-orders/${job.id}/reviews`, {
      stage: "SUPERVISOR",
      note: "Verified",
    });
    await db.user.update({ where: { id: other.id }, data: { role: "ADMIN" } });
    await post(
      `/work-orders/${job.id}/reviews`,
      { stage: "MANAGEMENT", note: "Accepted" },
      otherCookie,
    ).expect(200);
    await post(followPath(source), followUp(), techCookie).expect(201);
  });
});

describe("Job evidence, linked custody and manager attention", () => {
  async function photo(
    jobId: string,
    extra: Record<string, string> = {},
    c = techCookie,
    bytes?: Buffer,
  ) {
    const image =
      bytes ??
      (await sharp({
        create: { width: 60, height: 40, channels: 3, background: "#00aa88" },
      })
        .withMetadata()
        .png()
        .toBuffer());
    return request(server)
      .post(
        `/api/engineering/work-orders/${jobId}/photos?${new URLSearchParams({ caption: "Seal after inspection", ...extra })}`,
      )
      .set("Origin", config.APP_ORIGIN)
      .set("Cookie", c)
      .set("Content-Type", "image/png")
      .send(image);
  }
  async function tool() {
    return (
      await post("/tools", {
        categoryId: (await db.toolCategory.findUniqueOrThrow({where:{code:"PWT"}})).id,
        name: "Torque wrench",
      }).expect(201)
    ).body;
  }
  it("copies checklist sections into jobs without changing old job snapshots", async () => {
    const p = await createPlan({
      items: [
        {
          label: "Read outlet",
          readingUnit: "°C",
          section: "Cooling",
          required: true,
        },
      ],
    });
    const job = (
      await post(
        `/maintenance-plans/${p.id}/work-orders`,
        {},
        techCookie,
      ).expect(201)
    ).body;
    expect((await get(`/work-orders/${job.id}`)).body.items[0].section).toBe(
      "Cooling",
    );
    await db.maintenanceItem.updateMany({
      where: { planId: p.id },
      data: { section: "Changed" },
    });
    expect((await get(`/work-orders/${job.id}`)).body.items[0].section).toBe(
      "Cooling",
    );
  });
  it("stores normalized private photo evidence tied to a checklist item and strips metadata", async () => {
    const job = await inspectionJob();
    const saved = await photo(job.id, { itemId: job.items[0].id });
    expect(saved.status).toBe(201);
    expect(saved.body.itemId).toBe(job.items[0].id);
    expect(saved.body).not.toHaveProperty("content");
    const gallery = await get(`/work-orders/${job.id}/photos`);
    expect(gallery.body.photos).toHaveLength(1);
    const path = `/work-orders/${job.id}/photos/${saved.body.id}/content`;
    await get(path, "").expect(401);
    const image = await get(path).expect(200);
    expect(image.headers["content-type"]).toContain("image/webp");
    const meta = await sharp(image.body).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.width).toBe(60);
    expect(
      await db.auditLog.count({
        where: { event: "work_photo_added", entityId: job.id },
      }),
    ).toBe(1);
  });
  it("rejects unauthorized, cross-job and malformed photo evidence", async () => {
    const job = await inspectionJob(),
      different = await inspectionJob();
    expect((await photo(job.id, {}, otherCookie)).status).toBe(403);
    expect(
      (await photo(job.id, { itemId: different.items[0].id })).status,
    ).toBe(404);
    expect(
      (await photo(job.id, {}, techCookie, Buffer.from("<svg/>"))).status,
    ).toBe(400);
    expect(
      (
        await photo(
          job.id,
          {},
          techCookie,
          Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        )
      ).status,
    ).toBe(400);
    expect(
      (await photo(job.id, {}, techCookie, Buffer.alloc(5 * 1024 * 1024 + 1)))
        .status,
    ).toBe(413);
    expect(await db.workPhoto.count()).toBe(0);
  });
  it("soft removes draft evidence but preserves submitted evidence through correction rounds", async () => {
    const job = await inspectionJob();
    const removed = await photo(job.id);
    const remove = (id: string) =>
      request(server)
        .delete(`/api/engineering/work-orders/${job.id}/photos/${id}`)
        .set("Origin", config.APP_ORIGIN)
        .set("Cookie", techCookie);
    await remove(removed.body.id).expect(200);
    await get(
      `/work-orders/${job.id}/photos/${removed.body.id}/content`,
    ).expect(404);
    const saved = await photo(job.id);
    await patch(
      `/work-orders/${job.id}/items/${job.items[0].id}`,
      { result: "OK", reading: 20 },
      techCookie,
    ).expect(200);
    const submitted = (
      await patch(
        `/work-orders/${job.id}`,
        { status: "COMPLETED" },
        techCookie,
      ).expect(200)
    ).body;
    const snapshot = submitted.reviews.find(
      (r: { stage: string }) => r.stage === "TECHNICIAN",
    ).snapshot;
    expect(snapshot.photos[0].id).toBe(saved.body.id);
    expect((await photo(job.id)).status).toBe(409);
    await post(`/work-orders/${job.id}/reviews`, {
      stage: "SUPERVISOR",
      decision: "RETURNED",
      note: "Add wider photo",
    }).expect(200);
    await remove(saved.body.id).expect(409);
    expect((await photo(job.id)).status).toBe(201);
    expect(
      (await get(`/work-orders/${job.id}/photos`)).body.photos.filter(
        (p: { locked: boolean }) => p.locked,
      ),
    ).toHaveLength(1);
  });
  it("limits evidence uploads by user even across jobs", async () => {
    const job = await inspectionJob();
    for (let i = 0; i < 10; i++) expect((await photo(job.id)).status).toBe(201);
    expect((await photo(job.id)).status).toBe(429);
  });
  it("links tool custody to the assigned job and preserves it after submission and return", async () => {
    const job = await createWork({ assignedToId: tech.id }),
      t = await tool();
    await post(`/tools/${t.id}/issues`, {
      staffId: other.id,
      workOrderId: job.id,
    }).expect(409);
    const issue = (
      await post(`/tools/${t.id}/issues`, {
        staffId: tech.id,
        workOrderId: job.id,
      }).expect(201)
    ).body;
    expect(issue.workOrder.id).toBe(job.id);
    await patch(
      `/work-orders/${job.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    await patch(
      `/work-orders/${job.id}`,
      { status: "COMPLETED" },
      techCookie,
    ).expect(200);
    const detail = (await get(`/work-orders/${job.id}`)).body;
    expect(detail.toolIssues[0].returnedAt).toBeNull();
    await post(`/tools/${t.id}/issues/${issue.id}/return`, {
      condition: "GOOD",
    }).expect(200);
    const history = (await get(`/work-orders/${job.id}`)).body.toolIssues[0];
    expect(history.returnedAt).not.toBeNull();
    expect(history.workOrderId).toBe(job.id);
    expect(history.staff.id).toBe(tech.id);
    await post(`/tools/${t.id}/issues`, {
      staffId: tech.id,
      workOrderId: job.id,
    }).expect(409);
  });
  it("rejects unknown jobs and staff authorization for tool issue", async () => {
    const t = await tool();
    await post(`/tools/${t.id}/issues`, {
      staffId: tech.id,
      workOrderId: crypto.randomUUID(),
    }).expect(404);
    const job = await createWork({ assignedToId: tech.id });
    await post(
      `/tools/${t.id}/issues`,
      { staffId: tech.id, workOrderId: job.id },
      techCookie,
    ).expect(403);
    expect(await db.toolIssue.count()).toBe(0);
  });
  it("restricts manager attention and returns queues matching counters", async () => {
    await get("/attention", techCookie).expect(403);
    await get("/attention", "").expect(401);
    const unassigned = await createWork({
      priority: "URGENT",
      dueAt: "2020-01-01",
    });
    const waiting = await createWork({ assignedToId: tech.id });
    await patch(
      `/work-orders/${waiting.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    await patch(
      `/work-orders/${waiting.id}`,
      await blocker(waiting.id, "Awaiting parts"),
      techCookie,
    ).expect(200);
    const t = await tool();
    await post(`/tools/${t.id}/issues`, {
      staffId: tech.id,
    }).expect(201);
    await db.toolIssue.updateMany({
      where: { toolId: t.id },
      data: { expectedReturnAt: new Date("2020-01-01") },
    });
    const first = (await get("/attention?view=unassigned").expect(200)).body;
    expect(first.stats.unassigned).toBe(1);
    expect(first.records[0].id).toBe(unassigned.id);
    expect(first.stats.blocked).toBe(1);
    expect(first.stats.tools).toBe(1);
    expect(first.stats.overdue).toBe(1);
    for (const view of [
      "unassigned",
      "priority",
      "overdue",
      "reviews",
      "blocked",
      "assets",
      "tools",
      "delivery",
    ]) {
      const response = (await get("/attention?view=" + view).expect(200)).body;
      expect(response.total).toBe(first.stats[view]);
      expect(response.records.length).toBe(response.total);
    }
  });
});

describe("Staff and user administration", () => {
  it("allows multiple new accounts with the optional staff number omitted", async () => {
    for (const username of ["optional-number-a", "optional-number-b"]) {
      const result = await post("/staff", {
        username,
        fullName: "New Technician",
        phoneNumber: username.endsWith("a") ? "+9607000091" : "+9607000092",
      }).expect(201);
      expect(result.body.staffNumber).toMatch(/^STF-\d{3,}$/);
    }
  });
  it("rejects stale administrator authority after sessions are ended", async () => {
    const actor = await auth.sessions.resolve(adminCookie.split("=")[1]);
    await post(`/staff/${admin.id}/end-sessions`, { expectedUpdatedAt: admin.updatedAt.toISOString() }).expect(200);
    await expect(db.$transaction(tx => new EngineeringService(auth).writeSession(tx, actor!))).rejects.toMatchObject({ status: 401 });
    await get("/staff").expect(401);
  });

  let phoneSequence = 200;
  const profile = (extra: object = {}) => ({
    username: "new-electrician",
    fullName: "Aisha Ahmed",
    jobTitle: "Electrician",
    department: "Engineering",
    email: "aisha@example.test",
    phoneNumber: "+9607" + String(++phoneSequence).padStart(6, "0"),
    role: "TECHNICIAN",
    ...extra,
  });
  const edit = (
    staff: {
      updatedAt: string;
      username: string;
      fullName?: string;
      staffNumber?: string | null;
      jobTitle?: string;
      department?: string;
      email?: string;
      phoneNumber?: string | null;
      role?: string;
      active?: boolean;
    },
    extra: object = {},
  ) => ({
    fullName: staff.fullName || staff.username,
    jobTitle: staff.jobTitle ?? "",
    department: staff.department || "Engineering",
    email: staff.email ?? "",
    phoneNumber: staff.phoneNumber ?? null,
    role: staff.role ?? "TECHNICIAN",
    active: staff.active ?? true,
    expectedUpdatedAt: staff.updatedAt,
    ...extra,
  });
  async function createStaff(extra: object = {}) {
    return (await post("/staff", profile(extra)).expect(201)).body;
  }
  async function account(id = tech.id) {
    return (await get(`/staff/${id}`).expect(200)).body;
  }
  it("requires a full administrator session for staff reads and writes", async () => {
    await get("/staff", "").expect(401);
    await get("/staff", techCookie).expect(403);
    await get(`/staff/${admin.id}`, techCookie).expect(403);
    await post("/staff", profile(), techCookie).expect(403);
    await patch(
      `/staff/${admin.id}`,
      edit(await account(admin.id)),
      techCookie,
    ).expect(403);
    await post(
      `/staff/${admin.id}/end-sessions`,
      { expectedUpdatedAt: admin.updatedAt.toISOString() },
      techCookie,
    ).expect(403);
    const expired = auth.sessions.fresh(admin.id);
    await db.session.create({ data: { ...expired.data, expiresAt: new Date(0) } });
    await get("/staff", "nfc_session=" + expired.token).expect(401);
  });
  it("creates a staff profile with a phone number and no session", async () => {
    const created = await createStaff();
    expect(created.staffNumber).toMatch(/^STF-\d{3,}$/);
    expect(created.active).toBe(true);
    expect(created.role).toBe("TECHNICIAN");
    expect(created).not.toHaveProperty("webauthnHandle");
    expect(created).not.toHaveProperty("sessionsRevokedAt");
    expect(await db.session.count({ where: { userId: created.id } })).toBe(0);
    expect(
      await db.auditLog.count({
        where: {
          event: "staff_created",
          entityId: created.id,
          actorId: admin.id,
        },
      }),
    ).toBe(1);
    expect(
      (await get("/team", techCookie)).body.users.some(
        (u: { id: string }) => u.id === created.id,
      ),
    ).toBe(true);
  });
  it("assigns increasing staff numbers and rejects client-supplied numbers", async () => {
    const first = await createStaff();
    const second = await createStaff({username:"another-user"});
    expect(Number(second.staffNumber.slice(4))).toBe(Number(first.staffNumber.slice(4))+1);
    await post("/staff",profile()).expect(409);
    await post("/staff",profile({username:"manual-number",staffNumber:"STF-001"})).expect(400);
    await patch(`/staff/${first.id}`,{...edit(first),staffNumber:"STF-999"}).expect(400);
  });
  it("rejects malformed profiles, invalid roles and client attribution fields", async () => {
    await post("/staff", profile({ fullName: "" })).expect(400);
    await post("/staff", profile({ email: "not-an-email" })).expect(400);
    await post("/staff", profile({ role: "OWNER" })).expect(400);
    await post("/staff", profile({ active: false })).expect(400);
    await post("/staff", profile({ sessionsRevokedAt: null })).expect(400);
    const created = await createStaff();
    await patch(`/staff/${created.id}`, {
      ...edit(created),
      username: "renamed",
    }).expect(400);
  });
  it("searches and paginates staff profiles with status and role filters", async () => {
    const activeUser = await createStaff();
    const otherUser = await createStaff({
      username: "inactive-user",
    });
    await patch(
      `/staff/${otherUser.id}`,
      edit(otherUser, { active: false }),
    ).expect(200);
    const list = (await get("/staff?search="+activeUser.staffNumber+"&status=ACTIVE").expect(200))
      .body;
    expect(list.total).toBe(1);
    expect(list.users[0].username).toBe("new-electrician");
    expect(list.stats.inactive).toBe(1);
    expect(list.stats.admins).toBe(1);
    expect((await get("/staff?role=ADMIN")).body.users).toHaveLength(1);
    expect((await get("/staff?page=2")).body.users).toHaveLength(0);
    const text = JSON.stringify(list);
    expect(text).not.toContain("webauthnHandle");
    expect(text).not.toContain("cardNumberDigest");
    expect(text).not.toContain("tokenHash");
  });
  it("edits profiles with optimistic concurrency and keeps ordinary sessions working", async () => {
    const before = await account();
    await patch(
      `/staff/${tech.id}`,
      edit(before, {
        fullName: "Updated technician",
        jobTitle: "Mechanical technician",
      }),
    ).expect(200);
    await patch(
      `/staff/${tech.id}`,
      edit(before, { fullName: "Stale edit" }),
    ).expect(409);
    await get("/my-work", techCookie).expect(200);
    expect(
      (await get("/team", techCookie)).body.users.find(
        (u: { id: string }) => u.id === tech.id,
      ).fullName,
    ).toBe("Updated technician");
  });
  it("blocks deactivated cards, removes assignment eligibility and never resurrects old sessions", async () => {
    const old = await account();
    const inactive = (
      await patch(`/staff/${tech.id}`, edit(old, { active: false })).expect(200)
    ).body;
    await get("/my-work", techCookie).expect(401);
    expect((await db.user.findUniqueOrThrow({where:{id:tech.id}})).active).toBe(false);
    expect(
      (await get("/team")).body.users.some(
        (u: { id: string }) => u.id === tech.id,
      ),
    ).toBe(false);
    await post("/work-orders", work({ assignedToId: tech.id })).expect(400);
    await patch(`/staff/${tech.id}`, edit(inactive, { active: true })).expect(
      200,
    );
    await get("/my-work", techCookie).expect(401);
    const newCookie = await sessionFor(tech.id);
    await get("/my-work", newCookie).expect(200);
  });
  it("invalidates existing sessions on promotion and demotion without granting access through old cookies", async () => {
    const before = await account();
    const promoted = (
      await patch(`/staff/${tech.id}`, edit(before, { role: "ADMIN" })).expect(
        200,
      )
    ).body;
    await get("/staff", techCookie).expect(401);
    const promotedCookie = await sessionFor(tech.id);
    await get("/staff", promotedCookie).expect(200);
    await patch(
      `/staff/${tech.id}`,
      edit(promoted, { role: "TECHNICIAN" }),
    ).expect(200);
    await get("/staff", promotedCookie).expect(401);
    const demotedCookie = await sessionFor(tech.id);
    await get("/staff", demotedCookie).expect(403);
  });
  it("ends every current session but allows fresh login", async () => {
    const second = await sessionFor(tech.id);
    const staff = await account();
    expect(staff.activeSessions).toBe(2);
    await post(`/staff/${tech.id}/end-sessions`, {
      expectedUpdatedAt: staff.updatedAt,
    }).expect(200);
    await get("/my-work", techCookie).expect(401);
    await get("/my-work", second).expect(401);
    expect((await account()).activeSessions).toBe(0);
    await sessionFor(tech.id);
    expect((await account()).activeSessions).toBe(1);
    expect(
      await db.auditLog.count({
        where: { event: "staff_sessions_ended", entityId: tech.id },
      }),
    ).toBe(1);
  });
  it("revalidates stale mutation authority after forced sign-out", async () => {
    const actor = await auth.sessions.resolve(techCookie.split("=")[1]);
    const target = await account();
    await post(`/staff/${tech.id}/end-sessions`, {
      expectedUpdatedAt: target.updatedAt,
    }).expect(200);
    await expect(
      db.$transaction((tx) =>
        new EngineeringService(auth).writeSession(tx, actor!),
      ),
    ).rejects.toMatchObject({ status: 401 });
  });
  it("prevents self-removal and serializes competing administrator access changes", async () => {
    const own = await account(admin.id);
    await patch(`/staff/${admin.id}`, edit(own, { role: "TECHNICIAN" })).expect(
      409,
    );
    await patch(`/staff/${admin.id}`, edit(own, { active: false })).expect(409);
    await db.user.update({ where: { id: other.id }, data: { role: "ADMIN" } });
    const second = await account(other.id);
    const results = await Promise.all([
      patch(`/staff/${other.id}`, edit(second, { active: false })),
      patch(`/staff/${admin.id}`, edit(own, { active: false }), otherCookie),
    ]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.every((r) => [200, 401, 403].includes(r.status))).toBe(true);
    expect(
      await db.user.count({ where: { active: true, role: "ADMIN" } }),
    ).toBe(1);
  });
  it("preserves job and tool custody history during deactivation and allows physical return", async () => {
    const job = await createWork({ assignedToId: tech.id });
    const t = (
      await post("/tools", {
        categoryId: (await db.toolCategory.findUniqueOrThrow({where:{code:"PWT"}})).id,
        name: "Multimeter",
      }).expect(201)
    ).body;
    const issue = (
      await post(`/tools/${t.id}/issues`, {
        staffId: tech.id,
        workOrderId: job.id,
      }).expect(201)
    ).body;
    const before = await account();
    await patch(`/staff/${tech.id}`, edit(before, { active: false })).expect(
      200,
    );
    const detail = await account();
    expect(detail._count.assignedWorkOrders).toBe(1);
    expect(detail._count.toolHoldings).toBe(1);
    expect(detail.assignedWorkOrders[0].id).toBe(job.id);
    expect(detail.toolHoldings[0].tool.id).toBe(t.id);
    expect(detail).not.toHaveProperty("credentials");
    await post(`/tools/${t.id}/issues/${issue.id}/return`, {
      condition: "GOOD",
    }).expect(200);
    expect((await account())._count.toolHoldings).toBe(0);
    expect((await get(`/work-orders/${job.id}`)).body.assignedToId).toBe(
      tech.id,
    );
  });
  it("requires a Maldives login phone and rejects duplicate normalized numbers", async () => {
    const created = await createStaff({ phoneNumber: "7000095" });
    expect(created.phoneNumber).toBe("+9607000095");
    await post("/staff", profile({ username: "duplicate-phone", phoneNumber: "+9607000095" })).expect(409);
    await post("/staff", profile({ phoneNumber: "+15555555555" })).expect(400);
    const body = profile();
    const { phoneNumber: _, ...withoutPhone } = body;
    await post("/staff", withoutPhone).expect(400);
  });
  it("ends existing sessions when an administrator changes a login phone", async () => {
    const before = await account();
    await patch(`/staff/${tech.id}`, edit(before, { phoneNumber: "+9607000096" })).expect(200);
    await get("/my-work", techCookie).expect(401);
    expect((await account()).phoneNumber).toBe("+9607000096");
    const team = (await get("/team")).body;
    expect(JSON.stringify(team)).not.toContain("7000096");
  });
  it("rejects user-management writes from the wrong origin", async () => {
    await request(server)
      .post("/api/engineering/staff")
      .set("Cookie", adminCookie)
      .set("Origin", "https://untrusted.example")
      .send(profile())
      .expect(403);
    expect(await db.user.count()).toBe(3);
  });
});

describe("Technician, supervisor and manager permissions", () => {
  let supervisor: typeof admin,
    manager: typeof admin,
    supervisorCookie: string,
    managerCookie: string;
  beforeEach(async () => {
    supervisor = await db.user.create({
      data: {
        username: "operations-supervisor",
        fullName: "Operations Supervisor",
        role: "SUPERVISOR",
      },
    });
    manager = await db.user.create({
      data: {
        username: "engineering-manager",
        fullName: "Engineering Manager",
        role: "MANAGER",
      },
    });
    supervisorCookie = await sessionFor(supervisor.id);
    managerCookie = await sessionFor(manager.id);
  });
  async function submitted() {
    const job = await inspectionJob({ managerId: manager.id });
    await patch(
      `/work-orders/${job.id}/items/${job.items[0].id}`,
      { result: "OK", reading: 28 },
      techCookie,
    ).expect(200);
    return (
      await patch(
        `/work-orders/${job.id}`,
        { status: "COMPLETED" },
        techCookie,
      ).expect(200)
    ).body;
  }
  async function roleUpdate(userId: string, role: string) {
    const user = (await get(`/staff/${userId}`)).body;
    await patch(`/staff/${userId}`, {
      fullName: user.fullName || user.username,
      jobTitle: user.jobTitle,
      department: user.department,
      email: user.email,
      phoneNumber: user.phoneNumber,
      active: true,
      role,
      expectedUpdatedAt: user.updatedAt,
    }).expect(200);
  }
  const review = (
    jobId: string,
    stage: string,
    c: string,
    extra: object = {},
  ) =>
    post(
      `/work-orders/${jobId}/reviews`,
      {
        stage,
        note: "Verified the recorded inspection and corrective actions",
        ...extra,
      },
      c,
    );
  it("preserves username-free card login and reports each operational role", async () => {
    for (const [c, role] of [
      [techCookie, "TECHNICIAN"],
      [supervisorCookie, "SUPERVISOR"],
      [managerCookie, "MANAGER"],
    ] as const) {
      const s = await request(server)
        .get("/api/auth/session")
        .set("Cookie", c)
        .expect(200);
      expect(s.body.user.role).toBe(role);
      await get("/my-work", c).expect(200);
    }
  });
  it("permits supervisors and managers to assign work and plan inspections without granting access administration", async () => {
    for (const c of [supervisorCookie, managerCookie]) {
      const job = await createWork(
        { assignedToId: tech.id, managerId: manager.id },
        c,
      );
      await patch(
        `/work-orders/${job.id}`,
        { assignedToId: other.id, priority: "URGENT" },
        c,
      ).expect(200);
      await post(
        "/maintenance-plans",
        plan({ managerId: manager.id }),
        c,
      ).expect(201);
      await get("/attention", c).expect(200);
      await get("/staff", c).expect(403);
      await get("/notifications/contacts", c).expect(403);
      await authPost(
        "/register/options",
        { userId: other.id, label: "Unauthorized", cardNumber: "40000000" },
        c,
      ).expect(404);
    }
    await post(
      "/work-orders",
      work({ assignedToId: other.id }),
      techCookie,
    ).expect(403);
    await post("/maintenance-plans", plan(), techCookie).expect(403);
  });
  it("permits only active managers or administrators as designated managers", async () => {
    await createWork({ managerId: manager.id }, supervisorCookie);
    await post(
      "/work-orders",
      work({ managerId: supervisor.id }),
      supervisorCookie,
    ).expect(400);
    await post(
      "/work-orders",
      work({ managerId: tech.id }),
      managerCookie,
    ).expect(400);
  });
  it("requires supervisor verification before manager closure and keeps stage queues precise", async () => {
    const job = await submitted();
    await review(job.id, "SUPERVISOR", techCookie).expect(403);
    await review(job.id, "SUPERVISOR", managerCookie).expect(403);
    await review(job.id, "MANAGEMENT", supervisorCookie).expect(403);
    await review(job.id, "MANAGEMENT", managerCookie).expect(409);
    const supQueue = (await get("/my-work?view=reviews", supervisorCookie))
      .body;
    expect(supQueue.orders.map((j: { id: string }) => j.id)).toContain(job.id);
    expect((await get("/my-work?view=reviews", managerCookie)).body.total).toBe(
      0,
    );
    await review(job.id, "SUPERVISOR", supervisorCookie).expect(200);
    expect(
      (await get("/my-work?view=reviews", supervisorCookie)).body.total,
    ).toBe(0);
    expect(
      (await get("/my-work?view=reviews", managerCookie)).body.orders[0].id,
    ).toBe(job.id);
    const closed = (
      await review(job.id, "MANAGEMENT", managerCookie).expect(200)
    ).body;
    expect(closed.closedAt).not.toBeNull();
    expect(
      closed.reviews.map((r: { actor: { id: string } }) => r.actor.id).sort(),
    ).toEqual([tech.id, supervisor.id, manager.id].sort());
    expect((await get("/my-work?view=reviews", managerCookie)).body.total).toBe(
      0,
    );
  });
  it("does not let a coordinator submit or change another technician’s inspection evidence", async () => {
    const job = await inspectionJob();
    for (const c of [supervisorCookie, managerCookie]) {
      await patch(`/work-orders/${job.id}`, { status: "COMPLETED" }, c).expect(
        403,
      );
      await patch(
        `/work-orders/${job.id}/items/${job.items[0].id}`,
        { result: "OK", reading: 20 },
        c,
      ).expect(403);
      await post(
        `/work-orders/${job.id}/comments`,
        { body: "Please verify under normal load" },
        c,
      ).expect(201);
    }
    expect(await db.workReview.count()).toBe(0);
  });
  it("still requires a different person for each review stage after a role change", async () => {
    const job = await submitted();
    await review(job.id, "SUPERVISOR", supervisorCookie).expect(200);
    await roleUpdate(supervisor.id, "MANAGER");
    const promoted = await sessionFor(supervisor.id);
    await review(job.id, "MANAGEMENT", promoted).expect(403);
    expect((await get("/my-work?view=reviews", promoted)).body.total).toBe(0);
    await review(job.id, "MANAGEMENT", managerCookie).expect(200);
  });
  it("blocks a supervisor from reviewing their own submitted task", async () => {
    const job = await createWork(
      { assignedToId: supervisor.id, managerId: manager.id },
      supervisorCookie,
    );
    await patch(
      `/work-orders/${job.id}`,
      { status: "IN_PROGRESS" },
      supervisorCookie,
    ).expect(200);
    await patch(
      `/work-orders/${job.id}`,
      { status: "COMPLETED" },
      supervisorCookie,
    ).expect(200);
    await review(job.id, "SUPERVISOR", supervisorCookie).expect(403);
    expect(
      (await get("/my-work?view=reviews", supervisorCookie)).body.total,
    ).toBe(0);
  });
  it("freshly rejects revoked role authority inside a pending review transaction", async () => {
    const job = await submitted(),
      actor = await auth.sessions.resolve(supervisorCookie.split("=")[1]);
    await roleUpdate(supervisor.id, "TECHNICIAN");
    await review(job.id, "SUPERVISOR", supervisorCookie).expect(401);
    await expect(
      new EngineeringService(auth).review(
        actor!,
        job.id,
        { stage: "SUPERVISOR", note: "Old authority" },
        "test",
      ),
    ).rejects.toMatchObject({ status: 401 });
    const fresh = await sessionFor(supervisor.id);
    await review(job.id, "SUPERVISOR", fresh).expect(403);
    expect(await db.workReview.count({ where: { stage: "SUPERVISOR" } })).toBe(
      0,
    );
  });
  it("routes submission alerts to supervisors, the assignee and designated manager with WhatsApp opt-in respected", async () => {
    await db.whatsAppContact.create({
      data: {
        userId: supervisor.id,
        number: "+9607000201",
        optedIn: true,
        optedInAt: new Date(),
      },
    });
    await db.whatsAppContact.create({
      data: {
        userId: manager.id,
        number: "+9607000202",
        optedIn: true,
        optedInAt: new Date(),
      },
    });
    const job = await submitted();
    const notifications = await db.notification.findMany({
      where: {
        workOrderId: job.id,
        kind: "STATUS_CHANGED",
        message: { contains: "completed" },
      },
      include: { whatsapp: true },
    });
    expect(notifications.map((n) => n.recipientId).sort()).toEqual(
      [tech.id, supervisor.id, manager.id].sort(),
    );
    expect(
      notifications
        .filter((n) => n.whatsapp)
        .every(
          (n) =>
            n.whatsapp?.status === "SKIPPED" &&
            n.whatsapp.lastErrorCode === "NOT_CONFIGURED",
        ),
    ).toBe(true);
    await review(job.id, "SUPERVISOR", supervisorCookie).expect(200);
    expect(
      await db.notification.count({
        where: {
          workOrderId: job.id,
          kind: "REVIEW_UPDATED",
          recipientId: manager.id,
        },
      }),
    ).toBe(1);
  });
  it("permits correction at the authorized stage and restarts independent stage queues", async () => {
    const job = await submitted();
    await review(job.id, "SUPERVISOR", supervisorCookie, {
      decision: "RETURNED",
      note: "Recheck under load",
    }).expect(200);
    const resubmitted = (
      await patch(
        `/work-orders/${job.id}`,
        { status: "COMPLETED" },
        techCookie,
      ).expect(200)
    ).body;
    expect(resubmitted.reviewRound).toBe(2);
    await review(job.id, "SUPERVISOR", supervisorCookie, {
      expectedRound: 2,
    }).expect(200);
    const returned = (
      await review(job.id, "MANAGEMENT", managerCookie, {
        decision: "RETURNED",
        expectedRound: 2,
        note: "Attach final repair verification",
      }).expect(200)
    ).body;
    expect(returned.reviewRound).toBe(3);
    expect(returned.status).toBe("IN_PROGRESS");
    expect(returned.closedAt).toBeNull();
    expect(
      await db.workReview.count({
        where: { workOrderId: job.id, decision: "RETURNED" },
      }),
    ).toBe(2);
  });
});

describe("Private Telegram task notifications", () => {
  const bot = { id: "123456789", username: "engineering_updates_bot" };
  beforeEach(() => {
    config.TELEGRAM_ENABLED = true;
    config.TELEGRAM_BOT_USERNAME = bot.username;
  });
  const settings = (c = techCookie) =>
    get("/notifications/telegram/settings", c);
  async function link(c = techCookie) {
    const result = (
      await post("/notifications/telegram/link", { consent: true }, c).expect(
        200,
      )
    ).body;
    return {
      token: new URL(result.url).searchParams.get("start")!.slice(5),
      url: result.url,
    };
  }
  const receive = (token: string, chat = 70000001, extra: object = {}) =>
    db.$transaction((tx) =>
      receiveTelegramUpdate(tx, bot, {
        update_id: 1,
        message: {
          chat: { id: chat, type: "private" },
          from: { id: chat, is_bot: false, username: "qa_technician" },
          text: "/start link_" + token,
          ...extra,
        },
      }),
    );
  async function connect(c = techCookie, chat = 70000001) {
    const request = await link(c);
    await receive(request.token, chat);
    const pending = (await settings(c)).body.pending;
    await post(
      "/notifications/telegram/confirm",
      { linkId: pending.id, consent: true },
      c,
    ).expect(200);
    return request;
  }
  const worker = (
    send: (m: TelegramMessage) => Promise<string> = async () => "tg-accepted",
  ) => new TelegramWorker(db, config.APP_ORIGIN, send, bot.id);
  it("requires card authentication, explicit consent and an enabled department bot", async () => {
    await settings("").expect(401);
    await post(
      "/notifications/telegram/link",
      { consent: false },
      techCookie,
    ).expect(400);
    await post(
      "/notifications/telegram/link",
      { consent: true, userId: other.id },
      techCookie,
    ).expect(400);
    config.INTEGRATION_ENCRYPTION_KEY = undefined;
    config.TELEGRAM_ENABLED = false;
    await post(
      "/notifications/telegram/link",
      { consent: true },
      techCookie,
    ).expect(409);
    expect((await settings()).body.configured).toBe(false);
  });
  it("binds a hashed one-use link to the current session and requires in-app confirmation", async () => {
    const request = await link();
    expect(request.url).toMatch(
      /^https:\/\/t.me\/engineering_updates_bot\?start=link_/,
    );
    const record = await db.telegramLink.findUniqueOrThrow({
      where: { userId: tech.id },
    });
    expect(record.tokenHash).not.toBe(request.token);
    expect(record.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(300000);
    await post(
      "/notifications/telegram/confirm",
      { linkId: record.id, consent: true },
      techCookie,
    ).expect(409);
    await receive(request.token);
    expect(await db.telegramContact.count()).toBe(0);
    const before = (await settings()).body;
    expect(before.pending.received).toBe(true);
    expect(before.pending.maskedChat).toBe("••••0001");
    expect(JSON.stringify(before)).not.toContain(request.token);
    expect(before).not.toHaveProperty("chatId");
    await post(
      "/notifications/telegram/confirm",
      { linkId: record.id, consent: true },
      techCookie,
    ).expect(200);
    expect((await settings()).body.optedIn).toBe(true);
    expect(await db.telegramLink.count()).toBe(0);
    await receive(request.token, 70000002);
    expect(
      (
        await db.telegramContact.findUniqueOrThrow({
          where: { userId: tech.id },
        })
      ).chatId,
    ).toBe("70000001");
    expect(
      await db.auditLog.count({
        where: { event: "telegram_connected", entityId: tech.id },
      }),
    ).toBe(1);
  });
  it("ignores groups, bots, forwarded commands and mismatched private-chat senders", async () => {
    const request = await link();
    await receive(request.token, 70000001, {
      chat: { id: -10001, type: "group" },
    });
    await receive(request.token, 70000001, {
      from: { id: 70000001, is_bot: true },
    });
    await receive(request.token, 70000001, {
      from: { id: 70000002, is_bot: false },
    });
    await receive(request.token, 70000001, {
      forward_origin: { type: "user" },
    });
    expect((await settings()).body.pending.received).toBe(false);
    expect(await db.telegramContact.count()).toBe(0);
  });
  it("rejects expired requests and replaces earlier connection links", async () => {
    const old = await link(),
      newer = await link();
    await receive(old.token);
    expect((await settings()).body.pending.received).toBe(false);
    const pending = (await settings()).body.pending;
    await db.telegramLink.update({
      where: { userId: tech.id },
      data: { expiresAt: new Date(Date.now() - 1) },
    });
    await receive(newer.token);
    await post(
      "/notifications/telegram/confirm",
      { linkId: pending.id, consent: true },
      techCookie,
    ).expect(409);
    expect((await settings()).body.pending).toBeNull();
  });
  it("does not accept a request from a different session or a different staff account", async () => {
    const request = await link();
    await receive(request.token);
    const pending = (await settings()).body.pending;
    const second = await sessionFor(tech.id);
    expect((await settings(second)).body.pending).toBeNull();
    await post(
      "/notifications/telegram/confirm",
      { linkId: pending.id, consent: true },
      second,
    ).expect(409);
    await post(
      "/notifications/telegram/confirm",
      { linkId: pending.id, consent: true },
      otherCookie,
    ).expect(409);
    expect(await db.telegramContact.count()).toBe(0);
  });
  it("prevents sharing one Telegram chat across staff accounts", async () => {
    await connect();
    const request = await link(otherCookie);
    await receive(request.token);
    const pending = (await settings(otherCookie)).body.pending;
    await post(
      "/notifications/telegram/confirm",
      { linkId: pending.id, consent: true },
      otherCookie,
    ).expect(409);
    expect(await db.telegramContact.count()).toBe(1);
    expect((await settings(otherCookie)).body.maskedChat).toBeNull();
  });
  it("rate-limits connection requests and rejects cross-origin changes", async () => {
    await request(server)
      .post("/api/engineering/notifications/telegram/link")
      .set("Cookie", techCookie)
      .set("Origin", "https://other.example")
      .send({ consent: true })
      .expect(403);
    for (let i = 0; i < 5; i++) await link();
    await post(
      "/notifications/telegram/link",
      { consent: true },
      techCookie,
    ).expect(429);
  });
  it("queues Telegram and WhatsApp independently without duplicating the private in-app event", async () => {
    await connect();
    await db.whatsAppContact.create({
      data: {
        userId: tech.id,
        number: "+9607000901",
        optedIn: true,
        optedInAt: new Date(),
      },
    });
    const job = await createWork({ assignedToId: tech.id });
    const events = await db.notification.findMany({
      where: { workOrderId: job.id, recipientId: tech.id },
      include: { telegram: true, whatsapp: true },
    });
    expect(events).toHaveLength(1);
    expect(events[0]!.telegram?.status).toBe("QUEUED");
    expect(events[0]!.whatsapp?.status).toBe("SKIPPED");
    const inbox = (await get("/notifications", techCookie)).body;
    expect(inbox.notifications[0].telegram.status).toBe("QUEUED");
    expect(JSON.stringify(inbox)).not.toContain("70000001");
    expect(JSON.stringify(inbox)).not.toContain("destination");
  });
  it("claims one delivery across concurrent workers and records Telegram acceptance", async () => {
    await connect();
    await createWork({ assignedToId: tech.id });
    let sent = 0;
    const send = async (m: TelegramMessage) => {
      sent++;
      expect(m.to).toBe("70000001");
      expect(m.link).toContain("/work-orders/");
      return "telegram-message-1";
    };
    await Promise.all([worker(send).runOnce(), worker(send).runOnce()]);
    expect(sent).toBe(1);
    const delivery = await db.telegramDelivery.findFirstOrThrow();
    expect(delivery.status).toBe("ACCEPTED");
    expect(delivery.attempts).toBe(1);
    expect(delivery.leaseToken).toBeNull();
  });
  it("retries rate limits with retry_after and stops after the fifth failure", async () => {
    await connect();
    await createWork({ assignedToId: tech.id });
    const failing = worker(async () => {
      throw new TelegramError("TELEGRAM_HTTP_429", true, 120000);
    });
    await failing.runOnce();
    let row = await db.telegramDelivery.findFirstOrThrow();
    expect(row.status).toBe("QUEUED");
    expect(row.nextAttemptAt.getTime() - Date.now()).toBeGreaterThan(119000);
    for (let i = 0; i < 4; i++) {
      await db.telegramDelivery.update({
        where: { id: row.id },
        data: { nextAttemptAt: new Date(0) },
      });
      await failing.runOnce();
    }
    row = await db.telegramDelivery.findFirstOrThrow();
    expect(row.status).toBe("FAILED");
    expect(row.attempts).toBe(5);
    expect((await get("/attention?view=telegram")).body.total).toBe(1);
  });
  it("treats blocked chats as terminal and recovers exhausted crashed leases", async () => {
    await connect();
    await createWork({ assignedToId: tech.id });
    await worker(async () => {
      throw new TelegramError("TELEGRAM_HTTP_403", false);
    }).runOnce();
    const row = await db.telegramDelivery.findFirstOrThrow();
    expect(row.status).toBe("FAILED");
    await db.telegramDelivery.update({
      where: { id: row.id },
      data: {
        status: "PROCESSING",
        attempts: 5,
        leaseToken: "old-lease",
        leaseUntil: new Date(0),
      },
    });
    await worker().runOnce();
    expect((await db.telegramDelivery.findFirstOrThrow()).lastErrorCode).toBe(
      "LEASE_EXHAUSTED",
    );
  });
  it("cancels queued messages on disconnect while preserving sessions and in-app alerts", async () => {
    await connect();
    const job = await createWork({ assignedToId: tech.id });
    await post("/notifications/telegram/disconnect", {}, techCookie).expect(
      200,
    );
    expect((await settings()).body.optedIn).toBe(false);
    expect((await db.telegramDelivery.findFirstOrThrow()).status).toBe(
      "SKIPPED",
    );
    expect(
      await db.notification.count({
        where: { workOrderId: job.id, recipientId: tech.id },
      }),
    ).toBe(1);
    await get("/my-work", techCookie).expect(200);
    await worker(async () => {
      throw new Error("Must not send");
    }).runOnce();
  });
  it("respects recipient deactivation and bot/contact changes immediately before delivery", async () => {
    await connect();
    await createWork({ assignedToId: tech.id });
    await db.telegramContact.update({
      where: { userId: tech.id },
      data: { botId: "other-bot" },
    });
    let sent = 0;
    await worker(async () => {
      sent++;
      return "unexpected";
    }).runOnce();
    expect(sent).toBe(0);
    expect((await db.telegramDelivery.findFirstOrThrow()).status).toBe(
      "SKIPPED",
    );
    await db.telegramContact.update({
      where: { userId: tech.id },
      data: { botId: bot.id },
    });
    await createWork({ assignedToId: tech.id });
    await db.user.update({ where: { id: tech.id }, data: { active: false } });
    await worker(async () => {
      sent++;
      return "unexpected";
    }).runOnce();
    expect(sent).toBe(0);
  });
  it("handles private /stop without enabling Telegram authentication", async () => {
    await connect();
    await createWork({ assignedToId: tech.id });
    await receive("", 70000001, { text: "/stop" });
    expect((await settings()).body.optedIn).toBe(false);
    expect((await db.telegramDelivery.findFirstOrThrow()).status).toBe(
      "SKIPPED",
    );
    await get("/my-work", techCookie).expect(200);
    expect(
      await db.auditLog.count({ where: { event: "telegram_opted_out_bot" } }),
    ).toBe(1);
  });
  it("persists bot update offsets and serializes competing pollers", async () => {
    const request = await link();
    let release!: (updates: TelegramUpdate[]) => void, started!: () => void;
    const ready = new Promise<void>((r) => {
      started = r;
    });
    const waiting = new Promise<TelegramUpdate[]>((r) => {
      release = r;
    });
    let calls = 0;
    const poller = new TelegramPoller(db, bot, async (offset) => {
      calls++;
      expect(offset).toBe(0);
      started();
      return waiting;
    });
    const run = poller.runOnce();
    await ready;
    expect(
      await new TelegramPoller(db, bot, async () => {
        throw new Error("Must not poll concurrently");
      }).runOnce(),
    ).toBe(false);
    release([
      {
        update_id: 10,
        message: {
          chat: { id: 70000001, type: "private" },
          from: { id: 70000001, is_bot: false },
          text: "/start link_" + request.token,
        },
      },
    ]);
    await run;
    expect(calls).toBe(1);
    expect(
      (await db.telegramCursor.findUniqueOrThrow({ where: { botId: bot.id } }))
        .nextUpdateId,
    ).toBe(11n);
    await new TelegramPoller(db, bot, async (offset) => {
      expect(offset).toBe(11);
      return [];
    }).runOnce();
    expect((await settings()).body.pending.received).toBe(true);
  });
});

describe("Global administrator Telegram configuration", () => {
  const token = "123456789:" + "a".repeat(35);
  const path = "/administration/telegram";
  const put = (body: object, c = adminCookie) =>
    request(server)
      .put("/api/engineering" + path)
      .set("Origin", config.APP_ORIGIN)
      .set("Cookie", c)
      .send(body);
  let fetcher: import("vitest").MockInstance<typeof fetch>;
  beforeEach(() => {
    config.INTEGRATION_ENCRYPTION_KEY = "ab".repeat(32);
    fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(
      async (url) =>
        new Response(
          JSON.stringify({
            ok: true,
            result: String(url).endsWith("getMe")
              ? {
                  id: 123456789,
                  is_bot: true,
                  username: "engineering_updates_bot",
                }
              : { url: "" },
          }),
          { status: 200 },
        ),
    );
  });
  afterEach(() => vi.restoreAllMocks());
  const save = () => put({ token, enabled: true, expectedUpdatedAt: null });
  it("rejects technicians, supervisors and managers before contacting Telegram", async () => {
    for (const role of ["TECHNICIAN", "SUPERVISOR", "MANAGER"] as const) {
      await db.user.update({ where: { id: tech.id }, data: { role } });
      await get(path, techCookie).expect(403);
      await put(
        { token, enabled: true, expectedUpdatedAt: null },
        techCookie,
      ).expect(403);
      await post(
        path + "/test",
        { workOrderId: tech.id, confirmed: true },
        techCookie,
      ).expect(403);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("verifies identity, encrypts the token and never returns or audits secrets", async () => {
    const saved = await save().expect(200);
    expect(saved.body).toMatchObject({
      enabled: true,
      hasToken: true,
      botUsername: "engineering_updates_bot",
      encryptionReady: true,
    });
    const stored = await db.messagingIntegration.findUniqueOrThrow({
      where: { id: "telegram" },
    });
    expect(stored.encryptedToken.startsWith("v1.")).toBe(true);
    expect(stored.encryptedToken).not.toContain(token);
    const status = await get(path).expect(200);
    const audit = await db.auditLog.findMany();
    for (const value of [saved.body, status.body, audit]) {
      expect(JSON.stringify(value)).not.toContain(token);
      expect(JSON.stringify(value)).not.toContain(stored.encryptedToken);
      expect(JSON.stringify(value)).not.toContain(
        config.INTEGRATION_ENCRYPTION_KEY,
      );
    }
    expect(fetcher).toHaveBeenCalledTimes(2);
    await put({ enabled: true, expectedUpdatedAt: null }).expect(409);
  });
  it("rejects invalid tokens and existing webhooks without changing configuration", async () => {
    fetcher.mockResolvedValue(
      new Response(
        JSON.stringify({ ok: false, error_code: 401, description: token }),
        { status: 401 },
      ),
    );
    const result = await save().expect(502);
    expect(JSON.stringify(result.body)).not.toContain(token);
    expect(await db.messagingIntegration.count()).toBe(0);
    fetcher.mockImplementation(
      async (url) =>
        new Response(
          JSON.stringify({
            ok: true,
            result: String(url).endsWith("getMe")
              ? {
                  id: 123456789,
                  is_bot: true,
                  username: "engineering_updates_bot",
                }
              : { url: "https://other.example/private" },
          }),
        ),
    );
    await save().expect(409);
    expect(await db.messagingIntegration.count()).toBe(0);
    expect(
      fetcher.mock.calls.some((call) =>
        String(call[0]).includes("deleteWebhook"),
      ),
    ).toBe(false);
  });
  it("requires a recent session and an encryption key", async () => {
    config.INTEGRATION_ENCRYPTION_KEY = undefined;
    await save().expect(503);
    config.INTEGRATION_ENCRYPTION_KEY = "ab".repeat(32);
    await db.session.updateMany({
      where: { userId: admin.id },
      data: { createdAt: new Date(Date.now() - 16 * 60000) },
    });
    const result = await save().expect(403);
    expect(result.body.error).toBe("recent_admin_signin_required");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("can disable legacy environment settings without a key or provider access", async () => {
    config.TELEGRAM_ENABLED = true;
    config.INTEGRATION_ENCRYPTION_KEY = undefined;
    const result = await post(path + "/disable", {
      expectedUpdatedAt: null,
    }).expect(200);
    expect(result.body).toMatchObject({
      enabled: false,
      hasToken: false,
      botUsername: null,
    });
    expect(fetcher).not.toHaveBeenCalled();
    await post(
      "/notifications/telegram/link",
      { consent: true },
      techCookie,
    ).expect(409);
  });
  it("replaces the bot without preserving old account consent or pending links", async () => {
    const saved = await save().expect(200);
    await db.telegramContact.create({
      data: {
        userId: tech.id,
        chatId: "70000001",
        botId: "123456789",
        optedIn: true,
      },
    });
    await post(
      "/notifications/telegram/link",
      { consent: true },
      techCookie,
    ).expect(200);
    fetcher.mockImplementation(
      async (url) =>
        new Response(
          JSON.stringify({
            ok: true,
            result: String(url).endsWith("getMe")
              ? { id: 987654321, is_bot: true, username: "replacement_bot" }
              : { url: "" },
          }),
        ),
    );
    await put({
      token: "987654321:" + "b".repeat(35),
      enabled: true,
      expectedUpdatedAt: saved.body.updatedAt,
    }).expect(200);
    expect(await db.telegramLink.count()).toBe(0);
    expect(
      (
        await db.telegramContact.findUniqueOrThrow({
          where: { userId: tech.id },
        })
      ).optedIn,
    ).toBe(false);
    const personal = await get(
      "/notifications/telegram/settings",
      techCookie,
    ).expect(200);
    expect(personal.body.botUsername).toBe("replacement_bot");
  });
  it("queues exactly two private tests for the actual assigned staff and manager", async () => {
    await save().expect(200);
    const job = await createWork({
      assignedToId: tech.id,
      managerId: admin.id,
    });
    await post(path + "/test", { workOrderId: job.id, confirmed: true }).expect(
      409,
    );
    for (const [user, index] of [
      [tech, 1],
      [admin, 2],
    ] as const)
      await db.telegramContact.create({
        data: {
          userId: user.id,
          chatId: String(70000000 + index),
          botId: "123456789",
          optedIn: true,
        },
      });
    const targets = await get(path + "/targets/" + job.id).expect(200);
    expect(targets.body.ready).toBe(true);
    expect(JSON.stringify(targets.body)).not.toContain("70000001");
    const result = await post(path + "/test", {
      workOrderId: job.id,
      confirmed: true,
    }).expect(200);
    expect(result.body.notificationIds).toHaveLength(2);
    const rows = await db.notification.findMany({
      where: { kind: "TELEGRAM_TEST" },
      include: { telegram: true, whatsapp: true },
    });
    expect(rows.map((n) => n.recipientId).sort()).toEqual(
      [tech.id, admin.id].sort(),
    );
    expect(
      rows.every((n) => n.telegram?.status === "QUEUED" && !n.whatsapp),
    ).toBe(true);
    const deliveries = await get(
      path + "/deliveries?ids=" + result.body.notificationIds.join(","),
    ).expect(200);
    expect(JSON.stringify(deliveries.body)).not.toContain("70000001");
    const sender = vi.fn(async () => "not-sent");
    const worker = new TelegramWorker(
      db,
      config.APP_ORIGIN,
      sender,
      "123456789",
      async () => false,
    );
    expect(await worker.runOnce()).toBe(false);
    expect(sender).not.toHaveBeenCalled();
    let checks = 0;
    await new TelegramWorker(
      db,
      config.APP_ORIGIN,
      sender,
      "123456789",
      async () => ++checks === 1,
    ).runOnce();
    expect(sender).not.toHaveBeenCalled();
    const status = await get(path);
    config.INTEGRATION_ENCRYPTION_KEY = undefined;
    await post(path + "/disable", {
      expectedUpdatedAt: status.body.updatedAt,
    }).expect(200);
    expect(
      await db.telegramDelivery.count({ where: { status: "QUEUED" } }),
    ).toBe(0);
  });
});

describe("Structured work blockers", () => {
  it("requires a category, explanation, active owner, follow-up date and current version", async () => {
    const job = await inspectionJob();
    const valid = await blocker(job.id, "Replacement filter needs to arrive");
    for (const key of [
      "blockedReason",
      "waitingReason",
      "blockedOwnerId",
      "blockedFollowUpAt",
      "expectedUpdatedAt",
    ]) {
      const body = { ...valid } as Record<string, unknown>;
      delete body[key];
      await patch(`/work-orders/${job.id}`, body, techCookie).expect(400);
    }
    await patch(
      `/work-orders/${job.id}`,
      { ...valid, blockedReason: "UNKNOWN" },
      techCookie,
    ).expect(400);
    await patch(
      `/work-orders/${job.id}`,
      { ...valid, blockedFollowUpAt: "2000-01-01" },
      techCookie,
    ).expect(400);
    expect(
      (await db.workOrder.findUniqueOrThrow({ where: { id: job.id } })).status,
    ).toBe("IN_PROGRESS");
  });
  it("prevents technicians from assigning arbitrary follow-up owners or changing unrelated work", async () => {
    const job = await inspectionJob();
    await patch(
      `/work-orders/${job.id}`,
      await blocker(job.id, "Need access", { blockedOwnerId: other.id }),
      techCookie,
    ).expect(403);
    await patch(
      `/work-orders/${job.id}`,
      await blocker(job.id, "Need access"),
      otherCookie,
    ).expect(403);
    await db.user.update({ where: { id: other.id }, data: { active: false } });
    await patch(
      `/work-orders/${job.id}`,
      await blocker(job.id, "Need access", { blockedOwnerId: other.id }),
    ).expect(400);
  });
  it("records the blocker and notifies the technician, manager and distinct follow-up owner atomically", async () => {
    const job = await inspectionJob({ managerId: admin.id });
    const payload = await blocker(job.id, "Arrange a specialist visit", {
      blockedReason: "SPECIALIST",
      blockedOwnerId: other.id,
    });
    const before = await db.notification.count({
      where: { workOrderId: job.id },
    });
    const result = (await patch(`/work-orders/${job.id}`, payload).expect(200))
      .body;
    expect(result).toMatchObject({
      status: "WAITING",
      blockedReason: "SPECIALIST",
      blockedOwnerId: other.id,
      waitingReason: payload.waitingReason,
    });
    expect(result.blockedOwner.username).toBe(other.username);
    expect(result.today).toBe(payload.blockedFollowUpAt);
    const notifications = await db.notification.findMany({
      where: { workOrderId: job.id, kind: "STATUS_CHANGED" },
      orderBy: { createdAt: "desc" },
      take: 3,
    });
    expect(notifications.map((n) => n.recipientId).sort()).toEqual(
      [admin.id, tech.id, other.id].sort(),
    );
    expect(
      notifications.every((n) => n.message.includes(payload.blockedFollowUpAt)),
    ).toBe(true);
    await patch(`/work-orders/${job.id}`, payload).expect(409);
    expect(
      await db.notification.count({ where: { workOrderId: job.id } }),
    ).toBe(before + 3);
  });
  it("shows follow-up work in its owner's My Work queue without granting execution permissions", async () => {
    const job = await inspectionJob();
    await patch(
      `/work-orders/${job.id}`,
      await blocker(job.id, "Arrange access", {
        blockedReason: "ACCESS",
        blockedOwnerId: other.id,
      }),
    ).expect(200);
    const mine = (await get("/my-work?view=waiting", otherCookie).expect(200))
      .body;
    expect(
      mine.orders.some((order: { id: string }) => order.id === job.id),
    ).toBe(true);
    expect(mine.stats.waiting).toBe(1);
    const body = await blocker(job.id, "Access booked; check with reception", {
      blockedOwnerId: other.id,
    });
    const { status, ...update } = body;
    await patch(`/work-orders/${job.id}`, update, otherCookie).expect(200);
    await patch(
      `/work-orders/${job.id}`,
      { status: "IN_PROGRESS" },
      otherCookie,
    ).expect(403);
    await patch(
      `/work-orders/${job.id}`,
      { title: "Changed assignment" },
      otherCookie,
    ).expect(403);
    expect(
      await db.notification.count({
        where: { workOrderId: job.id, kind: "BLOCKER_UPDATED" },
      }),
    ).toBe(3);
  });
  it("allows the technician to name the task manager as follow-up owner", async () => {
    const job = await inspectionJob({ managerId: admin.id });
    await patch(
      `/work-orders/${job.id}`,
      await blocker(job.id, "Manager to arrange shutdown", {
        blockedReason: "SHUTDOWN",
        blockedOwnerId: admin.id,
      }),
      techCookie,
    ).expect(200);
  });
  it("preserves old hold notes, clears active blocker details on resume and keeps audit evidence", async () => {
    const job = await inspectionJob();
    await db.workOrder.update({
      where: { id: job.id },
      data: { status: "WAITING", waitingReason: "Legacy parts note" },
    });
    const legacy = (await get(`/work-orders/${job.id}`).expect(200)).body;
    expect(legacy.waitingReason).toBe("Legacy parts note");
    expect(legacy.blockedReason).toBeNull();
    await patch(
      `/work-orders/${job.id}`,
      { status: "IN_PROGRESS" },
      techCookie,
    ).expect(200);
    await patch(
      `/work-orders/${job.id}`,
      await blocker(job.id, "Parts requested"),
      techCookie,
    ).expect(200);
    const resumed = (
      await patch(
        `/work-orders/${job.id}`,
        { status: "IN_PROGRESS" },
        techCookie,
      ).expect(200)
    ).body;
    expect(resumed).toMatchObject({
      blockedReason: null,
      blockedOwnerId: null,
      blockedFollowUpAt: null,
      waitingReason: "",
      startedAt: job.startedAt,
    });
    const audits = await db.auditLog.findMany({
      where: { entityId: job.id, event: "work_order_in_progress" },
    });
    expect(audits.some((a) => a.reason?.includes("Parts requested"))).toBe(
      true,
    );
  });
  it("rejects blocker fields on active work and protects simultaneous edits", async () => {
    const job = await inspectionJob();
    const { status, ...fields } = await blocker(job.id, "Wait for parts");
    await patch(`/work-orders/${job.id}`, fields, techCookie).expect(400);
    const payload = await blocker(job.id, "Parts requested");
    const results = await Promise.all([
      patch(`/work-orders/${job.id}`, payload, techCookie),
      patch(`/work-orders/${job.id}`, payload),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });
});

describe("automatic maintenance completion and recurrence",()=>{
  it("advances an automatically created run once on submission and schedules the next due run",async()=>{
    const today=todayValue(config.OPERATIONS_TIME_ZONE);
    const p=await createPlan({nextDueAt:today.toISOString().slice(0,10),intervalDays:7,items:[{label:"Visual inspection",required:true}]});
    const scheduler=new OperationsScheduler(auth);
    expect((await scheduler.runOnce()).created).toBe(1);
    const order=await db.workOrder.findFirstOrThrow({where:{planId:p.id},include:{items:true}});
    await patch(`/work-orders/${order.id}`,{assignedToId:tech.id}).expect(200);
    await patch(`/work-orders/${order.id}`,{status:"IN_PROGRESS"},techCookie).expect(200);
    await patch(`/work-orders/${order.id}/items/${order.items[0]!.id}`,{checked:true},techCookie).expect(200);
    await patch(`/work-orders/${order.id}`,{status:"COMPLETED"},techCookie).expect(200);
    const plan=await db.maintenancePlan.findUniqueOrThrow({where:{id:p.id}});
    const expected=new Date(today);expected.setUTCDate(expected.getUTCDate()+7);
    expect(plan.nextDueAt).toEqual(expected);
    expect((await scheduler.runOnce()).created).toBe(0);
    const nextMorning=new Date(expected.toISOString().slice(0,10)+"T04:00:00Z");
    expect((await scheduler.runOnce(nextMorning)).created).toBe(1);
    expect(await db.workOrder.count({where:{planId:p.id}})).toBe(2);
  });
});

describe("coordinator scheduler settings and default plan technicians",()=>{
  const saveSettings=(body:object,c=adminCookie,origin=config.APP_ORIGIN)=>request(server).put("/api/engineering/scheduler-settings").set("Origin",origin).set("Cookie",c).send(body);
  it("lets all coordinator roles edit time/frequency and rejects technicians, anonymous and stale writes",async()=>{
    const defaults=(await get("/scheduler-settings",techCookie).expect(200)).body;
    expect(defaults).toMatchObject({blockedReminderTime:"09:00",blockedReminderEveryDays:1,updatedAt:null});
    const body={blockedReminderTime:"14:45",blockedReminderEveryDays:7,expectedUpdatedAt:null};
    await saveSettings(body,"").expect(401);await saveSettings(body,techCookie).expect(403);
    await saveSettings(body,adminCookie,"https://evil.example").expect(403);
    for(const role of ["SUPERVISOR","MANAGER","ADMIN"] as const){
      await db.user.update({where:{id:other.id},data:{role}});
      const current=(await get("/scheduler-settings")).body;
      await saveSettings({...body,expectedUpdatedAt:current.updatedAt},otherCookie).expect(200);
    }
    await saveSettings(body).expect(409);
    expect(await db.auditLog.count({where:{event:"scheduler_settings_updated"}})).toBe(3);
  });
  it("rejects invalid reminder times, intervals and forged settings fields",async()=>{
    const valid={blockedReminderTime:"09:30",blockedReminderEveryDays:1,expectedUpdatedAt:null};
    for(const time of ["9:30","24:00","12:60",""]) await saveSettings({...valid,blockedReminderTime:time}).expect(400);
    for(const days of [0,366,1.5]) await saveSettings({...valid,blockedReminderEveryDays:days}).expect(400);
    await saveSettings({...valid,actorId:tech.id}).expect(400);
    expect(await db.operationsSettings.count()).toBe(0);
  });
  it("lets coordinators assign default technicians, retains existing assignments and enforces eligibility",async()=>{
    for(const role of ["SUPERVISOR","MANAGER","ADMIN"] as const){
      await db.user.update({where:{id:other.id},data:{role}});
      const p=(await post("/maintenance-plans",plan({defaultTechnicianId:tech.id}),otherCookie).expect(201)).body;
      expect(p.defaultTechnicianId).toBe(tech.id);
    }
    await post("/maintenance-plans",plan({defaultTechnicianId:tech.id}),techCookie).expect(403);
    await post("/maintenance-plans",plan({defaultTechnicianId:other.id})).expect(400);
    await post("/maintenance-plans",plan({defaultTechnicianId:crypto.randomUUID()})).expect(400);
    const p=await createPlan({defaultTechnicianId:tech.id});
    const job=(await post(`/maintenance-plans/${p.id}/work-orders`,{}).expect(201)).body;
    expect(job.assignedToId).toBe(tech.id);
    await patch(`/maintenance-plans/${p.id}`,{defaultTechnicianId:null,expectedUpdatedAt:p.updatedAt}).expect(200);
    expect((await get(`/work-orders/${job.id}`)).body.assignedToId).toBe(tech.id);
    await db.user.update({where:{id:tech.id},data:{active:false}});
    await post("/maintenance-plans",plan({defaultTechnicianId:tech.id})).expect(400);
  });
});
