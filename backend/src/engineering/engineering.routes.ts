import { readingsRoutes } from "../readings/readings.routes.js";
import { schedulerSettingsRoutes } from "../scheduler/settings.routes.js";
import {telegramAdminRoutes} from "../integrations/telegram-admin.routes.js";
import { staffRoutes } from "../staff/staff.routes.js";
import { attentionRoutes } from "./attention.routes.js";
import { photosRoutes } from "../photos/photos.routes.js";
import { notificationRoutes } from "../notifications/notifications.routes.js";
import { assetsRoutes } from "./assets.routes.js";
import { toolsRoutes } from "../tools/tools.routes.js";
import { Router } from "express";
import { z } from "zod";
import type { AuthService } from "../auth/auth.service.js";
import { AuthError } from "../auth/errors.js";
import {
  authenticate,
  requireAdmin,
  requireCoordinator,
} from "../middleware/security.js";
import { EngineeringService } from "./engineering.service.js";
import {
  followUpBody,
  itemUpdate,
  planBody,
  planUpdate,
  workBody,
  workUpdate,
  workQuery,
} from "./engineering.schemas.js";
export function engineeringRoutes(auth: AuthService) {
  const router = Router();
  const service = new EngineeringService(auth);
  const id = z.uuid();
  router.use(authenticate(auth.sessions, auth.config));
  router.use(async (req, res, next) => {
    if (!req.authSession) throw new AuthError(401, "authentication_required");
    if (
      (await auth.store.hit("engineering:" + req.authSession.userId, 60)) > 180
    ) {
      res.setHeader("Retry-After", "60");
      throw new AuthError(429, "rate_limited");
    }
    next();
  });
  router.use("/utilities",readingsRoutes(auth));
  router.use("/scheduler-settings",schedulerSettingsRoutes(auth));
  router.use("/work-orders/:id/photos", photosRoutes(auth));
  router.use("/administration/telegram",telegramAdminRoutes(auth));
  router.use("/staff", staffRoutes(auth));
  router.use("/attention", attentionRoutes(auth));
  router.use("/notifications", notificationRoutes(auth));
  router.use("/assets", assetsRoutes(auth));
  router.use("/tools", toolsRoutes(auth));
  const ip = (req: { ip?: string }) => req.ip ?? "unknown";
  router.get("/dashboard", async (_req, res) =>
    res.json(await service.dashboard()),
  );
  router.get("/my-work", async (req, res) => {
    const query = z
      .object({
        view: z
          .enum([
            "active",
            "today",
            "overdue",
            "waiting",
            "submitted",
            "reviews",
          ])
          .default("active"),
        page: z.coerce.number().int().min(1).max(100000).default(1),
      })
      .strict()
      .parse(req.query);
    res.json(await service.myWork(req.authSession!, query));
  });
  router.get("/team", async (_req, res) =>
    res.json({ users: await service.team() }),
  );
  router.get("/work-orders", async (req, res) =>
    res.json(
      await service.listWork(workQuery.parse(req.query), req.authSession!),
    ),
  );
  router.post("/work-orders", async (req, res) =>
    res
      .status(201)
      .json(
        await service.createWork(
          req.authSession!,
          workBody.parse(req.body),
          ip(req),
        ),
      ),
  );
  router.get("/work-orders/:id", async (req, res) =>
    res.json(await service.getWork(id.parse(req.params.id))),
  );
  router.patch("/work-orders/:id", async (req, res) =>
    res.json(
      await service.updateWork(
        req.authSession!,
        id.parse(req.params.id),
        workUpdate.parse(req.body),
        ip(req),
      ),
    ),
  );
  router.patch("/work-orders/:id/items/:itemId", async (req, res) => {
    const body = itemUpdate.parse(req.body);
    res.json(
      await service.updateItem(
        req.authSession!,
        id.parse(req.params.id),
        id.parse(req.params.itemId),
        body,
        ip(req),
      ),
    );
  });
  router.post("/work-orders/:id/items/:itemId/follow-ups", async (req, res) => {
    res
      .status(201)
      .json(
        await service.createFollowUp(
          req.authSession!,
          id.parse(req.params.id),
          id.parse(req.params.itemId),
          followUpBody.parse(req.body),
          ip(req),
        ),
      );
  });
  router.post("/work-orders/:id/notify", async (req, res) => {
    const body = z
      .object({ message: z.string().trim().min(1).max(1000) })
      .strict()
      .parse(req.body);
    if ((await auth.store.hit("notify:" + req.authSession!.userId, 60)) > 10)
      throw new AuthError(429, "rate_limited");
    res.json(
      await service.sendNotification(
        req.authSession!,
        id.parse(req.params.id),
        body.message,
        ip(req),
      ),
    );
  });
  router.post(
    "/work-orders/:id/reviews",
    requireCoordinator,
    async (req, res) => {
      const body = z
        .object({
          stage: z.enum(["SUPERVISOR", "MANAGEMENT"]),
          decision: z.enum(["APPROVED", "RETURNED"]).default("APPROVED"),
          expectedRound: z.number().int().min(1).optional(),
          expectedUpdatedAt: z.iso.datetime().optional(),
          note: z.string().trim().min(1).max(2000),
        })
        .strict()
        .parse(req.body);
      res.json(
        await service.review(
          req.authSession!,
          id.parse(req.params.id),
          body,
          ip(req),
        ),
      );
    },
  );
  router.post("/work-orders/:id/comments", async (req, res) => {
    const { body } = z
      .object({ body: z.string().trim().min(1).max(5000) })
      .strict()
      .parse(req.body);
    res
      .status(201)
      .json(
        await service.comment(
          req.authSession!,
          id.parse(req.params.id),
          body,
          ip(req),
        ),
      );
  });
  router.get("/maintenance-plans", async (_req, res) =>
    res.json({
      plans: await service.listPlans(),
      scheduler: await auth.db.schedulerState.findUnique({where:{id:"operations"}}),
      today: service.today.toISOString().slice(0, 10),
      timeZone: auth.config.OPERATIONS_TIME_ZONE,
    }),
  );
  router.post("/maintenance-plans", requireCoordinator, async (req, res) =>
    res
      .status(201)
      .json(
        await service.createPlan(
          req.authSession!,
          planBody.parse(req.body),
          ip(req),
        ),
      ),
  );
  router.patch("/maintenance-plans/:id", requireCoordinator, async (req, res) =>
    res.json(
      await service.updatePlan(
        req.authSession!,
        id.parse(req.params.id),
        planUpdate.parse(req.body),
        ip(req),
      ),
    ),
  );
  router.post("/maintenance-plans/:id/work-orders", async (req, res) => {
    const body = z
      .object({ assignedToId: z.uuid().nullable().optional() })
      .strict()
      .parse(req.body);
    res
      .status(201)
      .json(
        await service.startPlan(
          req.authSession!,
          id.parse(req.params.id),
          body.assignedToId,
          ip(req),
        ),
      );
  });
  return router;
}
