import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma, PrismaClient } from "../generated/prisma/client.js";
import { hashToken } from "../sessions/session.service.js";
import type { TelegramUpdate } from "./telegram.provider.js";
const positive = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const incoming = z.object({
  chat: z.object({ id: positive, type: z.literal("private") }),
  from: z.object({
    id: positive,
    is_bot: z.literal(false),
    username: z
      .string()
      .regex(/^[A-Za-z0-9_]{1,32}$/)
      .optional(),
  }),
  text: z.string().max(512),
  forward_origin: z.unknown().optional(),
});
export type BotIdentity = { id: string; username: string };
export async function receiveTelegramUpdate(
  tx: Prisma.TransactionClient,
  bot: BotIdentity,
  update: TelegramUpdate,
) {
  const parsed = incoming.safeParse(update.message);
  if (!parsed.success) return;
  const m = parsed.data;
  if (m.chat.id !== m.from.id || m.forward_origin) return;
  const chatId = String(m.chat.id);
  const stop = new RegExp(`^/stop(?:@${bot.username})?$`, "i");
  if (stop.test(m.text.trim())) {
    const contact = await tx.telegramContact.findUnique({
      where: { botId_chatId: { botId: bot.id, chatId } },
    });
    if (contact) {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${contact.userId}::uuid FOR NO KEY UPDATE`;
      const changed = await tx.telegramContact.updateMany({
        where: { userId: contact.userId, chatId, botId: bot.id, optedIn: true },
        data: { optedIn: false },
      });
      await tx.telegramDelivery.updateMany({
        where: {
          notification: { recipientId: contact.userId },
          status: "QUEUED",
        },
        data: { status: "SKIPPED", lastErrorCode: "OPTED_OUT" },
      });
      if (changed.count)
        await tx.auditLog.create({
          data: {
            event: "telegram_opted_out_bot",
            entityType: "notification_settings",
            entityId: contact.userId,
            actorId: contact.userId,
            ip: "telegram-bot",
          },
        });
    }
    await tx.telegramLink.deleteMany({ where: { botId: bot.id, chatId } });
    return;
  }
  const match = m.text.match(
    new RegExp(`^/start(?:@${bot.username})? link_([A-Za-z0-9_-]{43})$`, "i"),
  );
  if (!match?.[1]) return;
  // A single private chat can claim the request; opt-in still requires confirmation in the bound card session.
  await tx.telegramLink.updateMany({
    where: {
      tokenHash: hashToken(match[1]),
      botUsername: { equals: bot.username, mode: "insensitive" },
      expiresAt: { gt: new Date() },
      chatId: null,
      user: { active: true },
    },
    data: { chatId, botId: bot.id, username: m.from.username ?? null },
  });
}
export class TelegramPoller {
  constructor(
    private db: PrismaClient,
    private bot: BotIdentity,
    private fetchUpdates: (offset: number) => Promise<TelegramUpdate[]>,
    private isCurrent: () => Promise<boolean> = async () => true,
  ) {}
  async runOnce() {
    if (!(await this.isCurrent())) return false;
    const token = randomUUID();
    const cursor = await this.db.$transaction(async (tx) => {
      await tx.telegramCursor.upsert({
        where: { botId: this.bot.id },
        create: { botId: this.bot.id },
        update: {},
      });
      await tx.$queryRaw`SELECT "botId" FROM "TelegramCursor" WHERE "botId"=${this.bot.id} FOR UPDATE`;
      const row = await tx.telegramCursor.findUniqueOrThrow({
        where: { botId: this.bot.id },
      });
      if (row.leaseUntil && row.leaseUntil > new Date()) return null;
      return tx.telegramCursor.update({
        where: { botId: this.bot.id },
        data: { leaseToken: token, leaseUntil: new Date(Date.now() + 30000) },
      });
    });
    if (!cursor) return false;
    try {
      if (!(await this.isCurrent())) return false;
      const updates = await this.fetchUpdates(Number(cursor.nextUpdateId));
      for (const update of [...updates].sort(
        (a, b) => a.update_id - b.update_id,
      )) {
        await this.db.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT "botId" FROM "TelegramCursor" WHERE "botId"=${this.bot.id} FOR UPDATE`;
          const row = await tx.telegramCursor.findUniqueOrThrow({
            where: { botId: this.bot.id },
          });
          if (
            row.leaseToken !== token ||
            BigInt(update.update_id) < row.nextUpdateId
          )
            return;
          await receiveTelegramUpdate(tx, this.bot, update);
          await tx.telegramCursor.update({
            where: { botId: this.bot.id },
            data: { nextUpdateId: BigInt(update.update_id) + 1n },
          });
        });
      }
      return updates.length > 0;
    } finally {
      await this.db.telegramCursor.updateMany({
        where: { botId: this.bot.id, leaseToken: token },
        data: { leaseToken: null, leaseUntil: null },
      });
    }
  }
}
