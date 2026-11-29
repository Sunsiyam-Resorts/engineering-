import { Router } from "express";
import { z } from "zod";
import type { AuthService } from "../auth/auth.service.js";
import { requireAdmin } from "../middleware/security.js";
import { AuthError } from "../auth/errors.js";
import { TelegramAdminService } from "./telegram-admin.service.js";
export function telegramAdminRoutes(auth: AuthService) {
  const router = Router(),
    service = new TelegramAdminService(auth);
  router.use(requireAdmin);
  router.use(async (req, _res, next) => {
    if (
      req.method !== "GET" &&
      (await auth.store.hit("telegram-admin:" + req.authSession!.userId, 60)) >
        5
    )
      throw new AuthError(429, "rate_limited");
    next();
  });
  router.get("/", async (_req, res) => res.json(await service.status()));
  router.put("/", async (req, res) => {
    const body = z
      .object({
        token: z
          .string()
          .trim()
          .regex(/^\d{5,20}:[A-Za-z0-9_-]{20,200}$/)
          .optional(),
        enabled: z.boolean(),
        expectedUpdatedAt: z.iso.datetime().nullable(),
      })
      .strict()
      .parse(req.body);
    res.json(await service.save(req.authSession!, body, req.ip ?? "unknown"));
  });
  router.post("/disable", async (req, res) => {
    const body = z
      .object({ expectedUpdatedAt: z.iso.datetime().nullable() })
      .strict()
      .parse(req.body);
    res.json(
      await service.disable(
        req.authSession!,
        body.expectedUpdatedAt,
        req.ip ?? "unknown",
      ),
    );
  });
  router.get("/targets/:id", async (req, res) =>
    res.json(await service.targets(z.uuid().parse(req.params.id))),
  );
  router.post("/test", async (req, res) => {
    const body = z
      .object({ workOrderId: z.uuid(), confirmed: z.literal(true) })
      .strict()
      .parse(req.body);
    res.json(
      await service.test(
        req.authSession!,
        body.workOrderId,
        req.ip ?? "unknown",
      ),
    );
  });
  router.get("/deliveries", async (req, res) => {
    const query = z
      .object({
        ids: z
          .string()
          .max(100)
          .transform((v) =>
            z.array(z.uuid()).min(1).max(2).parse(v.split(",")),
          ),
      })
      .strict()
      .parse(req.query);
    res.json(await service.deliveries(query.ids));
  });
  return router;
}
