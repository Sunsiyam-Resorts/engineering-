import type { AuthService } from "../auth/auth.service.js";
import type { AuthSession } from "../sessions/session.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import { AuthError } from "../auth/errors.js";
import { EngineeringService } from "../engineering/engineering.service.js";
import {
  TelegramAPI,
  TelegramError,
} from "../notifications/telegram.provider.js";
import {
  decryptToken,
  encryptToken,
  encryptionReady,
} from "../security/integration-secrets.js";
import { telegramState } from "./telegram-settings.js";
export class TelegramAdminService {
  private engineering: EngineeringService;
  constructor(private auth: AuthService) {
    this.engineering = new EngineeringService(auth);
  }
  async administrator(
    tx: Prisma.TransactionClient,
    actor: AuthSession,
    recent = true,
  ) {
    const fresh = await this.engineering.writeSession(tx, actor);
    if (fresh.user.role !== "ADMIN")
      throw new AuthError(403, "administrator_required");
    if (recent && Date.now() - fresh.createdAt.getTime() > 900000)
      throw new AuthError(403, "recent_admin_signin_required");
    return fresh;
  }
  async status() {
    const record = await this.auth.db.messagingIntegration.findUnique({
      where: { id: "telegram" },
    });
    const state = await telegramState(this.auth.db, this.auth.config);
    const worker = await this.auth.db.messagingWorker.findFirst({
      where: {
        revision: state.revision,
        heartbeatAt: { gt: new Date(Date.now() - 15000) },
      },
      orderBy: { heartbeatAt: "desc" },
      select: { state: true, errorCode: true, heartbeatAt: true },
    });
    return {
      enabled: state.enabled,
      hasToken: record
        ? !!record.encryptedToken
        : !!process.env.TELEGRAM_BOT_TOKEN,
      botUsername: state.username,
      botId: state.botId,
      encryptionReady: encryptionReady(this.auth.config),
      updatedAt: record?.updatedAt ?? null,
      verifiedAt: record?.botId ? record.verifiedAt : null,
      source: record ? "administration" : "environment",
      worker: worker ?? null,
    };
  }
  async save(
    actor: AuthSession,
    body: {
      token?: string;
      enabled: boolean;
      expectedUpdatedAt: string | null;
    },
    ip: string,
  ) {
    await this.auth.db.$transaction((tx) => this.administrator(tx, actor));
    if (!encryptionReady(this.auth.config))
      throw new AuthError(503, "integration_key_unavailable");
    const old = await this.auth.db.messagingIntegration.findUnique({
      where: { id: "telegram" },
    });
    if ((old?.updatedAt.toISOString() ?? null) !== body.expectedUpdatedAt)
      throw new AuthError(409, "record_changed");
    let token = body.token;
    if (!token) {
      try {
        token = old?.encryptedToken
          ? decryptToken(old.encryptedToken, this.auth.config)
          : old
            ? undefined
            : process.env.TELEGRAM_BOT_TOKEN;
      } catch {
        throw new AuthError(503, "integration_secret_unavailable");
      }
    }
    if (!token) throw new AuthError(400, "telegram_token_required");
    let bot: { id: string; username: string };
    try {
      const api = new TelegramAPI({
        TELEGRAM_BOT_TOKEN: token,
        TELEGRAM_BOT_USERNAME: "pending_bot",
      });
      bot = await api.bot();
      if (await api.webhookConfigured())
        throw new AuthError(409, "telegram_webhook_configured");
    } catch (error) {
      if (error instanceof AuthError) throw error;
      throw new AuthError(
        502,
        error instanceof TelegramError && error.code === "TELEGRAM_HTTP_401"
          ? "telegram_token_invalid"
          : "telegram_verification_failed",
      );
    }
    await this.auth.db.$transaction(async (tx) => {
      const fresh = await this.administrator(tx, actor);
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('telegram-administration',0))::text`;
      const existing = await tx.messagingIntegration.findUnique({
        where: { id: "telegram" },
      });
      if (
        (existing?.updatedAt.toISOString() ?? null) !== body.expectedUpdatedAt
      )
        throw new AuthError(409, "record_changed");
      const data = {
        enabled: body.enabled,
        botId: bot.id,
        botUsername: bot.username,
        encryptedToken: encryptToken(token!, this.auth.config),
        verifiedAt: new Date(),
        updatedById: fresh.userId,
      };
      await tx.messagingIntegration.upsert({
        where: { id: "telegram" },
        create: { id: "telegram", ...data },
        update: { ...data, revision: { increment: 1 } },
      });
      await tx.telegramLink.deleteMany();
      if (existing?.botId !== bot.id)
        await tx.telegramContact.updateMany({
          where: { botId: { not: bot.id } },
          data: { optedIn: false },
        });
      await tx.telegramDelivery.updateMany({
        where: {
          status: "QUEUED",
          ...(!body.enabled ? {} : { botId: { not: bot.id } }),
        },
        data: {
          status: "SKIPPED",
          lastErrorCode: body.enabled ? "BOT_CHANGED" : "CHANNEL_DISABLED",
        },
      });
      await this.engineering.log(
        tx,
        fresh,
        "telegram_configuration_saved",
        "messaging_integration",
        "telegram",
        ip,
        body.enabled ? "enabled" : "disabled",
      );
    });
    return this.status();
  }
  async disable(
    actor: AuthSession,
    expectedUpdatedAt: string | null,
    ip: string,
  ) {
    await this.auth.db.$transaction(async (tx) => {
      const fresh = await this.administrator(tx, actor);
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('telegram-administration',0))::text`;
      const existing = await tx.messagingIntegration.findUnique({
        where: { id: "telegram" },
      });
      if ((existing?.updatedAt.toISOString() ?? null) !== expectedUpdatedAt)
        throw new AuthError(409, "record_changed");
      if (existing)
        await tx.messagingIntegration.update({
          where: { id: "telegram" },
          data: {
            enabled: false,
            revision: { increment: 1 },
            updatedById: fresh.userId,
          },
        });
      else
        await tx.messagingIntegration.create({
          data: {
            id: "telegram",
            enabled: false,
            encryptedToken: "",
            botId: "",
            botUsername: "",
            verifiedAt: new Date(0),
            updatedById: fresh.userId,
          },
        });
      await tx.telegramLink.deleteMany();
      await tx.telegramDelivery.updateMany({
        where: { status: "QUEUED" },
        data: { status: "SKIPPED", lastErrorCode: "CHANNEL_DISABLED" },
      });
      await this.engineering.log(
        tx,
        fresh,
        "telegram_configuration_disabled",
        "messaging_integration",
        "telegram",
        ip,
      );
    });
    return this.status();
  }
  async targets(id: string) {
    const state = await telegramState(this.auth.db, this.auth.config);
    const job = await this.auth.db.workOrder.findUnique({
      where: { id },
      select: {
        id: true,
        number: true,
        title: true,
        assignedToId: true,
        managerId: true,
      },
    });
    if (!job) throw new AuthError(404, "work_order_not_found");
    const ids = [
      ...new Set(
        [job.assignedToId, job.managerId].filter((v): v is string => !!v),
      ),
    ];
    const users = await this.auth.db.user.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        username: true,
        fullName: true,
        active: true,
        role: true,
        telegramContact: { select: { optedIn: true, botId: true } },
      },
    });
    return {
      job,
      enabled: state.enabled,
      recipients: users.map((u) => ({
        id: u.id,
        name: u.fullName || u.username,
        role: u.role,
        kind: u.id === job.assignedToId ? "Assigned staff" : "Task manager",
        ready:
          u.active &&
          (u.id !== job.managerId || ["ADMIN", "MANAGER"].includes(u.role)) &&
          !!u.telegramContact?.optedIn &&
          (!state.botId || u.telegramContact.botId === state.botId),
      })),
      ready:
        state.enabled &&
        ids.length === 2 &&
        users.length === 2 &&
        users.every(
          (u) =>
            u.active &&
            (u.id !== job.managerId || ["ADMIN", "MANAGER"].includes(u.role)) &&
            u.telegramContact?.optedIn &&
            (!state.botId || u.telegramContact.botId === state.botId),
        ),
    };
  }
  async test(actor: AuthSession, id: string, ip: string) {
    const ids = await this.auth.db.$transaction(async (tx) => {
      const fresh = await this.administrator(tx, actor);
      const state = await telegramState(tx, this.auth.config);
      if (!state.enabled) throw new AuthError(409, "telegram_not_configured");
      await tx.$queryRaw`SELECT id FROM "WorkOrder" WHERE id=${id}::uuid FOR UPDATE`;
      const job = await tx.workOrder.findUnique({ where: { id } });
      if (!job) throw new AuthError(404, "work_order_not_found");
      if (
        !job.assignedToId ||
        !job.managerId ||
        job.assignedToId === job.managerId
      )
        throw new AuthError(409, "telegram_test_assignment_required");
      const targets = await tx.user.findMany({
        where: { id: { in: [job.assignedToId, job.managerId] }, active: true },
        include: { telegramContact: true },
      });
      if (
        targets.length !== 2 ||
        !targets.every(
          (u) =>
            u.telegramContact?.optedIn &&
            (!state.botId || u.telegramContact.botId === state.botId),
        )
      )
        throw new AuthError(409, "telegram_recipients_not_ready");
      const manager = targets.find((u) => u.id === job.managerId);
      if (!manager || !["ADMIN", "MANAGER"].includes(manager.role))
        throw new AuthError(409, "manager_unavailable");
      const notifications = [];
      for (const target of targets) {
        const record = await tx.notification.create({
          data: {
            actorId: fresh.userId,
            recipientId: target.id,
            workOrderId: id,
            kind: "TELEGRAM_TEST",
            message: `Telegram connection test for ${job.title}. Sent by the global administrator to the assigned staff member and task manager.`,
            telegram: {
              create: {
                botId: target.telegramContact!.botId,
                destination: target.telegramContact!.chatId,
                status: "QUEUED",
              },
            },
          },
        });
        notifications.push(record.id);
      }
      await this.engineering.log(
        tx,
        fresh,
        "telegram_test_requested",
        "work_order",
        id,
        ip,
        "assigned_staff_and_manager",
      );
      return notifications;
    });
    return { queued: 2, notificationIds: ids };
  }
  async deliveries(ids: string[]) {
    return {
      deliveries: await this.auth.db.notification.findMany({
        where: { id: { in: ids }, kind: "TELEGRAM_TEST" },
        select: {
          id: true,
          recipient: { select: { username: true, fullName: true } },
          telegram: {
            select: {
              status: true,
              attempts: true,
              lastErrorCode: true,
              updatedAt: true,
            },
          },
        },
      }),
    };
  }
}
