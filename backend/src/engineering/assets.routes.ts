import { AssetDetailService } from "./asset-detail.service.js";
import { Router } from "express";
import { z } from "zod";
import type { AuthService } from "../auth/auth.service.js";
import { requireAdmin } from "../middleware/security.js";
import { EngineeringService } from "./engineering.service.js";
import { AuthError } from "../auth/errors.js";
const text = z.string().trim().max(160);
const fields = z.object({
  name: text.min(1),
  location: text,
  department: text,
  manufacturer: text,
  model: text,
  serialNumber: text,
  active: z.boolean(),
});
const create = fields
  .extend({
    assetTag: z
      .string()
      .trim()
      .toUpperCase()
      .min(1)
      .max(40)
      .regex(/^[A-Z0-9][A-Z0-9._/\-]*$/),
  })
  .strict();
const update = fields.extend({ expectedUpdatedAt: z.iso.datetime() }).strict();
export function assetsRoutes(auth: AuthService) {
  const router = Router();
  const service = new EngineeringService(auth);
  const detail = new AssetDetailService(auth);
  router.get("/:id", async (req, res) => {
    const query = z
      .object({
        focus: z
          .enum(["all", "outstanding", "review", "due", "unresolved"])
          .default("all"),
        view: z
          .enum([
            "overview",
            "work",
            "plans",
            "defects",
            "readings",
            "condition",
            "activity",
          ])
          .default("overview"),
        page: z.coerce.number().int().min(1).max(100000).default(1),
      })
      .strict()
      .parse(req.query);
    res.json(
      await detail.get(
        z.uuid().parse(req.params.id),
        query.view,
        query.page,
        query.focus,
      ),
    );
  });
  router.post("/:id/condition", requireAdmin, async (req, res) => {
    const body = z
      .object({
        condition: z.enum([
          "UNKNOWN",
          "IN_SERVICE",
          "RESTRICTED",
          "OUT_OF_SERVICE",
        ]),
        reason: z.string().trim().min(1).max(2000),
        expectedUpdatedAt: z.iso.datetime(),
      })
      .strict()
      .parse(req.body);
    res.json(
      await detail.condition(
        req.authSession!,
        z.uuid().parse(req.params.id),
        body,
        req.ip ?? "unknown",
      ),
    );
  });
  router.get("/", async (req, res) => {
    const query = z
      .object({
        search: z.string().trim().max(160).optional(),
        page: z.coerce.number().int().min(1).max(100000).default(1),
        active: z.enum(["true", "false"]).optional(),
      })
      .strict()
      .parse(req.query);
    const where = {
      ...(query.active ? { active: query.active === "true" } : {}),
      ...(query.search
        ? {
            OR: ["assetTag", "name", "location", "serialNumber"].map((key) => ({
              [key]: { contains: query.search, mode: "insensitive" as const },
            })),
          }
        : {}),
    };
    const [assets, total] = await auth.db.$transaction([
      auth.db.asset.findMany({
        where,
        orderBy: { assetTag: "asc" },
        skip: (query.page - 1) * 50,
        take: 50,
        include: { _count: { select: { workOrders: true, plans: true } } },
      }),
      auth.db.asset.count({ where }),
    ]);
    res.json({ assets, total, page: query.page, limit: 50 });
  });
  for (const method of ["post", "patch"] as const) {
    router[method](
      method === "post" ? "/" : "/:id",
      requireAdmin,
      async (req, res) => {
        const body =
          method === "post" ? create.parse(req.body) : update.parse(req.body);
        const asset = await auth.db.$transaction(async (tx) => {
          const actor = await service.writeSession(tx, req.authSession!);
          if (actor.user.role !== "ADMIN")
            throw new AuthError(403, "administrator_required");
          let saved;
          if ("assetTag" in body) saved = await tx.asset.create({ data: body });
          else {
            const id = z.uuid().parse(req.params.id);
            await tx.$queryRaw`SELECT id FROM "Asset" WHERE id = ${id}::uuid FOR UPDATE`;
            const existing = await tx.asset.findUnique({ where: { id } });
            if (!existing) throw new AuthError(404, "asset_not_found");
            if (existing.updatedAt.toISOString() !== body.expectedUpdatedAt)
              throw new AuthError(409, "record_changed");
            const { expectedUpdatedAt: _version, ...data } = body;
            saved = await tx.asset.update({ where: { id }, data });
          }
          await service.log(
            tx,
            actor,
            method === "post" ? "asset_registered" : "asset_updated",
            "asset",
            saved.id,
            req.ip ?? "unknown",
            saved.assetTag,
          );
          return saved;
        });
        res.status(method === "post" ? 201 : 200).json(asset);
      },
    );
  }
  return router;
}
