import { beforeAll, beforeEach, afterAll, afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { createServer } from "node:http";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/auth/auth.service.js";
import { createDatabase } from "../src/database/client.js";
import { createRedis } from "../src/database/redis.js";
import { hashToken, cookieNames, cookieOptions } from "../src/sessions/session.service.js";
import { developmentLoginEnabled, type Config } from "../src/config.js";
import { MsgOwlSender } from "../src/auth/sms.provider.js";
import { phoneNumber } from "../src/auth/phone.js";
const dbURL = process.env.TEST_DATABASE_URL, redisURL = process.env.TEST_REDIS_URL;
if (!dbURL || !new URL(dbURL).pathname.endsWith("_test") || !redisURL || new URL(redisURL).pathname !== "/15")
  throw new Error("Tests erase data: use TEST_DATABASE_URL ending _test and TEST_REDIS_URL ending /15.");
const config: Config = { NODE_ENV: "test", WHATSAPP_ENABLED: false, TELEGRAM_ENABLED: false,
  PORT: 3000, DATABASE_URL: dbURL, REDIS_URL: redisURL, APP_ORIGIN: "http://localhost:5173",
  OPERATIONS_TIME_ZONE: "Indian/Maldives", TRUST_PROXY_HOPS: 0 };
const db = createDatabase(dbURL), redis = createRedis(redisURL);
let sentCode = "";
const send = vi.fn(async (_phone: string, code: string) => { sentCode = code; });
const auth = new AuthService(db, redis.store, config, { send });
const server = createServer(createApp(auth));
const post = (path: string, body: object = {}, c = "") => request(server).post("/api/auth" + path)
  .set("Origin", config.APP_ORIGIN).set("Cookie", c).send(body);
const getSession = (c = "") => request(server).get("/api/auth/session").set("Cookie", c);
const cookie = (response: request.Response, name = "nfc_login") => {
  const result = (response.headers["set-cookie"] as unknown as string[]).find(v => v.startsWith(name + "=") && !v.startsWith(name + "=;"));
  if (!result) throw new Error("Cookie missing");
  return result.split(";")[0]!;
};
let user: Awaited<ReturnType<typeof db.user.create>>;
const ask = (phone = "+9607000001") => post("/sms/request", { phoneNumber: phone });
async function login() {
  const pending = await ask().expect(200);
  return post("/sms/verify", { code: sentCode }, cookie(pending)).expect(200);
}
beforeAll(async () => {
  await db.$connect(); await redis.client.connect();
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
});
afterAll(async () => {
  await new Promise<void>(resolve => server.close(() => resolve()));
  await redis.client.quit(); await db.$disconnect();
});
beforeEach(async () => {
  await db.$executeRawUnsafe('TRUNCATE TABLE "User" CASCADE');
  await db.smsLoginChallenge.deleteMany(); await db.auditLog.deleteMany();
  await redis.client.flushDb(); send.mockClear();
  send.mockImplementation(async (_phone, code) => { sentCode = code; });
  user = await db.user.create({ data: { username: "sms-user", phoneNumber: "+9607000001" } });
});
afterEach(() => { vi.unstubAllGlobals(); config.NODE_ENV = "test"; config.DEV_LOGIN_ENABLED = false; });
describe("SMS-only authentication", () => {
  it("sends a four-digit code, stores no plaintext secret and creates a six-hour session", async () => {
    const pending = await ask().expect(200);
    expect(sentCode).toMatch(/^\d{4}$/);
    expect(send).toHaveBeenCalledWith(user.phoneNumber, sentCode);
    const row = await db.smsLoginChallenge.findUniqueOrThrow({ where: { phoneNumber: user.phoneNumber! } });
    expect(row.codeHash).not.toBe(sentCode); expect(row.tokenHash).not.toBe(cookie(pending).split("=")[1]);
    const verified = await post("/sms/verify", { code: sentCode }, cookie(pending)).expect(200);
    const sessionCookie = cookie(verified, "nfc_session");
    expect(String(verified.headers["set-cookie"])).toContain("Max-Age=21600");
    const session = await getSession(sessionCookie).expect(200);
    expect(session.body.user.id).toBe(user.id);
    expect(new Date(session.body.expiresAt).getTime() - Date.now()).toBeGreaterThan(21590000);
    expect(new Date(session.body.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(21600000);
    expect(await db.smsLoginChallenge.count()).toBe(0);
    expect(await db.auditLog.count({ where: { event: "login_succeeded" } })).toBe(1);
  });
  it("rejects replay and concurrent verification", async () => {
    const pending = await ask().expect(200), c = cookie(pending);
    const results = await Promise.all([post("/sms/verify", { code: sentCode }, c), post("/sms/verify", { code: sentCode }, c)]);
    expect(results.map(r => r.status).sort()).toEqual([200, 401]);
    await post("/sms/verify", { code: sentCode }, c).expect(401);
  });
  it("locks the code after five incorrect attempts", async () => {
    const pending = await ask().expect(200), c = cookie(pending);
    const wrong = sentCode === "0000" ? "0001" : "0000";
    for (let i = 0; i < 5; i++) await post("/sms/verify", { code: wrong }, c).expect(401);
    await post("/sms/verify", { code: sentCode }, c).expect(401);
    expect(await db.session.count()).toBe(0);
  });
  it("allows correction before the attempt limit", async () => {
    const pending = await ask().expect(200), c = cookie(pending);
    await post("/sms/verify", { code: sentCode === "0000" ? "0001" : "0000" }, c).expect(401);
    await post("/sms/verify", { code: sentCode }, c).expect(200);
  });
  it("rejects expired codes and verification without the browser cookie", async () => {
    const pending = await ask().expect(200);
    await post("/sms/verify", { code: sentCode }).expect(401);
    await db.smsLoginChallenge.updateMany({ data: { expiresAt: new Date(0) } });
    await post("/sms/verify", { code: sentCode }, cookie(pending)).expect(401);
  });
  it("invalidates earlier codes on resend and enforces a cooldown", async () => {
    const first = await ask().expect(200), firstCode = sentCode;
    await ask().expect(429);
    await redis.client.del("nfc:rate:sms:cooldown:" + hashToken(user.phoneNumber!));
    const second = await ask().expect(200);
    await post("/sms/verify", { code: firstCode }, cookie(first)).expect(401);
    await post("/sms/verify", { code: sentCode }, cookie(second)).expect(200);
  });
  it("does not reveal unknown or inactive accounts", async () => {
    const unknown = await ask("+9607000002").expect(200);
    await db.user.update({ where: { id: user.id }, data: { active: false } });
    const inactive = await ask().expect(200);
    expect(unknown.body).toEqual(inactive.body); expect(send).not.toHaveBeenCalled();
    await post("/sms/verify", { code: "1234" }, cookie(unknown)).expect(401);
    await post("/sms/verify", { code: "1234" }, cookie(inactive)).expect(401);
  });
  it("enforces per-phone hourly and per-IP sending limits", async () => {
    await redis.store.hit("sms:phone:" + hashToken(user.phoneNumber!), 3600);
    for (let i = 0; i < 4; i++) await redis.store.hit("sms:phone:" + hashToken(user.phoneNumber!), 3600);
    await ask().expect(429); expect(send).not.toHaveBeenCalled();
    await redis.client.flushDb();
    for (let i = 0; i < 20; i++) await redis.store.hit("sms:ip:127.0.0.1", 3600);
    await ask().expect(429); expect(send).not.toHaveBeenCalled();
  });
  it.each(["active", "phone", "revoked"])("rejects a pending code after an account %s change", async change => {
    const pending = await ask().expect(200);
    await db.user.update({ where: { id: user.id }, data: change === "active" ? { active: false } : change === "phone" ? { phoneNumber: "+9607000002" } : { sessionsRevokedAt: new Date() } });
    await post("/sms/verify", { code: sentCode }, cookie(pending)).expect(401);
  });
  it("deletes pending codes after provider failure", async () => {
    send.mockRejectedValueOnce(new Error("provider failure"));
    await ask().expect(500); expect(await db.smsLoginChallenge.count()).toBe(0);
  });
  it("rotates previous sessions and makes logout effective", async () => {
    const previous = auth.sessions.fresh(user.id); await db.session.create({ data: previous.data });
    const pending = await ask().expect(200);
    const verified = await post("/sms/verify", { code: sentCode }, cookie(pending) + "; nfc_session=" + previous.token).expect(200);
    expect((await getSession("nfc_session=" + previous.token)).body.user).toBeNull();
    const c = cookie(verified, "nfc_session");
    await post("/logout", {}, c).expect(204);
    expect((await getSession(c)).body.user).toBeNull();
  });
  it("expires sessions without extending them on use and honors account revocation", async () => {
    const verified = await login(), c = cookie(verified, "nfc_session");
    const first = (await getSession(c)).body.expiresAt;
    expect((await getSession(c)).body.expiresAt).toBe(first);
    await db.user.update({ where: { id: user.id }, data: { sessionsRevokedAt: new Date() } });
    expect((await getSession(c)).body.user).toBeNull();
    await db.user.update({ where: { id: user.id }, data: { sessionsRevokedAt: null } });
    await db.session.updateMany({ data: { expiresAt: new Date(0) } });
    expect((await getSession(c)).body.user).toBeNull();
  });
  it("rejects cross-origin requests and malformed numbers or codes", async () => {
    await request(server).post("/api/auth/sms/request").set("Origin", "https://evil.example").send({ phoneNumber: user.phoneNumber }).expect(403);
    for (const number of ["+15555555555", "+9601234567", "", "not-a-number"])
      await ask(number).expect(400);
    await post("/sms/verify", { code: "12345" }).expect(400);
  });
  it.each(["/card-number/login", "/card-number/register", "/login/options", "/login/verify", "/register/options", "/register/verify", "/bootstrap", "/credentials/x/revoke"])("removes legacy endpoint %s", async path => {
    await post(path, {}).expect(404);
  });
  it("removes credential listing", async () => { await request(server).get("/api/auth/credentials").expect(404); });
  it("normalizes Maldives numbers and uses secure production cookies", () => {
    for (const value of ["7000001", "9607000001", "+960 700-0001"]) expect(phoneNumber.parse(value)).toBe("+9607000001");
    expect(cookieNames({ ...config, NODE_ENV: "production" }).session).toBe("__Host-nfc_session");
    expect(cookieOptions({ ...config, NODE_ENV: "production" })).toMatchObject({ secure: true, httpOnly: true, sameSite: "strict", path: "/" });
  });
});
describe("MSGOwl REST sender", () => {
  it("sends the documented payload using server-held authorization", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 8848 }), { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    await new MsgOwlSender({ ...config, MSGOWL_ACCESS_KEY: "test-key", MSGOWL_SENDER_ID: "Engineering" }).send("+9607000001", "0123");
    expect(fetcher.mock.calls[0]![0]).toBe("https://rest.msgowl.com/messages");
    const options = fetcher.mock.calls[0]![1];
    expect(options.headers.Authorization).toBe("AccessKey test-key");
    expect(JSON.parse(options.body)).toMatchObject({ recipients: "9607000001", sender_id: "Engineering" });
    expect(JSON.parse(options.body).body).toContain("0123");
  });
  it.each([
    [401,"Unauthorized","AUTHORIZATION_REJECTED"],
    [422,"Invalid sender_id","SENDER_REJECTED"],
    [422,"Insufficient balance","INSUFFICIENT_BALANCE"],
    [429,"Too many requests","PROVIDER_RATE_LIMITED"],
    [500,"Internal error","REQUEST_REJECTED"],
  ] as const)("logs only a safe category for provider HTTP %i",async(status,message,category)=>{
    const warning=vi.spyOn(console,"warn").mockImplementation(()=>{});
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({message,details:"test-key +9607000001 0123"}),{status})));
    await expect(new MsgOwlSender({...config,MSGOWL_ACCESS_KEY:"test-key",MSGOWL_SENDER_ID:"Engineering"}).send("+9607000001","0123")).rejects.toMatchObject({code:"sms_unavailable"});
    expect(warning).toHaveBeenCalledExactlyOnceWith("MSGOwl delivery failed",{category,status});
    expect(JSON.stringify(warning.mock.calls)).not.toMatch(/test-key|9607000001|0123/);
    warning.mockRestore();
  });
  it("fails closed on missing credentials, rejection, network failure or malformed response", async () => {
    await expect(new MsgOwlSender(config).send("+9607000001", "1234")).rejects.toMatchObject({ code: "sms_unavailable" });
    for (const response of [new Response("denied", { status: 401 }), new Response("{}", { status: 200 })]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
      await expect(new MsgOwlSender({ ...config, MSGOWL_ACCESS_KEY: "key", MSGOWL_SENDER_ID: "Sender" }).send("+9607000001", "1234")).rejects.toMatchObject({ code: "sms_unavailable" });
    }
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network")));
    await expect(new MsgOwlSender({ ...config, MSGOWL_ACCESS_KEY: "key", MSGOWL_SENDER_ID: "Sender" }).send("+9607000001", "1234")).rejects.toMatchObject({ code: "sms_unavailable" });
  });
});

