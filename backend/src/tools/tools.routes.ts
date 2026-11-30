import { Router } from "express";
import { z } from "zod";
import type { AuthService } from "../auth/auth.service.js";
import { requireAdmin } from "../middleware/security.js";
import { ToolsService } from "./tools.service.js";
import {
  categoryBody,
  categoryUpdate,
  toolBody,
  toolUpdate,
  issueBody,
  returnBody,
  toolsQuery,
  pageQuery,
} from "./tools.schemas.js";
export function toolsRoutes(auth: AuthService) {
  const router = Router(),
    service = new ToolsService(auth);
  const id = z.uuid();
  const ip = (req: { ip?: string }) => req.ip ?? "unknown";
  router.get("/categories", async (_req,res) => res.json(await service.categories()));
  router.post("/categories",requireAdmin,async(req,res) => res.status(201).json(await service.createCategory(req.authSession!,categoryBody.parse(req.body),ip(req))));
  router.patch("/categories/:id",requireAdmin,async(req,res) => res.json(await service.updateCategory(req.authSession!,id.parse(req.params.id),categoryUpdate.parse(req.body),ip(req))));
  router.get("/", async (req, res) =>
    res.json(await service.list(toolsQuery.parse(req.query), req.authSession!)),
  );
  router.post("/", requireAdmin, async (req, res) =>
    res
      .status(201)
      .json(
        await service.create(
          req.authSession!,
          toolBody.parse(req.body),
          ip(req),
        ),
      ),
  );
  router.get("/:id", async (req, res) =>
    res.json(
      await service.detail(id.parse(req.params.id), pageQuery.parse(req.query)),
    ),
  );
  router.patch("/:id", requireAdmin, async (req, res) =>
    res.json(
      await service.update(
        req.authSession!,
        id.parse(req.params.id),
        toolUpdate.parse(req.body),
        ip(req),
      ),
    ),
  );
  router.post("/:id/issues", requireAdmin, async (req, res) =>
    res
      .status(201)
      .json(
        await service.issue(
          req.authSession!,
          id.parse(req.params.id),
          issueBody.parse(req.body),
          ip(req),
        ),
      ),
  );
  router.post("/:id/issues/:issueId/return", requireAdmin, async (req, res) =>
    res.json(
      await service.receive(
        req.authSession!,
        id.parse(req.params.id),
        id.parse(req.params.issueId),
        returnBody.parse(req.body),
        ip(req),
      ),
    ),
  );
  return router;
}
