import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import request from "supertest";
import { createServer } from "node:http";
import { setTimeout } from "node:timers/promises";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/auth/auth.service.js";
import { createDatabase } from "../src/database/client.js";
import { createRedis } from "../src/database/redis.js";
import { opaqueToken } from "../src/auth/challenges.js";
import {
  hashToken,
  cookieOptions,
  cookieNames,
} from "../src/sessions/session.service.js";
import { readConfig, type Config } from "../src/config.js";
import { TestCard } from "./authenticator.js";
const dbURL = process.env.TEST_DATABASE_URL;
const redisURL = process.env.TEST_REDIS_URL;
if (
  !dbURL ||
  !new URL(dbURL).pathname.endsWith("_test") ||
  !redisURL ||
  new URL(redisURL).pathname !== "/15"
)
  throw new Error(
    "Tests erase their data. Set TEST_DATABASE_URL to a dedicated database ending _test and TEST_REDIS_URL to a dedicated Redis /15.",
  );
const db = createDatabase(dbURL);
const redis = createRedis(redisURL);
const config: Config = {
  NODE_ENV: "test",
  WHATSAPP_ENABLED: false,
  TELEGRAM_ENABLED: false,
  ENABLE_CARD_NUMBER_LOGIN: false,
  ENABLE_CARD_NUMBER_TEST_MODE: false,
  PORT: 3000,
  DATABASE_URL: dbURL,
  REDIS_URL: redisURL,
  APP_ORIGIN: "http://localhost:5173",
  RP_ID: "localhost",
  RP_NAME: "NFC Access",
  OPERATIONS_TIME_ZONE: "Indian/Maldives",
  SESSION_TTL_SECONDS: 3600,
  CHALLENGE_TTL_SECONDS: 120,
  TRUST_PROXY_HOPS: 0,
};
const auth = new AuthService(db, redis.store, config);
const app = createApp(auth);
const server = createServer(app);
const post = (path: string, body: object = {}, cookie = "") =>
  request(server)
    .post("/api/auth" + path)
    .set("Origin", config.APP_ORIGIN)
    .set("Cookie", cookie)
    .send(body);
const get = (path: string, cookie = "") =>
  request(server)
    .get("/api/auth" + path)
    .set("Cookie", cookie);
