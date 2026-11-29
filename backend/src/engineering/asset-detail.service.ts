import type { AuthService } from "../auth/auth.service.js";
import type { AuthSession } from "../sessions/session.service.js";
import { AuthError } from "../auth/errors.js";
import {
  EngineeringService,
  activeStatuses,
  summary,
} from "./engineering.service.js";
export class AssetDetailService {
  constructor(private auth: AuthService) {}
  async get(id: string, view: string, page: number, focus = "all") {
    const db = this.auth.db,
      today = new EngineeringService(this.auth).today;
    return db.$transaction(
      async (tx) => {
        const asset = await tx.asset.findUnique({ where: { id } });
        if (!asset) throw new AuthError(404, "asset_not_found");
        const linked = { assetId: id };
        const outstanding = {
          OR: [
            { status: { in: [...activeStatuses] } },
            { status: "COMPLETED" as const, closedAt: null },
          ],
        };
        const defectWhere = {
          result: "DEFECT" as const,
          workOrder: { assetId: id },
        };
        const unresolved = {
          ...defectWhere,
          OR: [
            { followUps: { none: { closedAt: { not: null } } } },
            { followUps: { some: outstanding } },
          ],
        };
        const [jobs, pending, due, defects] = await Promise.all([
          tx.workOrder.count({ where: { ...linked, ...outstanding } }),
          tx.workOrder.count({
            where: { ...linked, status: "COMPLETED", closedAt: null },
          }),
          tx.maintenancePlan.count({
            where: { ...linked, active: true, nextDueAt: { lte: today } },
          }),
          tx.workOrderItem.count({ where: unresolved }),
        ]);
        const workWhere = {
          ...linked,
          ...(focus === "review"
            ? { status: "COMPLETED" as const, closedAt: null }
            : focus === "outstanding"
              ? outstanding
              : {}),
        };
        const planWhere = {
          ...linked,
          ...(focus === "due"
            ? { active: true, nextDueAt: { lte: today } }
            : {}),
        };
        const selectedDefects =
          focus === "unresolved" ? unresolved : defectWhere;
        const skip = (page - 1) * 10;
        let records: unknown[] = [];
        let total = 0;
        if (view === "work") {
          records = await tx.workOrder.findMany({
            where: workWhere,
            include: summary,
            orderBy: { createdAt: "desc" },
            skip,
            take: 10,
          });
          total = await tx.workOrder.count({ where: workWhere });
        } else if (view === "plans") {
          records = await tx.maintenancePlan.findMany({
            where: planWhere,
            include: {
              workOrders: {
                where: { status: { in: [...activeStatuses] } },
                select: { id: true, number: true },
              },
              _count: { select: { items: true } },
            },
            orderBy: [{ active: "desc" }, { nextDueAt: "asc" }],
            skip,
            take: 10,
          });
          total = await tx.maintenancePlan.count({ where: planWhere });
        } else if (view === "defects") {
          const findings = await tx.workOrderItem.findMany({
            where: selectedDefects,
            select: {
              id: true,
              label: true,
              note: true,
              checkedAt: true,
              workOrder: {
                select: { id: true, number: true, title: true, status: true },
              },
              followUps: {
                orderBy: { createdAt: "desc" },
                take: 5,
                select: {
                  id: true,
                  number: true,
                  title: true,
                  status: true,
                  closedAt: true,
                },
              },
              _count: { select: { followUps: true } },
            },
            orderBy: { checkedAt: "desc" },
            skip,
            take: 10,
          });
          records = await Promise.all(
            findings.map(async (finding) => ({
              ...finding,
              resolution:
                (await tx.workOrder.count({
                  where: { sourceItemId: finding.id, closedAt: { not: null } },
                })) > 0 &&
                (await tx.workOrder.count({
                  where: { sourceItemId: finding.id, ...outstanding },
                })) === 0
                  ? "VERIFIED"
                  : "OPEN",
            })),
          );
          total = await tx.workOrderItem.count({ where: selectedDefects });
        } else if (view === "readings") {
          const where = { workOrder: { assetId: id }, reading: { not: null } };
          records = await tx.workOrderItem.findMany({
            where,
            select: {
              id: true,
              label: true,
              reading: true,
              readingUnit: true,
              result: true,
              checkedAt: true,
              checkedBy: { select: { username: true } },
              workOrder: { select: { id: true, number: true, title: true } },
            },
            orderBy: { checkedAt: "desc" },
            skip,
            take: 10,
          });
          total = await tx.workOrderItem.count({ where });
        } else if (view === "condition") {
          records = await tx.assetConditionChange.findMany({
            where: { assetId: id },
            include: { actor: { select: { username: true } } },
            orderBy: { createdAt: "desc" },
            skip,
            take: 10,
          });
          total = await tx.assetConditionChange.count({
            where: { assetId: id },
          });
        } else if (view === "activity") {
          const rows = await tx.$queryRaw<
            {
              id: string;
              event: string;
              reason: string | null;
              createdAt: Date;
              entityType: string;
              entityId: string;
              actor: string | null;
            }[]
          >`SELECT a.id,a.event,a.reason,a."createdAt",a."entityType",a."entityId",u.username AS actor FROM "AuditLog" a LEFT JOIN "User" u ON u.id::text=a."actorId" WHERE (a."entityType"='asset' AND a."entityId"=${id}) OR (a."entityType"='work_order' AND EXISTS (SELECT 1 FROM "WorkOrder" w WHERE w.id::text=a."entityId" AND w."assetId"=${id}::uuid)) ORDER BY a."createdAt" DESC,a.id DESC LIMIT 10 OFFSET ${skip}`;
          const count = await tx.$queryRaw<
            { total: bigint }[]
          >`SELECT count(*) AS total FROM "AuditLog" a WHERE (a."entityType"='asset' AND a."entityId"=${id}) OR (a."entityType"='work_order' AND EXISTS (SELECT 1 FROM "WorkOrder" w WHERE w.id::text=a."entityId" AND w."assetId"=${id}::uuid))`;
          records = rows;
          total = Number(count[0]?.total ?? 0);
        }
        return {
          asset,
          stats: { jobs, pending, due, defects },
          records,
          total,
          page,
          limit: 10,
          view,
          today: today.toISOString().slice(0, 10),
          timeZone: this.auth.config.OPERATIONS_TIME_ZONE,
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async condition(
    actor: AuthSession,
    id: string,
    body: {
      condition: "UNKNOWN" | "IN_SERVICE" | "RESTRICTED" | "OUT_OF_SERVICE";
      reason: string;
      expectedUpdatedAt: string;
    },
    ip: string,
  ) {
    const service = new EngineeringService(this.auth);
    return this.auth.db.$transaction(async (tx) => {
      const fresh = await service.writeSession(tx, actor);
      if (fresh.user.role !== "ADMIN")
        throw new AuthError(403, "administrator_required");
      await tx.$queryRaw`SELECT id FROM "Asset" WHERE id=${id}::uuid FOR UPDATE`;
      const asset = await tx.asset.findUnique({ where: { id } });
      if (!asset) throw new AuthError(404, "asset_not_found");
      if (asset.updatedAt.toISOString() !== body.expectedUpdatedAt)
        throw new AuthError(409, "record_changed");
      if (asset.condition === body.condition)
        throw new AuthError(409, "condition_unchanged");
      await tx.assetConditionChange.create({
        data: {
          assetId: id,
          actorId: fresh.userId,
          from: asset.condition,
          to: body.condition,
          reason: body.reason,
        },
      });
      const saved = await tx.asset.update({
        where: { id },
        data: { condition: body.condition },
      });
      await service.log(
        tx,
        fresh,
        "asset_condition_changed",
        "asset",
        id,
        ip,
        body.reason,
      );
      return saved;
    });
  }
}
