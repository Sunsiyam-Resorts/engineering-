import { Router } from "express";
import { z } from "zod";
import type { AuthService } from "../auth/auth.service.js";
import { requireAdmin } from "../middleware/security.js";
import { staffCreate, staffUpdate, staffQuery } from "./staff.schemas.js";
import { StaffService } from "./staff.service.js";
export function staffRoutes(auth: AuthService) {
  const router = Router(),
    service = new StaffService(auth);
  router.use(requireAdmin);
  router.get("/", async (req, res) =>
    res.json(await service.list(staffQuery.parse(req.query))),
  );
  router.post("/", async (req, res) =>
    res
      .status(201)
      .json(
        await service.create(
          req.authSession!,
          staffCreate.parse(req.body),
          req.ip ?? "unknown",
        ),
      ),
  );
  router.get("/:id", async (req, res) =>
    res.json(await service.detail(z.uuid().parse(req.params.id))),
  );
  router.patch("/:id", async (req, res) =>
    res.json(
      await service.update(
        req.authSession!,
        z.uuid().parse(req.params.id),
        staffUpdate.parse(req.body),
        req.ip ?? "unknown",
      ),
    ),
  );
  router.post("/:id/end-sessions", async (req, res) => {
    const body = z
      .object({ expectedUpdatedAt: z.iso.datetime() })
      .strict()
      .parse(req.body);
    res.json(
      await service.endSessions(
        req.authSession!,
        z.uuid().parse(req.params.id),
        body.expectedUpdatedAt,
        req.ip ?? "unknown",
      ),
    );
  });
  return router;
}