function cookie(response: request.Response, name: string) {
  const values = response.headers["set-cookie"] as unknown as string[];
  const result = values?.find(
    (value) => value.startsWith(name + "=") && !value.startsWith(name + "=;"),
  );
  if (!result)
    throw new Error(
      "Cookie missing: " + name + ": " + JSON.stringify(response.body),
    );
  return result.split(";")[0]!;
}
let admin: Awaited<ReturnType<typeof db.user.create>>;
let user: typeof admin;
let adminCookie: string;
let adminCard: TestCard;
async function registerCard(
  card: TestCard,
  userId: string,
  session = adminCookie,
) {
  const options = await post(
    "/register/options",
    { userId, label: "Test NFC card" },
    session,
  ).expect(200);
  return post(
    "/register/verify",
    card.registration(options.body.challenge),
    session + "; " + cookie(options, "nfc_register"),
  );
}
async function enrolledUser() {
  const card = new TestCard();
  expect((await registerCard(card, user.id)).status).toBe(201);
  return card;
}
async function loginCard(
  card: TestCard,
  handle = user.webauthnHandle,
  overrides: Parameters<TestCard["assertion"]>[2] = {},
) {
  const options = await post("/login/options").expect(200);
  const response = card.assertion(options.body.challenge, handle, overrides);
  const challengeCookie = cookie(options, "nfc_login");
  return {
    result: await post("/login/verify", response, challengeCookie),
    response,
    challengeCookie,
  };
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
  config.ENABLE_CARD_NUMBER_LOGIN = false;
  config.CARD_NUMBER_KEY = undefined;
  config.ENABLE_CARD_NUMBER_TEST_MODE = false;
  config.CARD_NUMBER_TEST_KEY = undefined;
  await db.messagingWorker.deleteMany();
  await db.messagingIntegration.deleteMany();
  await db.telegramCursor.deleteMany();
  await db.workPhoto.deleteMany();
  await db.notification.deleteMany();
  await db.workOrder.updateMany({ data: { sourceItemId: null } });
  await db.toolIssue.deleteMany();
  await db.tool.deleteMany();
  await db.workReview.deleteMany();
  await db.workOrderComment.deleteMany();
  await db.workOrderItem.deleteMany();
  await db.workOrder.deleteMany();
  await db.maintenanceItem.deleteMany();
  await db.maintenancePlan.deleteMany();
  await db.assetConditionChange.deleteMany();
  await db.asset.deleteMany();
  await db.session.deleteMany();
  await db.credential.deleteMany();
  await db.user.deleteMany();
  await db.auditLog.deleteMany();
  await redis.client.flushDb();
  admin = await db.user.create({
    data: { username: "admin", role: "ADMIN", webauthnHandle: opaqueToken() },
  });
  user = await db.user.create({
    data: { username: "user", webauthnHandle: opaqueToken() },
  });
  const setup = auth.sessions.fresh(admin.id, null, true);
  await db.session.create({ data: setup.data });
  adminCard = new TestCard();
  const result = await registerCard(
    adminCard,
    admin.id,
    "nfc_session=" + setup.token,
  );
  expect(result.status).toBe(201);
  adminCookie = cookie(result, "nfc_session");
});
describe("NFC WebAuthn API with real verification, PostgreSQL and Redis", () => {
  it("registers multiple discoverable external cards through an administrator", async () => {
    const options = await post(
      "/register/options",
      { userId: user.id, label: "Primary" },
      adminCookie,
    ).expect(200);
    expect(options.body.authenticatorSelection).toMatchObject({
      residentKey: "required",
      userVerification: "discouraged",
      authenticatorAttachment: "cross-platform",
    });
    expect(options.body.extensions).toMatchObject({
      credentialProtectionPolicy: "userVerificationOptional",
      enforceCredentialProtectionPolicy: true,
    });
    const card = new TestCard();
    await post(
      "/register/verify",
      card.registration(options.body.challenge),
      adminCookie + "; " + cookie(options, "nfc_register"),
    ).expect(201);
    expect((await registerCard(new TestCard(), user.id)).status).toBe(201);
    expect(await db.credential.count({ where: { userId: user.id } })).toBe(2);
    const list = await get("/credentials", adminCookie).expect(200);
    expect(list.body.credentials[0]).not.toHaveProperty("publicKey");
    expect(
      await db.auditLog.count({
        where: { event: "card_registered", targetUserId: user.id },
      }),
    ).toBe(2);
  });
  it("logs in without a username or user verification and creates an opaque session", async () => {
    const card = await enrolledUser();
    const options = await post("/login/options").expect(200);
    expect(options.body.userVerification).toBe("discouraged");
    expect(options.body.allowCredentials ?? []).toHaveLength(0);
    const result = await post(
      "/login/verify",
      card.assertion(options.body.challenge, user.webauthnHandle),
      cookie(options, "nfc_login"),
    ).expect(200);
    const sessionCookie = cookie(result, "nfc_session");
    expect(
      (result.headers["set-cookie"] as unknown as string[]).join(";"),
    ).toMatch(/HttpOnly/);
    expect(
      (result.headers["set-cookie"] as unknown as string[]).join(";"),
    ).toMatch(/SameSite=Strict/);
    const token = sessionCookie.split("=")[1]!;
    expect(
      await db.session.findUnique({ where: { tokenHash: hashToken(token) } }),
    ).toMatchObject({ userId: user.id, credentialId: card.id });
    expect(
      await db.session.findUnique({ where: { tokenHash: token } }),
    ).toBeNull();
    expect((await get("/session", sessionCookie)).body.user.id).toBe(user.id);
    expect(
      await db.auditLog.count({
        where: { event: "login_succeeded", actorId: user.id },
      }),
    ).toBe(1);
  });
  it("rejects an unknown card", async () => {
    expect((await loginCard(new TestCard())).result.status).toBe(401);
  });
  it("rejects an invalid signature and consumes even a failed challenge", async () => {
    const card = await enrolledUser();
    const { result, response, challengeCookie } = await loginCard(
      card,
      user.webauthnHandle,
      { invalidSignature: true },
    );
    expect(result.status).toBe(401);
    await post("/login/verify", response, challengeCookie).expect(400);
    expect(await db.session.count({ where: { userId: user.id } })).toBe(0);
  });
  it("rejects revoked cards and invalidates all their existing sessions", async () => {
    const card = await enrolledUser();
    const { result } = await loginCard(card);
    expect(result.status).toBe(200);
    const sessionCookie = cookie(result, "nfc_session");
    await post("/credentials/" + card.id + "/revoke", {}, adminCookie).expect(
      204,
    );
    expect((await get("/session", sessionCookie)).body.user).toBeNull();
    expect((await loginCard(card)).result.status).toBe(401);
    expect(
      await db.auditLog.count({
        where: { event: "card_revoked", credentialId: card.id },
      }),
    ).toBe(1);
  });
  it("rejects replayed challenges including concurrent submissions", async () => {
    const card = await enrolledUser();
    const options = await post("/login/options").expect(200);
    const response = card.assertion(
      options.body.challenge,
      user.webauthnHandle,
    );
    const c = cookie(options, "nfc_login");
    const results = await Promise.all([
      post("/login/verify", response, c),
      post("/login/verify", response, c),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(await db.session.count({ where: { userId: user.id } })).toBe(1);
  });
  it("rejects an expired Redis challenge", async () => {
    const card = await enrolledUser();
    const options = await post("/login/options").expect(200);
    const c = cookie(options, "nfc_login");
    await redis.client.pExpire("nfc:challenge:" + c.split("=")[1], 1);
    await setTimeout(20);
    await post(
      "/login/verify",
      card.assertion(options.body.challenge, user.webauthnHandle),
      c,
    ).expect(400);
  });
  it("rejects the wrong signed origin", async () => {
    const card = await enrolledUser();
    expect(
      (
        await loginCard(card, user.webauthnHandle, {
          origin: "https://evil.example",
        })
      ).result.status,
    ).toBe(401);
  });
  it("rejects the wrong RP ID hash", async () => {
    const card = await enrolledUser();
    expect(
      (await loginCard(card, user.webauthnHandle, { rpID: "evil.example" }))
        .result.status,
    ).toBe(401);
  });
  it("requires user presence even though UV and PIN are not required", async () => {
    const card = await enrolledUser();
    expect(
      (await loginCard(card, user.webauthnHandle, { flags: 0 })).result.status,
    ).toBe(401);
  });
  it("rejects a mismatched discoverable user handle", async () => {
    const card = await enrolledUser();
    expect((await loginCard(card, admin.webauthnHandle)).result.status).toBe(
      401,
    );
  });
  it("rejects non-increasing nonzero authenticator counters", async () => {
    const card = await enrolledUser();
    expect((await loginCard(card)).result.status).toBe(200);
    expect((await loginCard(card)).result.status).toBe(401);
  });
  it("rejects signed-in ordinary users and anonymous enrollment or credential management", async () => {
    await post("/register/options", {
      userId: user.id,
      label: "Unauthorized",
    }).expect(401);
    await post("/register/verify", {}).expect(401);
    await get("/credentials").expect(401);
    const card = await enrolledUser();
    const { result } = await loginCard(card);
    const c = cookie(result, "nfc_session");
    await post(
      "/register/options",
      { userId: user.id, label: "Unauthorized" },
      c,
    ).expect(403);
    await post("/register/verify", {}, c).expect(403);
    await get("/credentials", c).expect(403);
    await post("/credentials/" + card.id + "/revoke", {}, c).expect(403);
  });
  it("binds registration to the authorizing administrator session and consumes registration challenges", async () => {
    const options = await post(
      "/register/options",
      { userId: user.id, label: "Card" },
      adminCookie,
    ).expect(200);
    const card = new TestCard();
    const c = adminCookie + "; " + cookie(options, "nfc_register");
    const response = card.registration(options.body.challenge);
    await post("/register/verify", response, c).expect(201);
    await post("/register/verify", response, c).expect(400);
    const options2 = await post(
      "/register/options",
      { userId: user.id, label: "Card" },
      adminCookie,
    ).expect(200);
    const { result } = await loginCard(adminCard, admin.webauthnHandle);
    await post(
      "/register/verify",
      new TestCard().registration(options2.body.challenge),
      cookie(result, "nfc_session") + "; " + cookie(options2, "nfc_register"),
    ).expect(400);
  });
  it("rejects a resident credential policy that would require UV for discovery", async () => {
    const options = await post(
      "/register/options",
      { userId: user.id, label: "Card" },
      adminCookie,
    ).expect(200);
    await post(
      "/register/verify",
      new TestCard().registration(options.body.challenge, config.APP_ORIGIN, 2),
      adminCookie + "; " + cookie(options, "nfc_register"),
    ).expect(400);
  });
  it("rejects a registration with the wrong origin", async () => {
    const options = await post(
      "/register/options",
      { userId: user.id, label: "Card" },
      adminCookie,
    ).expect(200);
    await post(
      "/register/verify",
      new TestCard().registration(
        options.body.challenge,
        "https://evil.example",
      ),
      adminCookie + "; " + cookie(options, "nfc_register"),
    ).expect(401);
  });
  it("blocks cross-origin and missing-origin mutations and applies rate limits", async () => {
    await request(server).post("/api/auth/login/options").send({}).expect(403);
    await request(server)
      .post("/api/auth/login/options")
      .set("Origin", "https://evil.example")
      .send({})
      .expect(403);
    await redis.client.flushDb();
    for (let i = 0; i < 30; i++) await post("/login/options").expect(200);
    await post("/login/options").expect(429);
  });
  it("verifies session expiry and logout in the database", async () => {
    const card = await enrolledUser();
    const { result } = await loginCard(card);
    const c = cookie(result, "nfc_session");
    await post("/logout", {}, c).expect(204);
    expect((await get("/session", c)).body.user).toBeNull();
    expect(await db.session.count({ where: { userId: user.id } })).toBe(0);
    const second = await loginCard(card, user.webauthnHandle, { counter: 2 });
    const secondCookie = cookie(second.result, "nfc_session");
    await db.session.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(0) },
    });
    expect((await get("/session", secondCookie)).body.user).toBeNull();
  });
  it("uses single-use short-lived operator tickets restricted to administrator self-enrollment", async () => {
    const ticket = opaqueToken();
    await redis.store.put("bootstrap:" + hashToken(ticket), admin.id, 300);
    const redeemed = await post("/bootstrap", { ticket }).expect(204);
    const c = cookie(redeemed, "nfc_session");
    await post("/bootstrap", { ticket }).expect(401);
    await post(
      "/register/options",
      { userId: user.id, label: "Other user" },
      c,
    ).expect(403);
    const setupSession = await get("/session", c);
    expect(setupSession.body.bootstrap).toBe(true);
    expect((await registerCard(new TestCard(), admin.id, c)).status).toBe(201);
    expect((await get("/session", c)).body.user).toBeNull();
  });
  it("invalidates administrator authorization immediately after card revocation", async () => {
    await post(
      "/credentials/" + adminCard.id + "/revoke",
      {},
      adminCookie,
    ).expect(204);
    await post(
      "/register/options",
      { userId: user.id, label: "Card" },
      adminCookie,
    ).expect(401);
  });
  it("rotates an existing session on a subsequent successful login", async () => {
    const card = await enrolledUser();
    const first = await loginCard(card);
    const old = cookie(first.result, "nfc_session");
    const options = await post("/login/options").expect(200);
    const next = await post(
      "/login/verify",
      card.assertion(options.body.challenge, user.webauthnHandle, {
        counter: 2,
      }),
      old + "; " + cookie(options, "nfc_login"),
    ).expect(200);
    expect(cookie(next, "nfc_session")).not.toBe(old);
    expect((await get("/session", old)).body.user).toBeNull();
    expect(await db.session.count({ where: { userId: user.id } })).toBe(1);
  });
  it("leaves no usable session when revocation races login", async () => {
    const card = await enrolledUser();
    const options = await post("/login/options").expect(200);
    const [login, revoke] = await Promise.all([
      post(
        "/login/verify",
        card.assertion(options.body.challenge, user.webauthnHandle),
        cookie(options, "nfc_login"),
      ),
      post("/credentials/" + card.id + "/revoke", {}, adminCookie),
    ]);
    expect(revoke.status).toBe(204);
    expect([200, 401]).toContain(login.status);
    if (login.status === 200)
      expect(
        (await get("/session", cookie(login, "nfc_session"))).body.user,
      ).toBeNull();
    expect(await db.session.count({ where: { credentialId: card.id } })).toBe(
      0,
    );
  });
  it("rejects expired registration and prevents a demoted administrator from enrolling", async () => {
    const options = await post(
      "/register/options",
      { userId: user.id, label: "Card" },
      adminCookie,
    ).expect(200);
    const c = cookie(options, "nfc_register");
    await redis.client.pExpire("nfc:challenge:" + c.split("=")[1], 1);
    await setTimeout(20);
    await post(
      "/register/verify",
      new TestCard().registration(options.body.challenge),
      adminCookie + "; " + c,
    ).expect(400);
    const second = await post(
      "/register/options",
      { userId: user.id, label: "Card" },
      adminCookie,
    ).expect(200);
    await db.user.update({
      where: { id: admin.id },
      data: { role: "TECHNICIAN" },
    });
    await post(
      "/register/verify",
      new TestCard().registration(second.body.challenge),
      adminCookie + "; " + cookie(second, "nfc_register"),
    ).expect(403);
  });
  it("sets secure production cookie flags and host-only cookie names", () => {
    const production = {
      ...config,
      NODE_ENV: "production" as const,
      APP_ORIGIN: "https://auth.example.com",
    };
    expect(cookieOptions(production)).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "strict",
      path: "/",
    });
    expect(cookieNames(production).session).toBe("__Host-nfc_session");
  });
  it("requires HTTPS and emits secure host-prefixed cookies behind a trusted production proxy", async () => {
    const production = {
      ...config,
      NODE_ENV: "production" as const,
      APP_ORIGIN: "https://auth.example.com",
      RP_ID: "auth.example.com",
      TRUST_PROXY_HOPS: 1,
    };
    const productionApp = createApp(
      new AuthService(db, redis.store, production),
    );
    await request(productionApp)
      .post("/api/auth/login/options")
      .set("Origin", production.APP_ORIGIN)
      .send({})
      .expect(400);
    const result = await request(productionApp)
      .post("/api/auth/login/options")
      .set("Origin", production.APP_ORIGIN)
      .set("X-Forwarded-Proto", "https")
      .send({})
      .expect(200);
    const headers = result.headers["set-cookie"] as unknown as string[];
    expect(headers.join(";")).toMatch(/__Host-nfc_login=/);
    expect(headers.join(";")).toMatch(/; Secure/);
    expect(headers.join(";")).toMatch(/; HttpOnly/);
    expect(headers.join(";")).not.toMatch(/Domain=/);
  });
  it("rejects inactive users and stale or fabricated sessions", async () => {
    const card = await enrolledUser();
    await db.user.update({ where: { id: user.id }, data: { active: false } });
    expect((await loginCard(card)).result.status).toBe(401);
    expect(
      (await get("/session", "nfc_session=" + opaqueToken())).body.user,
    ).toBeNull();
  });
});