describe("local development login", () => {
  it("is unavailable by default", async () => {
    await post("/development-login").expect(404);
    expect((await getSession()).body.developmentLoginEnabled).toBe(false);
  });
  it("opens a dedicated administrator session without SMS and rejects it when disabled", async () => {
    config.NODE_ENV = "development"; config.DEV_LOGIN_ENABLED = true;
    expect((await getSession()).body.developmentLoginEnabled).toBe(true);
    const response = await post("/development-login").expect(200);
    const c = cookie(response, "nfc_session");
    const current = (await getSession(c)).body;
    expect(current.user).toMatchObject({username: "development-admin", role: "ADMIN"});
    expect(send).not.toHaveBeenCalled();
    expect(await db.session.count({where:{development:true}})).toBe(1);
    expect(await db.auditLog.count({where:{event:"development_login"}})).toBe(1);
    await request(server).get("/api/engineering/dashboard").set("Cookie", c).expect(200);
    config.NODE_ENV = "production";
    expect(await auth.sessions.resolve(c.split("=")[1])).toBeNull();
    config.NODE_ENV = "development"; config.DEV_LOGIN_ENABLED = false;
    expect((await getSession(c)).body.user).toBeNull();
    await post("/development-login").expect(404);
  });
  it("blocks production dispatch even if the development flag was supplied", async () => {
    const production = {...config, NODE_ENV: "production" as const, DEV_LOGIN_ENABLED:true,
      APP_ORIGIN:"https://example.com", TRUST_PROXY_HOPS:1};
    const app = createApp(new AuthService(db, redis.store, production, {send}));
    await request(app).post("/api/auth/development-login").set("Origin",production.APP_ORIGIN)
      .set("X-Forwarded-Proto","https").send({}).expect(404);
    expect(await db.session.count()).toBe(0);
  });
  it("requires explicit development, loopback origin and no trusted proxy", () => {
    const enabled = {...config, NODE_ENV:"development" as const, DEV_LOGIN_ENABLED:true};
    expect(developmentLoginEnabled(enabled)).toBe(true);
    for (const override of [{NODE_ENV:"test" as const},{NODE_ENV:"production" as const},
      {DEV_LOGIN_ENABLED:false},{APP_ORIGIN:"https://example.com"},{TRUST_PROXY_HOPS:1}])
      expect(developmentLoginEnabled({...enabled,...override})).toBe(false);
  });
});
