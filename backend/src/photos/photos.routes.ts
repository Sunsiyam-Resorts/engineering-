import { Router, raw } from "express";
import { z } from "zod";
import sharp from "sharp";
import type { AuthService } from "../auth/auth.service.js";
import { EngineeringService } from "../engineering/engineering.service.js";
import { AuthError } from "../auth/errors.js";
const meta = {
  id: true,
  workOrderId: true,
  itemId: true,
  caption: true,
  createdAt: true,
  locked: true,
  author: { select: { id: true, username: true } },
} as const;
export function photosRoutes(auth: AuthService) {
  const router = Router({ mergeParams: true }),
    service = new EngineeringService(auth);
  router.get<{ id: string }>("/", async (req, res) => {
    const id = z.uuid().parse(req.params.id);
    if (!(await auth.db.workOrder.findUnique({ where: { id } })))
      throw new AuthError(404, "work_order_not_found");
    res.json({
      photos: await auth.db.workPhoto.findMany({
        where: { workOrderId: id, removedAt: null },
        select: meta,
        orderBy: { createdAt: "asc" },
        take: 20,
      }),
    });
  });
  router.get<{ id: string; photoId: string }>(
    "/:photoId/content",
    async (req, res) => {
      const id = z.uuid().parse(req.params.id),
        photoId = z.uuid().parse(req.params.photoId);
      const photo = await auth.db.workPhoto.findFirst({
        where: { id: photoId, workOrderId: id, removedAt: null },
        select: { content: true },
      });
      if (!photo) throw new AuthError(404, "photo_not_found");
      res.setHeader("Content-Type", "image/webp");
      res.setHeader("Content-Disposition", "inline");
      res.send(Buffer.from(photo.content));
    },
  );
  router.post<{ id: string }>(
    "/",
    raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: "5mb" }),
    async (req, res) => {
      const id = z.uuid().parse(req.params.id),
        body = z
          .object({
            caption: z.string().trim().min(1).max(500),
            itemId: z.uuid().optional(),
          })
          .strict()
          .parse(req.query);
      if (!Buffer.isBuffer(req.body))
        throw new AuthError(400, "photo_format_invalid");
      if ((await auth.store.hit("photo:" + req.authSession!.userId, 60)) > 10)
        throw new AuthError(429, "rate_limited");
      const candidate = await auth.db.workOrder.findUnique({ where: { id } });
      if (!candidate) throw new AuthError(404, "work_order_not_found");
      if (
        req.authSession!.user.role !== "ADMIN" &&
        candidate.assignedToId !== req.authSession!.userId
      )
        throw new AuthError(403, "work_order_forbidden");
      const bytes = req.body as Buffer;
      const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
      const png = bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      const webp =
        bytes.subarray(0, 4).toString() === "RIFF" &&
        bytes.subarray(8, 12).toString() === "WEBP";
      if (!jpeg && !png && !webp)
        throw new AuthError(400, "photo_format_invalid");
      let content: Buffer;
      try {
        const image = sharp(req.body, {
          limitInputPixels: 20000000,
          failOn: "warning",
        });
        const info = await image.metadata();
        if (
          !["jpeg", "png", "webp"].includes(info.format ?? "") ||
          (info.pages ?? 1) > 1
        )
          throw new Error("Unsupported");
        content = await image
          .rotate()
          .resize({
            width: 1600,
            height: 1600,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 78 })
          .toBuffer();
        if (content.length > 2 * 1024 * 1024) throw new Error("Too large");
      } catch {
        throw new AuthError(400, "photo_format_invalid");
      }
      const saved = await auth.db.$transaction(async (tx) => {
        const actor = await service.writeSession(tx, req.authSession!);
        await tx.$queryRaw`SELECT id FROM "WorkOrder" WHERE id=${id}::uuid FOR UPDATE`;
        const job = await tx.workOrder.findUnique({ where: { id } });
        if (!job) throw new AuthError(404, "work_order_not_found");
        if (actor.user.role !== "ADMIN" && job.assignedToId !== actor.userId)
          throw new AuthError(403, "work_order_forbidden");
        if (["COMPLETED", "CANCELLED"].includes(job.status))
          throw new AuthError(409, "work_order_closed");
        if (
          body.itemId &&
          !(await tx.workOrderItem.findFirst({
            where: { id: body.itemId, workOrderId: id },
          }))
        )
          throw new AuthError(404, "checklist_item_not_found");
        if (
          (await tx.workPhoto.count({
            where: { workOrderId: id, removedAt: null },
          })) >= 20 ||
          (await tx.workPhoto.count({ where: { workOrderId: id } })) >= 100
        )
          throw new AuthError(409, "photo_limit_reached");
        const photo = await tx.workPhoto.create({
          data: {
            workOrderId: id,
            itemId: body.itemId ?? null,
            caption: body.caption,
            authorId: actor.userId,
            content: new Uint8Array(content),
          },
          select: meta,
        });
        await tx.workOrder.update({
          where: { id },
          data: { updatedAt: new Date() },
        });
        await service.log(
          tx,
          actor,
          "work_photo_added",
          "work_order",
          id,
          req.ip ?? "unknown",
          body.caption,
        );
        return photo;
      });
      res.status(201).json(saved);
    },
  );
  router.delete<{ id: string; photoId: string }>(
    "/:photoId",
    async (req, res) => {
      const id = z.uuid().parse(req.params.id),
        photoId = z.uuid().parse(req.params.photoId);
      await auth.db.$transaction(async (tx) => {
        const actor = await service.writeSession(tx, req.authSession!);
        await tx.$queryRaw`SELECT id FROM "WorkOrder" WHERE id=${id}::uuid FOR UPDATE`;
        const job = await tx.workOrder.findUnique({ where: { id } });
        if (!job) throw new AuthError(404, "work_order_not_found");
        if (actor.user.role !== "ADMIN" && job.assignedToId !== actor.userId)
          throw new AuthError(403, "work_order_forbidden");
        if (["COMPLETED", "CANCELLED"].includes(job.status))
          throw new AuthError(409, "work_order_closed");
        const photo = await tx.workPhoto.findFirst({
          where: { id: photoId, workOrderId: id, removedAt: null },
        });
        if (!photo) throw new AuthError(404, "photo_not_found");
        if (photo.locked) throw new AuthError(409, "photo_in_submission");
        await tx.workPhoto.update({
          where: { id: photoId },
          data: { removedAt: new Date() },
        });
        await tx.workOrder.update({
          where: { id },
          data: { updatedAt: new Date() },
        });
        await service.log(
          tx,
          actor,
          "work_photo_removed",
          "work_order",
          id,
          req.ip ?? "unknown",
          photo.caption,
        );
      });
      res.json({ removed: true });
    },
  );
  return router;
}
