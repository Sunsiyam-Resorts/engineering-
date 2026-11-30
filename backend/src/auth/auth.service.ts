import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { Config } from "../config.js";
import type { Database } from "../database/client.js";
import { Sessions, hashToken } from "../sessions/session.service.js";
import { opaqueToken, type TemporaryStore } from "./challenges.js";
import { AuthError } from "./errors.js";
import { MsgOwlSender, type SmsSender } from "./sms.provider.js";
export type AuditContext = { ip: string };
const codeHash = (token: string, code: string) => createHmac("sha256", token).update(code).digest("hex");
export class AuthService {
  sessions: Sessions;
  constructor(public db: Database, public store: TemporaryStore, public config: Config,
    public sms: SmsSender = new MsgOwlSender(config)) {
    this.sessions = new Sessions(db, config);
  }
  async audit(event: string, ctx: AuditContext, actorId?: string, reason?: string) {
    await this.db.auditLog.create({ data: { event, ip: ctx.ip, actorId, reason } });
  }
  async requestCode(phone: string, ctx: AuditContext) {
    // Apply the same limits and response to registered and unknown numbers.
    const fingerprint = hashToken(phone);
    if (await this.store.hit("sms:cooldown:" + fingerprint, 60) > 1 ||
        await this.store.hit("sms:phone:" + fingerprint, 3600) > 5 ||
        await this.store.hit("sms:ip:" + ctx.ip, 3600) > 20 ||
        await this.store.hit("sms:global", 60) > 40)
      throw new AuthError(429, "rate_limited");
    const token = opaqueToken();
    const user = await this.db.user.findUnique({ where: { phoneNumber: phone } });
    if (!user?.active) return token;
    const code = String(randomInt(0, 10000)).padStart(4, "0");
    const pending = { tokenHash: hashToken(token), codeHash: codeHash(token, code), userId: user.id,
      issuedAt: new Date(), expiresAt: new Date(Date.now() + 300000), attempts: 0 };
    await this.db.smsLoginChallenge.upsert({ where: { phoneNumber: phone },
      create: { phoneNumber: phone, ...pending }, update: pending });
    try { await this.sms.send(phone, code); }
    catch (error) {
      await this.db.smsLoginChallenge.deleteMany({ where: { tokenHash: pending.tokenHash } });
      throw error;
    }
    await this.audit("sms_login_code_sent", ctx, user.id);
    return token;
  }
  async verifyCode(token: string | undefined, code: string, oldToken: string | undefined, ctx: AuditContext) {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new AuthError(401, "code_invalid_or_expired");
    if (await this.store.hit("sms:verify:ip:" + ctx.ip, 600) > 30)
      throw new AuthError(429, "rate_limited");
    const digest = hashToken(token);
    // Lock account first, matching access-management lock order; consume codes atomically.
    const hint = await this.db.smsLoginChallenge.findUnique({ where: { tokenHash: digest } });
    if (!hint) throw new AuthError(401, "code_invalid_or_expired");
    if (await this.store.hit("sms:verify:phone:" + hashToken(hint.phoneNumber), 600) > 10)
      throw new AuthError(429, "rate_limited");
    const result = await this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${hint.userId}::uuid FOR NO KEY UPDATE`;
      await tx.$queryRaw`SELECT "tokenHash" FROM "SmsLoginChallenge" WHERE "tokenHash" = ${digest} FOR UPDATE`;
      const pending = await tx.smsLoginChallenge.findUnique({ where: { tokenHash: digest } });
      if (!pending || pending.expiresAt <= new Date() || pending.attempts >= 5) return null;
      const user = await tx.user.findUnique({ where: { id: pending.userId } });
      if (!user?.active || user.phoneNumber !== pending.phoneNumber ||
          (user.sessionsRevokedAt && pending.issuedAt <= user.sessionsRevokedAt)) return null;
      if (!timingSafeEqual(Buffer.from(pending.codeHash, "hex"), Buffer.from(codeHash(token, code), "hex"))) {
        await tx.smsLoginChallenge.update({ where: { tokenHash: digest }, data: { attempts: { increment: 1 } } });
        return null;
      }
      await tx.smsLoginChallenge.delete({ where: { tokenHash: digest } });
      if (oldToken) await tx.session.deleteMany({ where: { tokenHash: hashToken(oldToken) } });
      const session = this.sessions.fresh(user.id);
      await tx.session.create({ data: session.data });
      await tx.auditLog.create({ data: { event: "login_succeeded", actorId: user.id, ip: ctx.ip } });
      return session.token;
    });
    if (!result) throw new AuthError(401, "code_invalid_or_expired");
    return result;
  }
}
