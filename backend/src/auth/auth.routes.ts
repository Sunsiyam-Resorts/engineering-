import { developmentLoginEnabled } from "../config.js";
import { AuthError } from "./errors.js";
import { Router } from "express";
import { z } from "zod";
import type { AuthService } from "./auth.service.js";
import { authenticate, rateLimit } from "../middleware/security.js";
import { cookieNames, cookieOptions, hashToken } from "../sessions/session.service.js";
import { phoneNumber } from "./phone.js";
export function authRoutes(auth: AuthService) {
  const router = Router(), names = cookieNames(auth.config);
  router.use(rateLimit(auth.store), authenticate(auth.sessions, auth.config));
  router.post("/development-login", async (req, res) => {
    if (!developmentLoginEnabled(auth.config) ||
        !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? ""))
      throw new AuthError(404, "not_found");
    z.object({}).strict().parse(req.body);
    const result = await auth.db.$transaction(async tx => {
      const user = await tx.user.upsert({ where: { username: "development-admin" },
        create: { username: "development-admin", fullName: "Development Administrator", role: "ADMIN" }, update: {} });
      if (!user.active || user.role !== "ADMIN" || user.phoneNumber)
        throw new AuthError(409, "development_account_unavailable");
      const session = auth.sessions.fresh(user.id);
      if (req.cookies[names.session]) await tx.session.deleteMany({ where: { tokenHash: hashToken(req.cookies[names.session]) } });
      await tx.session.create({ data: { ...session.data, development: true } });
      await tx.auditLog.create({ data: { event: "development_login", actorId: user.id, ip: req.ip ?? "unknown" } });
      return session;
    });
    auth.sessions.setCookie(res, result.token);
    res.json({ verified: true });
  });
  router.post("/sms/request", async (req, res) => {
    const body = z.object({ phoneNumber }).strict().parse(req.body);
    const token = await auth.requestCode(body.phoneNumber, { ip: req.ip ?? "unknown" });
    res.cookie(names.login, token, { ...cookieOptions(auth.config), maxAge: 300000 });
    res.json({ sent: true, expiresIn: 300, resendAfter: 60 });
  });
  router.post("/sms/verify", async (req, res) => {
    const body = z.object({ code: z.string().regex(/^\d{4}$/) }).strict().parse(req.body);
    const token = await auth.verifyCode(req.cookies[names.login], body.code,
      req.cookies[names.session], { ip: req.ip ?? "unknown" });
    res.clearCookie(names.login, cookieOptions(auth.config));
    auth.sessions.setCookie(res, token);
    res.json({ verified: true });
  });
  router.get("/session", (req, res) => {
    const session = req.authSession;
    if (!session) { auth.sessions.clearCookie(res); res.json({ user: null, developmentLoginEnabled: developmentLoginEnabled(auth.config) }); return; }
    res.json({ user: { id: session.user.id, username: session.user.username, role: session.user.role }, expiresAt: session.expiresAt });
  });
  router.post("/logout", async (req, res) => {
    await auth.db.$transaction(async tx => {
      if (req.cookies[names.session]) await tx.session.deleteMany({ where: { tokenHash: hashToken(req.cookies[names.session]) } });
      if (req.cookies[names.login]) await tx.smsLoginChallenge.deleteMany({ where: { tokenHash: hashToken(req.cookies[names.login]) } });
      await tx.auditLog.create({ data: { event: "logout", actorId: req.authSession?.userId, ip: req.ip ?? "unknown" } });
    });
    auth.sessions.clearCookie(res);
    res.clearCookie(names.login, cookieOptions(auth.config));
    res.status(204).end();
  });
  return router;
}
