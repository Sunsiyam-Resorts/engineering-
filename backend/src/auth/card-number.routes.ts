import { cardNumberLoginEnabled, cardNumberKey } from "../config.js";
import { createHmac } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { AuthService } from "./auth.service.js";
import { AuthError } from "./errors.js";
import { requireAdmin } from "../middleware/security.js";
import { cookieNames, hashToken } from "../sessions/session.service.js";
import { opaqueToken } from "./challenges.js";

// Static bearer credentials; kept separate from the WebAuthn verifier.
export function cardNumberRoutes(auth: AuthService) {
  const router = Router();
  const number = z
    .string()
    .trim()
    .regex(/^[0-9]{4,32}$/);
  router.use((_req, _res, next) => {
    if (!cardNumberLoginEnabled(auth.config))
      return next(new AuthError(404, "not_found"));
    next();
  });
  const digest = (value: string) =>
    createHmac("sha256", Buffer.from(cardNumberKey(auth.config)!, "hex"))
      .update(value)
      .digest("hex");
  router.post("/register", requireAdmin, async (req, res) => {
    const body = z
      .object({
        userId: z.uuid(),
        label: z.string().trim().min(1).max(80),
        cardNumber: number,
      })
      .strict()
      .parse(req.body);
    const actor = req.authSession!;
    if (actor.bootstrap && actor.userId !== body.userId)
      throw new AuthError(403, "bootstrap_self_only");
    const id = opaqueToken();
    const replacement = actor.bootstrap
      ? auth.sessions.fresh(actor.userId, id)
      : null;
    await auth.db.$transaction(async (tx) => {
      await auth.adminInTransaction(tx, actor);
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${body.userId}::uuid FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: body.userId } });
      if (!user?.active) throw new AuthError(404, "user_not_found");
      await tx.credential.create({
        data: {
          id,
          userId: user.id,
          label: body.label,
          kind: "CARD_NUMBER_TEST",
          cardNumberDigest: digest(body.cardNumber),
          publicKey: new Uint8Array(),
          counter: 0n,
          transports: [],
          deviceType: "cardNumberTest",
          backedUp: false,
        },
      });
      if (replacement) {
        await tx.session.delete({ where: { tokenHash: actor.tokenHash } });
        await tx.session.create({ data: replacement.data });
      }
      await tx.auditLog.create({
        data: {
          event: auth.config.ENABLE_CARD_NUMBER_TEST_MODE
            ? "test_card_number_registered"
            : "card_number_registered",
          actorId: actor.userId,
          targetUserId: user.id,
          credentialId: id,
          ip: req.ip ?? "unknown",
        },
      });
    });
    if (replacement) auth.sessions.setCookie(res, replacement.token);
    res.status(201).json({
      registered: true,
      mode: auth.config.ENABLE_CARD_NUMBER_TEST_MODE ? "card-number-test" : "card-number",
    });
  });
  router.post("/login", async (req, res) => {
    const body = z.object({ cardNumber: number }).strict().parse(req.body);
    const token = await auth.db.$transaction(async (tx) => {
      const fingerprint = digest(body.cardNumber);
      await tx.$queryRaw`SELECT id FROM "Credential" WHERE "cardNumberDigest" = ${fingerprint} FOR UPDATE`;
      const card = await tx.credential.findUnique({
        where: { cardNumberDigest: fingerprint },
        include: { user: true },
      });
      if (
        !card ||
        card.kind !== "CARD_NUMBER_TEST" ||
        card.revokedAt ||
        !card.user.active
      )
        throw new AuthError(401, "authentication_failed");
      const session = auth.sessions.fresh(card.userId, card.id);
      const oldToken = req.cookies[cookieNames(auth.config).session];
      if (oldToken)
        await tx.session.deleteMany({
          where: { tokenHash: hashToken(oldToken) },
        });
      await tx.credential.update({
        where: { id: card.id },
        data: { lastUsedAt: new Date() },
      });
      await tx.session.create({ data: session.data });
      await tx.auditLog.create({
        data: {
          event: auth.config.ENABLE_CARD_NUMBER_TEST_MODE
            ? "test_card_number_login"
            : "card_number_login",
          actorId: card.userId,
          credentialId: card.id,
          ip: req.ip ?? "unknown",
        },
      });
      return session.token;
    });
    auth.sessions.setCookie(res, token);
    res.json({
      authenticated: true,
      mode: auth.config.ENABLE_CARD_NUMBER_TEST_MODE ? "card-number-test" : "card-number",
    });
  });
  return router;
}
