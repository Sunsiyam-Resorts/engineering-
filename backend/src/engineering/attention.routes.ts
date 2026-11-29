import { Router } from "express";
import { z } from "zod";
import type { AuthService } from "../auth/auth.service.js";
import { requireCoordinator } from "../middleware/security.js";
import {
  EngineeringService,
  summary,
  activeStatuses,
} from "./engineering.service.js";
import type { Prisma } from "../generated/prisma/client.js";
export function attentionRoutes(auth: AuthService) {
  const router = Router();
  router.use(requireCoordinator);
  router.get("/", async (req, res) => {
    const query = z
      .object({
        view: z
          .enum([
            "unassigned",
            "priority",
            "overdue",
            "reviews",
            "blocked",
            "assets",
            "tools",
            "delivery",
            "telegram",
          ])
          .default("unassigned"),
        page: z.coerce.number().int().min(1).max(100000).default(1),
      })
      .strict()
      .parse(req.query);
    const today = new EngineeringService(auth).today;
    const working: Prisma.WorkOrderWhereInput = {
      status: { in: [...activeStatuses] },
    };
    const queries: Record<string, Prisma.WorkOrderWhereInput> = {
      unassigned: { ...working, assignedToId: null },
      priority: {
        status: { not: "CANCELLED" },
        closedAt: null,
        priority: { in: ["HIGH", "URGENT"] },
      },
      overdue: { ...working, dueAt: { lt: today } },
      reviews: { status: "COMPLETED", closedAt: null, approvalRequired: true },
      blocked: { status: "WAITING" },
    };
    const data = await auth.db.$transaction(
      async (tx) => {
        const [
          unassigned,
          priority,
          overdue,
          reviews,
          blocked,
          assets,
          tools,
          delivery,
          telegram,
        ] = await Promise.all([
          tx.workOrder.count({ where: queries.unassigned }),
          tx.workOrder.count({ where: queries.priority }),
          tx.workOrder.count({ where: queries.overdue }),
          tx.workOrder.count({ where: queries.reviews }),
          tx.workOrder.count({ where: queries.blocked }),
          tx.asset.count({ where: { condition: "OUT_OF_SERVICE" } }),
          tx.toolIssue.count({
            where: { returnedAt: null, expectedReturnAt: { lt: today } },
          }),
          tx.whatsAppDelivery.count({ where: { status: "FAILED" } }),
          tx.telegramDelivery.count({ where: { status: "FAILED" } }),
        ]);
        let records: unknown[] = [],
          total = 0;
        const skip = (query.page - 1) * 20;
        if (query.view === "assets") {
          records = await tx.asset.findMany({
            where: { condition: "OUT_OF_SERVICE" },
            orderBy: { assetTag: "asc" },
            take: 20,
            skip,
          });
          total = assets;
        } else if (query.view === "tools") {
          records = await tx.toolIssue.findMany({
            where: { returnedAt: null, expectedReturnAt: { lt: today } },
            include: {
              tool: { select: { id: true, name: true, assetTag: true } },
              staff: { select: { id: true, username: true } },
            },
            orderBy: { expectedReturnAt: "asc" },
            take: 20,
            skip,
          });
          total = tools;
        } else if (query.view === "delivery" || query.view === "telegram") {
          const args = {
            where: { status: "FAILED" },
            select: {
              id: true,
              attempts: true,
              lastErrorCode: true,
              updatedAt: true,
              notification: {
                select: {
                  workOrder: {
                    select: { id: true, number: true, title: true },
                  },
                  recipient: { select: { username: true } },
                },
              },
            },
            orderBy: { updatedAt: "desc" },
            take: 20,
            skip,
          } as const;
          records =
            query.view === "telegram"
              ? await tx.telegramDelivery.findMany(args)
              : await tx.whatsAppDelivery.findMany(args);
          total = query.view === "telegram" ? telegram : delivery;
        } else {
          records = await tx.workOrder.findMany({
            where: queries[query.view],
            include: summary,
            orderBy: [
              { priority: "desc" },
              { dueAt: { sort: "asc", nulls: "last" } },
              { createdAt: "asc" },
            ],
            take: 20,
            skip,
          });
          total = { unassigned, priority, overdue, reviews, blocked }[
            query.view
          ]!;
        }
        return {
          stats: {
            unassigned,
            priority,
            overdue,
            reviews,
            blocked,
            assets,
            tools,
            delivery,
            telegram,
          },
          records,
          total,
          page: query.page,
          limit: 20,
          today: today.toISOString().slice(0, 10),
          timeZone: auth.config.OPERATIONS_TIME_ZONE,
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
    res.json(data);
  });
  return router;
}
