import { telegramState } from "../integrations/telegram-settings.js";
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { AuthService } from "../auth/auth.service.js";
import { EngineeringService } from "../engineering/engineering.service.js";
import { AuthError } from "../auth/errors.js";
import { opaqueToken } from "../auth/challenges.js";
import { hashToken } from "../sessions/session.service.js";
export function telegramRoutes(auth: AuthService) {
  const router = Router(),
    service = new EngineeringService(auth);
  router.get("/settings", async (req, res) => {
    const userId = req.authSession!.userId;
    const state = await telegramState(auth.db, auth.config);
    const [contact, link] = await Promise.all([
      auth.db.telegramContact.findUnique({ where: { userId } }),
      auth.db.telegramLink.findUnique({ where: { userId } }),
    ]);
    const pending =
      link &&
      link.sessionHash === req.authSession!.tokenHash &&
      link.expiresAt > new Date() &&
      link.botUsername === state.username
        ? link
        : null;
    res.json({
      configured: state.enabled,
      botUsername: state.username,
      connected: !!contact?.optedIn,
      optedIn: contact?.optedIn ?? false,
      username: contact?.username ?? null,
      maskedChat: contact ? "••••" + contact.chatId.slice(-4) : null,
      pending: pending
        ? {
            id: pending.id,
            expiresAt: pending.expiresAt,
            received: !!pending.chatId,
            username: pending.username,
            maskedChat: pending.chatId
              ? "••••" + pending.chatId.slice(-4)
              : null,
          }
        : null,
    });
  });
  router.post("/link", async (req, res) => {
    z.object({ consent: z.literal(true) })
      .strict()
      .parse(req.body);
    const state = await telegramState(auth.db, auth.config);
    if (!state.enabled) throw new AuthError(409, "telegram_not_configured");
    if (
      (await auth.store.hit("telegram-link:" + req.authSession!.userId, 60)) > 5
    )
      throw new AuthError(429, "rate_limited");
    const token = opaqueToken();
    const link = await auth.db.$transaction(async (tx) => {
      const actor = await service.writeSession(tx, req.authSession!);
      const latest = await telegramState(tx, auth.config);
      if (
        state !== undefined &&
        (!latest.enabled || latest.username !== state.username)
      )
        throw new AuthError(409, "telegram_not_configured");
      const data = {
        tokenHash: hashToken(token),
        sessionHash: actor.tokenHash,
        botUsername: state.username!,
        expiresAt: new Date(Date.now() + 300000),
        chatId: null,
        botId: null,
        username: null,
      };
      const record = await tx.telegramLink.upsert({
        where: { userId: actor.userId },
        create: { userId: actor.userId, ...data },
        update: { id: randomUUID(), ...data },
      });
      await service.log(
        tx,
        actor,
        "telegram_link_requested",
        "notification_settings",
        actor.userId,
        req.ip ?? "unknown",
      );
      return record;
    });
    res.json({
      url: `https://t.me/${state.username}?start=link_${token}`,
      expiresAt: link.expiresAt,
    });
  });
  router.post("/confirm", async (req, res) => {
    const body = z
      .object({ linkId: z.uuid(), consent: z.literal(true) })
      .strict()
      .parse(req.body);
    const state = await telegramState(auth.db, auth.config);
    if (!state.enabled) throw new AuthError(409, "telegram_not_configured");
    await auth.db.$transaction(async (tx) => {
      const actor = await service.writeSession(tx, req.authSession!);
      const latest = await telegramState(tx, auth.config);
      if (
        state !== undefined &&
        (!latest.enabled || latest.username !== state.username)
      )
        throw new AuthError(409, "telegram_not_configured");
      await tx.$queryRaw`SELECT "userId" FROM "TelegramLink" WHERE "userId"=${actor.userId}::uuid FOR UPDATE`;
      const link = await tx.telegramLink.findUnique({
        where: { userId: actor.userId },
      });
      if (
        !link ||
        link.id !== body.linkId ||
        link.sessionHash !== actor.tokenHash ||
        link.expiresAt <= new Date() ||
        link.botUsername !== state.username
      )
        throw new AuthError(409, "telegram_link_expired");
      if (!link.chatId || !link.botId)
        throw new AuthError(409, "telegram_start_required");
      if (
        await tx.telegramContact.findFirst({
          where: {
            botId: link.botId,
            chatId: link.chatId,
            userId: { not: actor.userId },
          },
        })
      )
        throw new AuthError(409, "telegram_chat_in_use");
      await tx.telegramDelivery.updateMany({
        where: {
          notification: { recipientId: actor.userId },
          status: "QUEUED",
        },
        data: { status: "SKIPPED", lastErrorCode: "CONTACT_CHANGED" },
      });
      const data = {
        botId: link.botId,
        chatId: link.chatId,
        username: link.username,
        optedIn: true,
        connectedAt: new Date(),
      };
      await tx.telegramContact.upsert({
        where: { userId: actor.userId },
        create: { userId: actor.userId, ...data },
        update: data,
      });
      await tx.telegramLink.delete({ where: { userId: actor.userId } });
      await service.log(
        tx,
        actor,
        "telegram_connected",
        "notification_settings",
        actor.userId,
        req.ip ?? "unknown",
      );
    });
    res.json({ connected: true });
  });
  router.post("/disconnect", async (req, res) => {
    z.object({}).strict().parse(req.body);
    await auth.db.$transaction(async (tx) => {
      const actor = await service.writeSession(tx, req.authSession!);
      await tx.telegramContact.updateMany({
        where: { userId: actor.userId },
        data: { optedIn: false },
      });
      await tx.telegramLink.deleteMany({ where: { userId: actor.userId } });
      await tx.telegramDelivery.updateMany({
        where: {
          notification: { recipientId: actor.userId },
          status: "QUEUED",
        },
        data: { status: "SKIPPED", lastErrorCode: "OPTED_OUT" },
      });
      await service.log(
        tx,
        actor,
        "telegram_disconnected",
        "notification_settings",
        actor.userId,
        req.ip ?? "unknown",
      );
    });
    res.json({ connected: false });
  });
  return router;
}