function enableCardNumbers() {
  config.ENABLE_CARD_NUMBER_TEST_MODE = true;
  config.CARD_NUMBER_TEST_KEY = "ab".repeat(32);
}
const assignedNumber = "3390657247";
async function assignNumber(
  cardNumber = assignedNumber,
  userId = user.id,
  c = adminCookie,
) {
  return post(
    "/card-number/register",
    { userId, label: "Reader test card", cardNumber },
    c,
  );
}
describe("Explicit development card-number reader mode", () => {
  it("is disabled by default", async () => {
    await assignNumber().then((result) => expect(result.status).toBe(404));
    await post("/card-number/login", { cardNumber: assignedNumber }).expect(
      404,
    );
    expect((await get("/session")).body.cardNumberTestMode).toBe(false);
  });
  it("enrolls and logs in using a string card number without persisting or exposing it", async () => {
    enableCardNumbers();
    expect((await assignNumber()).status).toBe(201);
    const card = await db.credential.findFirstOrThrow({
      where: { kind: "CARD_NUMBER_TEST" },
    });
    expect(card.cardNumberDigest).toMatch(/^[a-f0-9]{64}$/);
    expect(
      JSON.stringify({ ...card, counter: String(card.counter) }),
    ).not.toContain(assignedNumber);
    const login = await post("/card-number/login", {
      cardNumber: assignedNumber,
    }).expect(200);
    const c = cookie(login, "nfc_session");
    const session = await get("/session", c).expect(200);
    expect(session.body.user.id).toBe(user.id);
    expect(session.body.cardNumberTestMode).toBe(true);
    const list = await get("/credentials", adminCookie).expect(200);
    expect(JSON.stringify(list.body)).not.toContain(card.cardNumberDigest!);
    expect(
      list.body.credentials.some(
        (c: { kind: string }) => c.kind === "CARD_NUMBER_TEST",
      ),
    ).toBe(true);
    expect(
      await db.auditLog.count({
        where: { event: "test_card_number_registered" },
      }),
    ).toBe(1);
    expect(
      await db.auditLog.count({ where: { event: "test_card_number_login" } }),
    ).toBe(1);
    expect(JSON.stringify(await db.auditLog.findMany())).not.toContain(
      assignedNumber,
    );
    await post("/logout", {}, c).expect(204);
    expect((await get("/session", c)).body.user).toBeNull();
  });
  it("rejects unknown numbers and validates strings without losing leading zeroes", async () => {
    enableCardNumbers();
    await post("/card-number/login", { cardNumber: assignedNumber }).expect(
      401,
    );
    await post("/card-number/login", { cardNumber: 3390657247 }).expect(400);
    await post("/card-number/login", { cardNumber: "a3390657247" }).expect(400);
    await post("/card-number/login", { cardNumber: "3".repeat(33) }).expect(
      400,
    );
    expect((await assignNumber("00123456")).status).toBe(201);
    await post("/card-number/login", { cardNumber: "00123456" }).expect(200);
    await post("/card-number/login", { cardNumber: "123456" }).expect(401);
  });
  it("requires an administrator for enrollment", async () => {
    enableCardNumbers();
    expect((await assignNumber(assignedNumber, user.id, "")).status).toBe(401);
    const card = await enrolledUser();
    const login = await loginCard(card);
    expect(
      (
        await assignNumber(
          assignedNumber,
          user.id,
          cookie(login.result, "nfc_session"),
        )
      ).status,
    ).toBe(403);
    expect(
      await db.credential.count({ where: { kind: "CARD_NUMBER_TEST" } }),
    ).toBe(0);
  });
  it("prevents duplicate assignments, including previously revoked numbers", async () => {
    enableCardNumbers();
    expect((await assignNumber()).status).toBe(201);
    expect((await assignNumber(assignedNumber, admin.id)).status).toBe(409);
    const card = await db.credential.findFirstOrThrow({
      where: { kind: "CARD_NUMBER_TEST" },
    });
    const login = await post("/card-number/login", {
      cardNumber: assignedNumber,
    }).expect(200);
    const c = cookie(login, "nfc_session");
    await post("/credentials/" + card.id + "/revoke", {}, adminCookie).expect(
      204,
    );
    await post("/card-number/login", { cardNumber: assignedNumber }).expect(
      401,
    );
    expect((await get("/session", c)).body.user).toBeNull();
    expect((await assignNumber(assignedNumber, admin.id)).status).toBe(409);
  });
  it("rejects inactive users and invalidates sessions when test mode is disabled", async () => {
    enableCardNumbers();
    expect((await assignNumber()).status).toBe(201);
    const login = await post("/card-number/login", {
      cardNumber: assignedNumber,
    }).expect(200);
    const c = cookie(login, "nfc_session");
    await db.user.update({ where: { id: user.id }, data: { active: false } });
    await post("/card-number/login", { cardNumber: assignedNumber }).expect(
      401,
    );
    await db.user.update({ where: { id: user.id }, data: { active: true } });
    config.ENABLE_CARD_NUMBER_LOGIN = false;
  config.CARD_NUMBER_KEY = undefined;
  config.ENABLE_CARD_NUMBER_TEST_MODE = false;
    expect((await get("/session", c)).body.user).toBeNull();
    await post("/card-number/login", { cardNumber: assignedNumber }).expect(
      404,
    );
  });
  it("rotates sessions on reader login and explicitly accepts replayable numbers only in test mode", async () => {
    enableCardNumbers();
    expect((await assignNumber()).status).toBe(201);
    const first = await post("/card-number/login", {
      cardNumber: assignedNumber,
    }).expect(200);
    const old = cookie(first, "nfc_session");
    const second = await post(
      "/card-number/login",
      { cardNumber: assignedNumber },
      old,
    ).expect(200);
    expect(cookie(second, "nfc_session")).not.toBe(old);
    expect((await get("/session", old)).body.user).toBeNull();
    expect(await db.session.count({ where: { userId: user.id } })).toBe(1);
  });
  it("can complete administrator self-enrollment using an operator setup session", async () => {
    enableCardNumbers();
    const setup = auth.sessions.fresh(admin.id, null, true);
    await db.session.create({ data: setup.data });
    const c = "nfc_session=" + setup.token;
    expect((await assignNumber(assignedNumber, user.id, c)).status).toBe(403);
    const result = await assignNumber(assignedNumber, admin.id, c);
    expect(result.status).toBe(201);
    const session = await get("/session", cookie(result, "nfc_session"));
    expect(session.body.bootstrap).toBe(false);
    expect(session.body.user.role).toBe("ADMIN");
    expect((await get("/session", c)).body.user).toBeNull();
  });
  it("does not allow card-number credentials through the WebAuthn verifier", async () => {
    enableCardNumbers();
    expect((await assignNumber()).status).toBe(201);
    const card = await db.credential.findFirstOrThrow({
      where: { kind: "CARD_NUMBER_TEST" },
    });
    const fake = new TestCard();
    fake.id = card.id;
    expect((await loginCard(fake)).result.status).toBe(401);
  });
  it("rate limits reader login and blocks cross-origin requests", async () => {
    enableCardNumbers();
    await request(server)
      .post("/api/auth/card-number/login")
      .set("Origin", "https://evil.example")
      .send({ cardNumber: assignedNumber })
      .expect(403);
    await redis.client.flushDb();
    for (let i = 0; i < 30; i++)
      await post("/card-number/login", { cardNumber: assignedNumber }).expect(
        401,
      );
    await post("/card-number/login", { cardNumber: assignedNumber }).expect(
      429,
    );
  });
  it("refuses test-mode startup in production and requires a hashing key", () => {
    vi.stubEnv("DATABASE_URL", dbURL!);
    vi.stubEnv("REDIS_URL", redisURL!);
    vi.stubEnv("APP_ORIGIN", "https://localhost");
    vi.stubEnv("RP_ID", "localhost");
    vi.stubEnv("ENABLE_CARD_NUMBER_TEST_MODE", "true");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CARD_NUMBER_TEST_KEY", "ab".repeat(32));
    try {
      expect(() => readConfig()).toThrow("forbidden in production");
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("CARD_NUMBER_TEST_KEY", undefined);
      expect(() => readConfig()).toThrow("requires CARD_NUMBER_TEST_KEY");
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("rejects test sessions and endpoints in production even if configuration is constructed manually", async () => {
    enableCardNumbers();
    expect((await assignNumber()).status).toBe(201);
    const login = await post("/card-number/login", {
      cardNumber: assignedNumber,
    }).expect(200);
    const production = {
      ...config,
      NODE_ENV: "production" as const,
      APP_ORIGIN: "https://localhost",
      TRUST_PROXY_HOPS: 1,
    };
    const prodAuth = new AuthService(db, redis.store, production);
    expect(
      await prodAuth.sessions.resolve(
        cookie(login, "nfc_session").split("=")[1],
      ),
    ).toBeNull();
    await request(createApp(prodAuth))
      .post("/api/auth/card-number/login")
      .set("Origin", production.APP_ORIGIN)
      .set("X-Forwarded-Proto", "https")
      .send({ cardNumber: assignedNumber })
      .expect(404);
  });
});

describe("Explicit production card-number login", () => {
  function productionReader() {
    const production: Config = {
      ...config,
      NODE_ENV: "production",
      APP_ORIGIN: "https://localhost",
      TRUST_PROXY_HOPS: 1,
      ENABLE_CARD_NUMBER_LOGIN: true,
      ENABLE_CARD_NUMBER_TEST_MODE: false,
      CARD_NUMBER_KEY: "ef".repeat(32),
    };
    const service = new AuthService(db, redis.store, production);
    const productionApp = createApp(service);
    const send = (method: "get" | "post", path: string, body = {}, c = "") =>
      request(productionApp)[method]("/api" + path)
        .set("Origin", production.APP_ORIGIN)
        .set("X-Forwarded-Proto", "https")
        .set("Cookie", c)
        .send(body);
    const administrator = adminCookie.replace("nfc_session=", "__Host-nfc_session=");
    return { production, service, send, administrator };
  }
  it("supports administrator enrollment, reader sessions, operational writes and revocation over HTTPS", async () => {
    const { send, administrator } = productionReader();
    const anonymous = await send("get", "/auth/session").expect(200);
    expect(anonymous.body).toMatchObject({ user: null, cardNumberLoginEnabled: true, cardNumberTestMode: false });
    const enroll = (number: string, id: string, c = administrator) =>
      send("post", "/auth/card-number/register", { userId: id, label: "Staff reader card", cardNumber: number }, c);
    await enroll("00123456", admin.id, "").expect(401);
    await enroll("00123456", admin.id).expect(201);
    await enroll("00123456", user.id).expect(409);
    const login = await send("post", "/auth/card-number/login", { cardNumber: "00123456" }).expect(200);
    expect(login.body.mode).toBe("card-number");
    const headers = login.headers["set-cookie"] as unknown as string[];
    expect(headers.join(";")).toMatch(/; Secure/);
    expect(headers.join(";")).toMatch(/; HttpOnly/);
    const c = cookie(login, "__Host-nfc_session");
    expect((await send("get", "/auth/session", {}, c)).body.user.id).toBe(admin.id);
    const detail = await send("get", "/engineering/staff/" + admin.id, {}, c).expect(200);
    expect(detail.body.activeSessions).toBe(2);
    await send("post", "/engineering/tools", { assetTag: "PROD-READER-1", name: "Production reader tool" }, c).expect(201);
    await send("post", "/auth/card-number/login", { cardNumber: "123456" }).expect(401);
    await enroll("99887766", user.id, c).expect(201);
    const staffLogin = await send("post", "/auth/card-number/login", { cardNumber: "99887766" }).expect(200);
    const staffCookie = cookie(staffLogin, "__Host-nfc_session");
    await enroll("44556677", user.id, staffCookie).expect(403);
    await send("post", "/engineering/tools", { assetTag: "PROD-READER-2", name: "Denied" }, staffCookie).expect(403);
    const card = await db.credential.findFirstOrThrow({ where: { userId: admin.id, kind: "CARD_NUMBER_TEST" } });
    const list = await send("get", "/auth/credentials", {}, c).expect(200);
    expect(JSON.stringify(list.body)).not.toContain(card.cardNumberDigest!);
    expect(await db.auditLog.count({ where: { event: "card_number_login" } })).toBe(2);
    expect(await db.auditLog.count({ where: { event: "card_number_registered" } })).toBe(2);
    expect(JSON.stringify(await db.auditLog.findMany())).not.toContain("00123456");
    await send("post", "/auth/credentials/" + card.id + "/revoke", {}, administrator).expect(204);
    expect((await send("get", "/auth/session", {}, c)).body.user).toBeNull();
    await send("post", "/auth/card-number/login", { cardNumber: "00123456" }).expect(401);
    await send("post", "/auth/logout", {}, staffCookie).expect(204);
    expect((await send("get", "/auth/session", {}, staffCookie)).body.user).toBeNull();
  });
  it("rejects reader sessions and operations when disabled or missing a key", async () => {
    const { production, service, send, administrator } = productionReader();
    await send("post", "/auth/card-number/register", { userId: user.id, label: "Reader", cardNumber: assignedNumber }, administrator).expect(201);
    const login = await send("post", "/auth/card-number/login", { cardNumber: assignedNumber }).expect(200);
    const c = cookie(login, "__Host-nfc_session");
    const actor = await service.sessions.resolve(c.split("=")[1]);
    expect(actor).not.toBeNull();
    production.ENABLE_CARD_NUMBER_LOGIN = false;
    expect((await send("get", "/auth/session", {}, c)).body).toMatchObject({ user: null, cardNumberLoginEnabled: false });
    await send("post", "/auth/card-number/login", { cardNumber: assignedNumber }).expect(404);
    await send("get", "/engineering/dashboard", {}, c).expect(401);
    const { EngineeringService } = await import("../src/engineering/engineering.service.js");
    const engineering = new EngineeringService(service);
    await expect(db.$transaction(tx => engineering.writeSession(tx, actor!))).rejects.toThrow("authentication_required");
    production.ENABLE_CARD_NUMBER_LOGIN = true;
    production.CARD_NUMBER_KEY = undefined;
    expect(await service.sessions.resolve(c.split("=")[1])).toBeNull();
    await send("post", "/auth/card-number/login", { cardNumber: assignedNumber }).expect(404);
  });
  it("preserves HTTPS, origin and rate-limit checks", async () => {
    const { production, service, send } = productionReader();
    await request(createApp(service)).post("/api/auth/card-number/login")
      .set("Origin", production.APP_ORIGIN).send({ cardNumber: assignedNumber }).expect(400);
    await send("post", "/auth/card-number/login", { cardNumber: assignedNumber })
      .set("Origin", "https://elsewhere.example").expect(403);
    for (let i = 0; i < 30; i++)
      await send("post", "/auth/card-number/login", { cardNumber: assignedNumber }).expect(401);
    await send("post", "/auth/card-number/login", { cardNumber: assignedNumber }).expect(429);
  });
});

describe("Deployment readiness", () => {
  it("checks PostgreSQL and Redis without returning infrastructure details", async () => {
    const ready = await request(server).get("/api/health/ready").expect(200);
    expect(ready.body).toEqual({ ready: true });
    expect(ready.headers["cache-control"]).toBe("no-store");
    const failedRedis = vi.spyOn(auth.store, "take").mockRejectedValueOnce(new Error("secret redis destination"));
    try {
      const failed = await request(server).get("/api/health/ready").expect(503);
      expect(failed.body).toEqual({ ready: false });
    } finally {
      failedRedis.mockRestore();
    }
    const failedDatabase = vi.spyOn(db, "$queryRaw").mockRejectedValueOnce(new Error("secret database destination"));
    try {
      const failed = await request(server).get("/api/health/ready").expect(503);
      expect(failed.body).toEqual({ ready: false });
    } finally {
      failedDatabase.mockRestore();
    }
  });
  it("rejects forged forwarded headers when the caller is not behind a trusted proxy", async () => {
    const production = { ...config, NODE_ENV: "production" as const, APP_ORIGIN: "https://localhost", TRUST_PROXY_HOPS: 0 };
    await request(createApp(new AuthService(db, redis.store, production)))
      .get("/api/health/ready").set("X-Forwarded-Proto", "https").expect(400);
  });
});

describe("Readiness abuse protection", () => {
  it("limits unauthenticated probes before performing dependency work", async () => {
    const limited = vi.spyOn(auth.store, "hit").mockResolvedValueOnce(31);
    const database = vi.spyOn(db, "$queryRaw");
    try {
      const result = await request(server).get("/api/health/ready").expect(429);
      expect(result.body).toEqual({ ready: false });
      expect(database).not.toHaveBeenCalled();
    } finally {
      limited.mockRestore();
      database.mockRestore();
    }
  });
});
