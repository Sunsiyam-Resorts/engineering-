import { telegramRoutes } from "./telegram.routes.js";
import { Router } from "express";
import { z } from "zod";
import type { AuthService } from "../auth/auth.service.js";
import { requireAdmin } from "../middleware/security.js";
import { AuthError } from "../auth/errors.js";
import { EngineeringService } from "../engineering/engineering.service.js";
export function notificationRoutes(auth: AuthService) {
  const router = Router();
  const service = new EngineeringService(auth);
  router.use("/telegram", telegramRoutes(auth));
  router.get("/settings", async (req, res) => {
    const contact = await auth.db.whatsAppContact.findUnique({
      where: { userId: req.authSession!.userId },
    });
    res.json({
      whatsappConfigured: auth.config.WHATSAPP_ENABLED,
      optedIn: contact?.optedIn ?? false,
      maskedNumber: contact ? "••••" + contact.number.slice(-4) : null,
    });
  });
  router.post("/whatsapp/opt-out", async (req, res) => {
    z.object({}).strict().parse(req.body);
    await auth.db.$transaction(async (tx) => {
      const actor = await service.writeSession(tx, req.authSession!);
      await tx.whatsAppContact.updateMany({
        where: { userId: actor.userId },
        data: { optedIn: false },
      });
      await tx.whatsAppDelivery.updateMany({
        where: {
          notification: { recipientId: actor.userId },
          status: "QUEUED",
        },
        data: { status: "SKIPPED", lastErrorCode: "OPTED_OUT" },
      });
      await service.log(
        tx,
        actor,
        "whatsapp_opted_out",
        "notification_settings",
        actor.userId,
        req.ip ?? "unknown",
      );
    });
    res.json({ optedIn: false });
  });
  router.get("/contacts", requireAdmin, async (req, res) => {
    const query = z
      .object({
        search: z.string().trim().max(160).default(""),
        page: z.coerce.number().int().min(1).max(100000).default(1),
      })
      .strict()
      .parse(req.query);
    const where = {
      active: true,
      username: { contains: query.search, mode: "insensitive" as const },
    };
    const [users, total] = await auth.db.$transaction([
      auth.db.user.findMany({
        where,
        orderBy: { username: "asc" },
        skip: (query.page - 1) * 50,
        take: 50,
        select: { id: true, username: true, role: true, whatsappContact: true },
      }),
      auth.db.user.count({ where }),
    ]);
    res.json({
      users,
      total,
      page: query.page,
      limit: 50,
      whatsappConfigured: auth.config.WHATSAPP_ENABLED,
    });
  });
  router.patch("/contacts/:userId", requireAdmin, async (req, res) => {
    const userId = z.uuid().parse(req.params.userId);
    const body = z
      .object({
        number: z.string().regex(/^\+[1-9]\d{6,14}$/),
        optedIn: z.boolean(),
        expectedUpdatedAt: z.iso.datetime().nullable(),
      })
      .strict()
      .parse(req.body);
    await auth.db.$transaction(async (tx) => {
      const actor = await service.writeSession(tx, req.authSession!);
      if (actor.user.role !== "ADMIN")
        throw new AuthError(403, "administrator_required");
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"whatsapp-contact:" + userId}, 0))::text`;
      if (!(await tx.user.findFirst({ where: { id: userId, active: true } })))
        throw new AuthError(400, "assignee_not_found");
      const existing = await tx.whatsAppContact.findUnique({
        where: { userId },
      });
      if (
        (existing?.updatedAt.toISOString() ?? null) !== body.expectedUpdatedAt
      )
        throw new AuthError(409, "record_changed");
      const data = {
        number: body.number,
        optedIn: body.optedIn,
        optedInAt: body.optedIn
          ? existing?.optedIn && existing.number === body.number
            ? existing.optedInAt
            : new Date()
          : (existing?.optedInAt ?? null),
      };
      await tx.whatsAppContact.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      });
      if (!body.optedIn || existing?.number !== body.number)
        await tx.whatsAppDelivery.updateMany({
          where: { notification: { recipientId: userId }, status: "QUEUED" },
          data: { status: "SKIPPED", lastErrorCode: "CONTACT_CHANGED" },
        });
      await service.log(
        tx,
        actor,
        "whatsapp_contact_updated",
        "notification_settings",
        userId,
        req.ip ?? "unknown",
        body.optedIn ? "opted_in" : "opted_out",
      );
    });
    res.json({ saved: true });
  });
  router.get("/", async (req, res) => {
    const query = z
      .object({
        unread: z.literal("true").optional(),
        page: z.coerce.number().int().min(1).max(100000).default(1),
        limit: z.coerce.number().int().min(1).max(50).default(20),
      })
      .strict()
      .parse(req.query);
    const own = { recipientId: req.authSession!.userId };
    const where = { ...own, ...(query.unread ? { readAt: null } : {}) };
    const [notifications, total, unreadCount] = await auth.db.$transaction([
      auth.db.notification.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: {
          id: true,
          kind: true,
          message: true,
          createdAt: true,
          readAt: true,
          actor: { select: { id: true, username: true } },
          telegram: {
            select: { status: true, attempts: true, lastErrorCode: true },
          },
          whatsapp: {
            select: { status: true, attempts: true, lastErrorCode: true },
          },
          meter:{select:{id:true,code:true,name:true}},
          workOrder: {
            select: { id: true, number: true, title: true, status: true },
          },
        },
      }),
      auth.db.notification.count({ where }),
      auth.db.notification.count({ where: { ...own, readAt: null } }),
    ]);
    res.json({
      notifications,
      total,
      unreadCount,
      page: query.page,
      limit: query.limit,
      timeZone: auth.config.OPERATIONS_TIME_ZONE,
    });
  });
  router.patch("/:id/read", async (req, res) => {
    const id = z.uuid().parse(req.params.id);
    z.object({}).strict().parse(req.body);
    await auth.db.$transaction(async (tx) => {
      const actor = await service.writeSession(tx, req.authSession!);
      const where = { id, recipientId: actor.userId };
      if (!(await tx.notification.findFirst({ where })))
        throw new AuthError(404, "notification_not_found");
      const updated = await tx.notification.updateMany({
        where: { ...where, readAt: null },
        data: { readAt: new Date() },
      });
      if (updated.count)
        await service.log(
          tx,
          actor,
          "notification_read",
          "notification",
          id,
          req.ip ?? "unknown",
        );
    });
    res.json({ read: true });
  });
  return router;
}
