import { cardNumberLoginEnabled } from "../config.js";
import {
  canCoordinate,
  canReviewStage,
  canReview,
  managerRoles,
} from "../authorization/permissions.js";
import { notifyWork } from "../notifications/notifications.service.js";
import type { Prisma } from "../generated/prisma/client.js";
import type { AuthService } from "../auth/auth.service.js";
import type { AuthSession } from "../sessions/session.service.js";
import { AuthError } from "../auth/errors.js";
import {
  dateValue,
  todayValue,
  type FollowUpBody,
  type ItemUpdate,
  type PlanBody,
  type PlanUpdate,
  type WorkBody,
  type WorkUpdate,
  type WorkQuery,
} from "./engineering.schemas.js";
const person = { id: true, username: true, fullName: true } as const;
export const summary = {
  reviews: {
    orderBy: { createdAt: "asc" },
    include: { actor: { select: person } },
  },
  manager: { select: person },
  blockedOwner: { select: person },
  assetRecord: true,
  assignedTo: { select: person },
  createdBy: { select: person },
  plan: { select: { id: true, title: true } },
  _count: { select: { items: true, comments: true } },
} as const;
export const activeStatuses = ["OPEN", "IN_PROGRESS", "WAITING"] as const;
const terminal = (status: string) =>
  status === "COMPLETED" || status === "CANCELLED";
export class EngineeringService {
  constructor(private auth: AuthService) {}
  get today() {
    return todayValue(this.auth.config.OPERATIONS_TIME_ZONE);
  }
  async writeSession(tx: Prisma.TransactionClient, actor: AuthSession) {
    // Serialize mutation authority against logout, account changes, and card revocation.
    await tx.$queryRaw`SELECT "tokenHash" FROM "Session" WHERE "tokenHash" = ${actor.tokenHash} FOR UPDATE`;
    // Non-key updates serialize authority changes without blocking foreign-key references to staff in concurrent task creation.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${actor.userId}::uuid FOR NO KEY UPDATE`;
    if (actor.credentialId)
      await tx.$queryRaw`SELECT id FROM "Credential" WHERE id = ${actor.credentialId} FOR UPDATE`;
    const fresh = await tx.session.findUnique({
      where: { tokenHash: actor.tokenHash },
      include: { user: true, credential: true },
    });
    if (
      !fresh ||
      fresh.expiresAt <= new Date() ||
      !fresh.user.active ||
      (fresh.user.sessionsRevokedAt !== null &&
        fresh.createdAt <= fresh.user.sessionsRevokedAt) ||
      !fresh.credential ||
      fresh.credential.revokedAt
    )
      throw new AuthError(401, "authentication_required");
    if (fresh.bootstrap) throw new AuthError(403, "complete_setup_first");
    if (
      fresh.credential.kind !== "WEBAUTHN" &&
      (!cardNumberLoginEnabled(this.auth.config) ||
        fresh.credential.kind !== "CARD_NUMBER_TEST")
    )
      throw new AuthError(401, "authentication_required");
    return fresh;
  }
  log(
    tx: Prisma.TransactionClient,
    actor: AuthSession,
    event: string,
    entityType: string,
    entityId: string,
    ip: string,
    reason?: string,
  ) {
    return tx.auditLog.create({
      data: { actorId: actor.userId, event, entityType, entityId, ip, reason },
    });
  }
  async assignee(
    tx: Prisma.TransactionClient,
    actor: AuthSession,
    value: string | null | undefined,
    fallback: string | null,
  ) {
    const target = value === undefined ? fallback : value;
    if (!canCoordinate(actor.user.role) && target !== actor.userId)
      throw new AuthError(403, "assignment_forbidden");
    if (
      target &&
      !(await tx.user.findFirst({ where: { id: target, active: true } }))
    )
      throw new AuthError(400, "assignee_not_found");
    return target;
  }
  async manager(
    tx: Prisma.TransactionClient,
    actor: AuthSession,
    id: string | null | undefined,
  ) {
    if (!id) return null;
    if (!canCoordinate(actor.user.role))
      throw new AuthError(403, "coordination_required");
    if (
      !(await tx.user.findFirst({
        where: { id, active: true, role: { in: [...managerRoles] } },
      }))
    )
      throw new AuthError(400, "manager_unavailable");
    return id;
  }
  async createFollowUp(
    actor: AuthSession,
    id: string,
    itemId: string,
    body: FollowUpBody,
    ip: string,
  ) {
    return this.auth.db.$transaction(async (tx) => {
      const fresh = await this.writeSession(tx, actor);
      await tx.$queryRaw`SELECT id FROM "WorkOrder" WHERE id = ${id}::uuid FOR UPDATE`;
      const source = await tx.workOrder.findUnique({ where: { id } });
      if (!source) throw new AuthError(404, "work_order_not_found");
      if (
        !canCoordinate(fresh.user.role) &&
        source.assignedToId !== fresh.userId
      )
        throw new AuthError(403, "work_order_forbidden");
      if (source.status === "CANCELLED")
        throw new AuthError(409, "work_order_closed");
      const item = await tx.workOrderItem.findFirst({
        where: { id: itemId, workOrderId: id },
      });
      if (!item) throw new AuthError(404, "checklist_item_not_found");
      if (item.result !== "DEFECT") throw new AuthError(409, "defect_required");
      if (
        await tx.workOrder.findFirst({
          where: {
            sourceItemId: itemId,
            OR: [
              { status: { in: [...activeStatuses] } },
              { status: "COMPLETED", closedAt: null },
            ],
          },
        })
      )
        throw new AuthError(409, "follow_up_already_active");
      const assignedToId = await this.assignee(
        tx,
        fresh,
        body.assignedToId,
        canCoordinate(fresh.user.role) ? source.assignedToId : fresh.userId,
      );
      if (body.managerId !== undefined && !canCoordinate(fresh.user.role))
        throw new AuthError(403, "coordination_required");
      const managerId =
        body.managerId === undefined
          ? source.managerId
          : await this.manager(tx, fresh, body.managerId);
      const order = await tx.workOrder.create({
        data: {
          title: body.title,
          description: body.description,
          priority: body.priority,
          dueAt: body.dueAt ? dateValue(body.dueAt) : null,
          asset: source.asset,
          assetId: source.assetId,
          sourceItemId: item.id,
          sourceFinding: item.note,
          assignedToId,
          managerId,
          createdById: fresh.userId,
          approvalRequired: true,
        },
        include: summary,
      });
      await this.log(
        tx,
        fresh,
        "defect_follow_up_created",
        "work_order",
        order.id,
        ip,
        order.title,
      );
      await this.log(
        tx,
        fresh,
        "defect_follow_up_linked",
        "work_order",
        source.id,
        ip,
        item.label,
      );
      await notifyWork(
        tx,
        {
          whatsapp: this.auth.config.WHATSAPP_ENABLED,
          telegram: this.auth.config.TELEGRAM_ENABLED,
        },
        fresh.userId,
        order,
        "DEFECT_FOLLOW_UP",
        `Defect follow-up from WO-${String(source.number).padStart(4, "0")}: ${order.title}`,
      );
      return order;
    });
  }
  async sendNotification(
    actor: AuthSession,
    id: string,
    message: string,
    ip: string,
  ) {
    return this.auth.db.$transaction(async (tx) => {
      const fresh = await this.writeSession(tx, actor);
      await tx.$queryRaw`SELECT id FROM "WorkOrder" WHERE id = ${id}::uuid FOR UPDATE`;
      const order = await tx.workOrder.findUnique({ where: { id } });
      if (!order) throw new AuthError(404, "work_order_not_found");
      if (
        !canCoordinate(fresh.user.role) &&
        order.assignedToId !== fresh.userId
      )
        throw new AuthError(403, "work_order_forbidden");
      const recipients = await notifyWork(
        tx,
        {
          whatsapp: this.auth.config.WHATSAPP_ENABLED,
          telegram: this.auth.config.TELEGRAM_ENABLED,
        },
        fresh.userId,
        order,
        "MANUAL",
        message,
      );
      if (!recipients) throw new AuthError(409, "notification_no_recipients");
      await this.log(
        tx,
        fresh,
        "work_order_notification_sent",
        "work_order",
        id,
        ip,
        order.title,
      );
      return { recipients, channel: "IN_APP" };
    });
  }
  async dashboard() {
    const db = this.auth.db;
    const today = this.today;
    const [
      active,
      overdue,
      dueMaintenance,
      completed,
      orders,
      plans,
      recent,
      open,
      inProgress,
      cancelled,
      waiting,
    ] = await db.$transaction([
      db.workOrder.count({ where: { status: { in: [...activeStatuses] } } }),
      db.workOrder.count({
        where: { status: { in: [...activeStatuses] }, dueAt: { lt: today } },
      }),
      db.maintenancePlan.count({
        where: { active: true, nextDueAt: { lte: today } },
      }),
      db.workOrder.count({ where: { status: "COMPLETED" } }),
      db.workOrder.findMany({
        where: { status: { in: [...activeStatuses] } },
        include: summary,
        orderBy: [
          { priority: "desc" },
          { dueAt: { sort: "asc", nulls: "last" } },
          { createdAt: "desc" },
        ],
        take: 6,
      }),
      db.maintenancePlan.findMany({
        where: { active: true },
        include: {
          _count: { select: { items: true } },
          workOrders: {
            where: { status: { in: [...activeStatuses] } },
            select: { id: true, number: true },
          },
        },
        orderBy: { nextDueAt: "asc" },
        take: 5,
      }),
      db.auditLog.findMany({
        where: {
          entityType: {
            in: ["work_order", "maintenance_plan", "tool", "asset"],
          },
        },
        select: {
          id: true,
          event: true,
          entityId: true,
          entityType: true,
          actorId: true,
          reason: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
      db.workOrder.count({ where: { status: "OPEN" } }),
      db.workOrder.count({ where: { status: "IN_PROGRESS" } }),
      db.workOrder.count({ where: { status: "CANCELLED" } }),
      db.workOrder.count({ where: { status: "WAITING" } }),
    ]);
    const actors = await db.user.findMany({
      where: {
        id: {
          in: [
            ...new Set(
              recent.flatMap((row) => (row.actorId ? [row.actorId] : [])),
            ),
          ],
        },
      },
      select: person,
    });
    return {
      today: today.toISOString().slice(0, 10),
      timeZone: this.auth.config.OPERATIONS_TIME_ZONE,
      stats: { active, overdue, dueMaintenance, completed },
      orders,
      plans,
      recent: recent.map((row) => ({
        ...row,
        actor:
          actors.find((user) => user.id === row.actorId)?.username ?? "Staff",
      })),
      distribution: [
        { status: "OPEN", count: open },
        { status: "IN_PROGRESS", count: inProgress },
        { status: "WAITING", count: waiting },
        { status: "COMPLETED", count: completed },
        { status: "CANCELLED", count: cancelled },
      ],
    };
  }
  async validAsset(
    tx: Prisma.TransactionClient,
    id: string | null | undefined,
  ) {
    if (!id) return null;
    await tx.$queryRaw`SELECT id FROM "Asset" WHERE id = ${id}::uuid FOR UPDATE`;
    if (!(await tx.asset.findFirst({ where: { id, active: true } })))
      throw new AuthError(400, "asset_unavailable");
    return id;
  }
  async review(
    actor: AuthSession,
    id: string,
    body: {
      stage: "SUPERVISOR" | "MANAGEMENT";
      note: string;
      decision?: "APPROVED" | "RETURNED";
      expectedRound?: number;
      expectedUpdatedAt?: string;
    },
    ip: string,
  ) {
    await this.auth.db.$transaction(async (tx) => {
      const fresh = await this.writeSession(tx, actor);
      if (!canReviewStage(fresh.user.role, body.stage))
        throw new AuthError(403, "review_role_forbidden");
      await tx.$queryRaw`SELECT id FROM "WorkOrder" WHERE id = ${id}::uuid FOR UPDATE`;
      const order = await tx.workOrder.findUnique({
        where: { id },
        include: { reviews: true },
      });
      if (!order) throw new AuthError(404, "work_order_not_found");
      if (
        (body.expectedRound !== undefined &&
          body.expectedRound !== order.reviewRound) ||
        (order.reviewRound > 1 && body.expectedRound === undefined) ||
        (body.expectedUpdatedAt &&
          body.expectedUpdatedAt !== order.updatedAt.toISOString())
      )
        throw new AuthError(409, "record_changed");
      const reviews = order.reviews.filter(
        (r) => r.round === order.reviewRound,
      );
      if (order.closedAt || reviews.some((r) => r.stage === body.stage))
        throw new AuthError(409, "already_reviewed");
      if (!order.approvalRequired || order.status !== "COMPLETED")
        throw new AuthError(409, "review_not_ready");
      if (reviews.some((r) => r.actorId === fresh.userId))
        throw new AuthError(403, "independent_reviewer_required");
      if (
        body.stage === "MANAGEMENT" &&
        !reviews.some(
          (r) => r.stage === "SUPERVISOR" && r.decision === "APPROVED",
        )
      )
        throw new AuthError(409, "supervisor_review_required");
      const decision = body.decision ?? "APPROVED";
      await tx.workReview.create({
        data: {
          workOrderId: id,
          actorId: fresh.userId,
          round: order.reviewRound,
          stage: body.stage,
          note: body.note,
          decision,
        },
      });
      const saved = await tx.workOrder.update({
        where: { id },
        data:
          decision === "RETURNED"
            ? {
                status: "IN_PROGRESS",
                reviewRound: { increment: 1 },
                completedAt: null,
                submittedById: null,
                supervisedById: null,
              }
            : body.stage === "MANAGEMENT"
              ? { closedAt: new Date() }
              : { supervisedById: fresh.userId },
      });
      await this.log(
        tx,
        fresh,
        decision === "RETURNED"
          ? "work_order_returned"
          : body.stage === "MANAGEMENT"
            ? "work_order_management_signed"
            : "work_order_supervisor_signed",
        "work_order",
        id,
        ip,
        order.title,
      );
      if (decision === "APPROVED" && body.stage === "MANAGEMENT")
        await this.log(
          tx,
          fresh,
          "work_order_closed",
          "work_order",
          id,
          ip,
          order.title,
        );
      await notifyWork(
        tx,
        {
          whatsapp: this.auth.config.WHATSAPP_ENABLED,
          telegram: this.auth.config.TELEGRAM_ENABLED,
        },
        fresh.userId,
        saved,
        decision === "RETURNED" ? "RETURNED_FOR_CORRECTION" : "REVIEW_UPDATED",
        decision === "RETURNED"
          ? `Returned for correction: ${body.note}`
          : body.stage === "MANAGEMENT"
            ? `Verified and closed: ${order.title}`
            : `Supervisor verified: ${order.title}`,
      );
    });
    return this.getWork(id);
  }
  async myWork(actor: AuthSession, query: { view: string; page: number }) {
    const db = this.auth.db,
      today = this.today;
    const own = { assignedToId: actor.userId };
    const waitingForMe: Prisma.WorkOrderWhereInput = {
      status: "WAITING",
      OR: [own, { blockedOwnerId: actor.userId }],
    };
    const working = { status: { in: [...activeStatuses] } };
    const pending: Prisma.WorkOrderWhereInput = {
      status: "COMPLETED",
      closedAt: null,
      approvalRequired: true,
    };
    const reviewable: Prisma.WorkOrderWhereInput = {
      ...pending,
      ...(actor.user.role === "SUPERVISOR"
        ? { supervisedById: null }
        : actor.user.role === "MANAGER"
          ? { supervisedById: { not: null } }
          : {}),
      AND: [
        {
          OR: [
            { submittedById: null },
            { submittedById: { not: actor.userId } },
          ],
        },
        {
          OR: [
            { supervisedById: null },
            { supervisedById: { not: actor.userId } },
          ],
        },
      ],
    };
    const where: Prisma.WorkOrderWhereInput =
      query.view === "reviews"
        ? canReview(actor.user.role)
          ? reviewable
          : { id: { in: [] } }
        : query.view === "waiting"
          ? waitingForMe
          : {
              ...own,
              ...(query.view === "submitted" ? pending : working),
              ...(query.view === "today"
                ? { dueAt: today }
                : query.view === "overdue"
                  ? { dueAt: { lt: today } }
                  : query.view === "waiting"
                    ? { status: "WAITING" }
                    : {}),
            };
    const [
      orders,
      total,
      active,
      dueToday,
      overdue,
      waiting,
      submitted,
      reviews,
      tools,
      toolCount,
      unread,
      plans,
    ] = await db.$transaction([
      db.workOrder.findMany({
        where,
        include: summary,
        orderBy: [
          ...(query.view === "waiting"
            ? [
                {
                  blockedFollowUpAt: {
                    sort: "asc" as const,
                    nulls: "last" as const,
                  },
                },
              ]
            : []),
          { priority: "desc" },
          { dueAt: { sort: "asc", nulls: "last" } },
          { createdAt: "asc" },
        ],
        take: 20,
        skip: (query.page - 1) * 20,
      }),
      db.workOrder.count({ where }),
      db.workOrder.count({ where: { ...own, ...working } }),
      db.workOrder.count({ where: { ...own, ...working, dueAt: today } }),
      db.workOrder.count({
        where: { ...own, ...working, dueAt: { lt: today } },
      }),
      db.workOrder.count({ where: waitingForMe }),
      db.workOrder.count({ where: { ...own, ...pending } }),
      canReview(actor.user.role)
        ? db.workOrder.count({ where: reviewable })
        : db.workOrder.count({ where: { id: { in: [] } } }),
      db.toolIssue.findMany({
        where: { staffId: actor.userId, returnedAt: null },
        include: { tool: { select: { id: true, name: true, assetTag: true } } },
        orderBy: { issuedAt: "asc" },
        take: 5,
      }),
      db.toolIssue.count({
        where: { staffId: actor.userId, returnedAt: null },
      }),
      db.notification.count({
        where: { recipientId: actor.userId, readAt: null },
      }),
      db.maintenancePlan.findMany({
        where: { active: true, nextDueAt: { lte: today } },
        include: {
          workOrders: { where: working, select: { id: true, number: true } },
        },
        orderBy: { nextDueAt: "asc" },
        take: 5,
      }),
    ]);
    return {
      orders,
      total,
      page: query.page,
      limit: 20,
      today: today.toISOString().slice(0, 10),
      timeZone: this.auth.config.OPERATIONS_TIME_ZONE,
      stats: {
        active,
        dueToday,
        overdue,
        waiting,
        submitted,
        reviews,
        tools: toolCount,
        unread,
      },
      tools,
      plans,
    };
  }
  team() {
    return this.auth.db.user.findMany({
      where: { active: true },
      select: { ...person, role: true },
      orderBy: { username: "asc" },
      take: 500,
    });
  }
  async listWork(query: WorkQuery, actor: AuthSession) {
    const numberMatch = query.search?.match(/^(?:WO-)?(\d+)$/i);
    const where: Prisma.WorkOrderWhereInput = {
      ...(query.review
        ? {
            status: "COMPLETED",
            approvalRequired: true,
            closedAt: query.review === "PENDING" ? null : { not: null },
          }
        : {}),
      ...(query.sourceItemId ? { sourceItemId: query.sourceItemId } : {}),
      ...(query.planId ? { planId: query.planId } : {}),
      ...(query.assetId ? { assetId: query.assetId } : {}),
      AND: [
        ...(query.review ? [{ status: "COMPLETED" as const }] : []),
        ...(query.active || query.overdue
          ? [{ status: { in: [...activeStatuses] } }]
          : []),
        ...(query.overdue ? [{ dueAt: { lt: this.today } }] : []),
      ],
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.assignedTo
        ? {
            assignedToId:
              query.assignedTo === "me"
                ? actor.userId
                : query.assignedTo === "unassigned"
                  ? null
                  : query.assignedTo,
          }
        : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: "insensitive" } },
              { asset: { contains: query.search, mode: "insensitive" } },
              ...(numberMatch && Number(numberMatch[1]) <= 2147483647
                ? [{ number: Number(numberMatch[1]) }]
                : []),
            ],
          }
        : {}),
    };
    const [orders, total] = await this.auth.db.$transaction([
      this.auth.db.workOrder.findMany({
        where,
        include: summary,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.auth.db.workOrder.count({ where }),
    ]);
    return {
      orders,
      total,
      page: query.page,
      limit: query.limit,
      today: this.today.toISOString().slice(0, 10),
    };
  }
  async getWork(id: string) {
    const order = await this.auth.db.workOrder.findUnique({
      where: { id },
      include: {
        ...summary,
        sourceItem: {
          select: {
            id: true,
            label: true,
            result: true,
            note: true,
            reading: true,
            readingUnit: true,
            workOrder: { select: { id: true, number: true, title: true } },
          },
        },
        reviews: {
          orderBy: { createdAt: "asc" },
          include: { actor: { select: person } },
        },
        toolIssues: {
          include: {
            tool: { select: { id: true, assetTag: true, name: true } },
            staff: { select: person },
            issuedBy: { select: person },
            receivedBy: { select: person },
          },
          orderBy: { issuedAt: "desc" },
          take: 100,
        },
        items: {
          orderBy: { position: "asc" },
          include: {
            checkedBy: { select: person },
            followUps: {
              orderBy: { createdAt: "desc" },
              take: 10,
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
        },
        comments: {
          orderBy: { createdAt: "desc" },
          take: 100,
          include: { author: { select: person } },
        },
      },
    });
    if (!order) throw new AuthError(404, "work_order_not_found");
    return {
      ...order,
      comments: order.comments.reverse(),
      today: this.today.toISOString().slice(0, 10),
      timeZone: this.auth.config.OPERATIONS_TIME_ZONE,
    };
  }
  async createWork(actor: AuthSession, body: WorkBody, ip: string) {
    return this.auth.db.$transaction(async (tx) => {
      const fresh = await this.writeSession(tx, actor);
      const assignedToId = await this.assignee(
        tx,
        fresh,
        body.assignedToId,
        canCoordinate(fresh.user.role) ? null : fresh.userId,
      );
      const order = await tx.workOrder.create({
        data: {
          title: body.title,
          asset: body.asset,
          assetId: await this.validAsset(tx, body.assetId),
          approvalRequired: true,
          managerId: await this.manager(tx, fresh, body.managerId),
          description: body.description,
          priority: body.priority,
          dueAt: body.dueAt ? dateValue(body.dueAt) : null,
          assignedToId,
          createdById: fresh.userId,
          items: body.items
            ? {
                create: body.items.map((item, position) => ({
                  ...item,
                  position,
                })),
              }
            : undefined,
        },
        include: summary,
      });
      await this.log(
        tx,
        fresh,
        "work_order_created",
        "work_order",
        order.id,
        ip,
        order.title,
      );
      await notifyWork(
        tx,
        {
          whatsapp: this.auth.config.WHATSAPP_ENABLED,
          telegram: this.auth.config.TELEGRAM_ENABLED,
        },
        fresh.userId,
        order,
        "ASSIGNED",
        "New work order: " + order.title,
      );
      return order;
    });
  }
  async updateWork(
    actor: AuthSession,
    id: string,
    body: WorkUpdate,
    ip: string,
  ) {
    await this.auth.db.$transaction(async (tx) => {
      const fresh = await this.writeSession(tx, actor);
      await tx.$queryRaw`SELECT id FROM "WorkOrder" WHERE id = ${id}::uuid FOR UPDATE`;
      const order = await tx.workOrder.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!order) throw new AuthError(404, "work_order_not_found");
      const blockerOnly = Object.keys(body).every((key) =>
        [
          "waitingReason",
          "blockedReason",
          "blockedOwnerId",
          "blockedFollowUpAt",
          "expectedUpdatedAt",
        ].includes(key),
      );
      const followsBlocker =
        order.status === "WAITING" &&
        order.blockedOwnerId === fresh.userId &&
        blockerOnly;
      if (
        !canCoordinate(fresh.user.role) &&
        order.assignedToId !== fresh.userId &&
        !followsBlocker
      )
        throw new AuthError(403, "work_order_forbidden");
      if (terminal(order.status)) throw new AuthError(409, "work_order_closed");
      const {
        status,
        assignedToId,
        dueAt,
        assetId,
        managerId,
        waitingReason,
        blockedReason,
        blockedOwnerId,
        blockedFollowUpAt,
        expectedUpdatedAt,
        ...metadata
      } = body;
      if (
        expectedUpdatedAt &&
        expectedUpdatedAt !== order.updatedAt.toISOString()
      )
        throw new AuthError(409, "record_changed");
      if (
        status &&
        status !== "CANCELLED" &&
        fresh.user.role !== "ADMIN" &&
        order.assignedToId !== fresh.userId
      )
        throw new AuthError(403, "work_order_forbidden");
      const blockerChanged = [
        waitingReason,
        blockedReason,
        blockedOwnerId,
        blockedFollowUpAt,
      ].some((value) => value !== undefined);
      const recordingBlocker = status === "WAITING" || blockerChanged;
      if (recordingBlocker) {
        if ((status ?? order.status) !== "WAITING")
          throw new AuthError(400, "invalid_request");
        if (
          !waitingReason ||
          !blockedReason ||
          !blockedOwnerId ||
          !blockedFollowUpAt
        )
          throw new AuthError(400, "blocker_details_required");
        if (!expectedUpdatedAt)
          throw new AuthError(400, "record_version_required");
        if (dateValue(blockedFollowUpAt) < this.today)
          throw new AuthError(400, "blocker_follow_up_past");
        if (
          !canCoordinate(fresh.user.role) &&
          ![fresh.userId, order.managerId].includes(blockedOwnerId)
        )
          throw new AuthError(403, "blocker_owner_forbidden");
        if (
          !(await tx.user.findFirst({
            where: { id: blockedOwnerId, active: true },
          }))
        )
          throw new AuthError(400, "blocker_owner_unavailable");
      }
      if (
        !canCoordinate(fresh.user.role) &&
        (Object.keys(metadata).length ||
          assignedToId !== undefined ||
          dueAt !== undefined ||
          assetId !== undefined ||
          managerId !== undefined)
      )
        throw new AuthError(403, "coordination_required");
      if (status === "CANCELLED" && !canCoordinate(fresh.user.role))
        throw new AuthError(403, "coordination_required");
      const allowed: Record<string, string[]> = {
        OPEN: ["IN_PROGRESS", "CANCELLED"],
        IN_PROGRESS: ["WAITING", "COMPLETED", "CANCELLED"],
        WAITING: ["IN_PROGRESS", "CANCELLED"],
      };
      if (
        status &&
        status !== order.status &&
        !allowed[order.status]?.includes(status)
      )
        throw new AuthError(409, "invalid_status_transition");
      if (
        status === "COMPLETED" &&
        order.items.some((item) => item.required && !item.checked)
      )
        throw new AuthError(409, "checklist_incomplete");
      if (
        (assetId !== undefined && assetId !== order.assetId) ||
        (body.asset !== undefined && body.asset !== order.asset)
      ) {
        if (
          order.sourceItemId ||
          (await tx.workOrder.count({
            where: { sourceItem: { workOrderId: id } },
          }))
        )
          throw new AuthError(409, "linked_asset_immutable");
      }
      const data: Prisma.WorkOrderUpdateInput = {
        ...metadata,
        ...(status ? { status } : {}),
        ...(recordingBlocker
          ? {
              waitingReason,
              blockedReason,
              blockedFollowUpAt: dateValue(blockedFollowUpAt!),
              blockedOwner: { connect: { id: blockedOwnerId! } },
            }
          : status === "IN_PROGRESS" || status === "CANCELLED"
            ? {
                waitingReason: "",
                blockedReason: null,
                blockedFollowUpAt: null,
                blockedOwner: { disconnect: true },
              }
            : {}),
        ...(assetId !== undefined
          ? {
              assetRecord: assetId
                ? {
                    connect: {
                      id:
                        assetId === order.assetId
                          ? assetId
                          : (await this.validAsset(tx, assetId))!,
                    },
                  }
                : { disconnect: true },
            }
          : {}),
        ...(dueAt !== undefined
          ? { dueAt: dueAt ? dateValue(dueAt) : null }
          : {}),
      };
      if (managerId !== undefined) {
        const manager = await this.manager(tx, fresh, managerId);
        data.manager = manager
          ? { connect: { id: manager } }
          : { disconnect: true };
      }
      if (assignedToId !== undefined) {
        const assigned = await this.assignee(
          tx,
          fresh,
          assignedToId,
          order.assignedToId,
        );
        data.assignedTo = assigned
          ? { connect: { id: assigned } }
          : { disconnect: true };
      }
      if (status === "IN_PROGRESS" && !order.startedAt)
        data.startedAt = new Date();
      if (status === "CANCELLED") data.cancelledAt = new Date();
      if (status === "COMPLETED") {
        const photos = await tx.workPhoto.findMany({
          where: { workOrderId: id, removedAt: null },
          select: { id: true, caption: true, itemId: true, createdAt: true },
        });
        await tx.workPhoto.updateMany({
          where: { workOrderId: id, removedAt: null },
          data: { locked: true },
        });
        data.completedAt = new Date();
        data.submittedById = fresh.userId;
        if (!order.approvalRequired) data.closedAt = new Date();
        if (order.approvalRequired)
          await tx.workReview.create({
            data: {
              workOrderId: id,
              stage: "TECHNICIAN",
              round: order.reviewRound,
              snapshot: JSON.parse(
                JSON.stringify({
                  title: order.title,
                  asset: order.asset,
                  assetId: order.assetId,
                  description: order.description,
                  items: order.items,
                  photos,
                }),
              ),
              actorId: fresh.userId,
              note: "Confirmed work completed and checklist results recorded.",
            },
          });
        if (order.planId && !order.scheduleAdvancedAt) {
          await tx.$queryRaw`SELECT id FROM "MaintenancePlan" WHERE id = ${order.planId}::uuid FOR UPDATE`;
          const plan = await tx.maintenancePlan.findUniqueOrThrow({
            where: { id: order.planId },
          });
          data.scheduleAdvancedAt = new Date();
          const nextDueAt = new Date(this.today);
          nextDueAt.setUTCDate(nextDueAt.getUTCDate() + plan.intervalDays);
          await tx.maintenancePlan.update({
            where: { id: plan.id },
            data: { lastCompletedAt: new Date(), nextDueAt },
          });
        }
      }
      const saved = await tx.workOrder.update({ where: { id }, data });
      const changedStatus = status && status !== order.status;
      const changedRouting =
        saved.assignedToId !== order.assignedToId ||
        saved.managerId !== order.managerId;
      if (changedStatus || changedRouting || blockerChanged) {
        await notifyWork(
          tx,
          {
            whatsapp: this.auth.config.WHATSAPP_ENABLED,
            telegram: this.auth.config.TELEGRAM_ENABLED,
          },
          fresh.userId,
          saved,
          changedStatus
            ? "STATUS_CHANGED"
            : blockerChanged
              ? "BLOCKER_UPDATED"
              : "ASSIGNED",
          recordingBlocker
            ? `${saved.title}: blocked (${blockedReason!.toLowerCase()}). Follow up by ${blockedFollowUpAt}. ${waitingReason}`
            : changedStatus
              ? `${saved.title}: ${status!.toLowerCase().replace("_", " ")}`
              : `Assignment updated: ${saved.title}`,
          [
            ...new Set(
              [
                ...(changedRouting
                  ? [order.assignedToId, order.managerId]
                  : []),
                ...(recordingBlocker || order.status === "WAITING"
                  ? [saved.blockedOwnerId, order.blockedOwnerId]
                  : []),
              ].filter((id): id is string => !!id),
            ),
          ],
        );
      }
      await this.log(
        tx,
        fresh,
        status && status !== order.status
          ? "work_order_" + status.toLowerCase()
          : "work_order_updated",
        "work_order",
        id,
        ip,
        recordingBlocker || order.status === "WAITING"
          ? JSON.stringify({
              title: order.title,
              previous: {
                reason: order.blockedReason,
                note: order.waitingReason,
                ownerId: order.blockedOwnerId,
                followUpAt: order.blockedFollowUpAt,
              },
              current: {
                reason: saved.blockedReason,
                note: saved.waitingReason,
                ownerId: saved.blockedOwnerId,
                followUpAt: saved.blockedFollowUpAt,
              },
            })
          : order.title,
      );
    });
    return this.getWork(id);
  }
  async updateItem(
    actor: AuthSession,
    id: string,
    itemId: string,
    body: ItemUpdate,
    ip: string,
  ) {
    await this.auth.db.$transaction(async (tx) => {
      const fresh = await this.writeSession(tx, actor);
      await tx.$queryRaw`SELECT id FROM "WorkOrder" WHERE id = ${id}::uuid FOR UPDATE`;
      const order = await tx.workOrder.findUnique({ where: { id } });
      if (!order) throw new AuthError(404, "work_order_not_found");
      if (fresh.user.role !== "ADMIN" && order.assignedToId !== fresh.userId)
        throw new AuthError(403, "work_order_forbidden");
      if (order.status !== "IN_PROGRESS")
        throw new AuthError(409, "start_work_first");
      const item = await tx.workOrderItem.findFirst({
        where: { id: itemId, workOrderId: id },
      });
      if (!item) throw new AuthError(404, "checklist_item_not_found");
      const result =
        body.result !== undefined
          ? body.result
          : body.checked !== undefined
            ? body.checked
              ? "OK"
              : null
            : item.result;
      if (
        result !== "DEFECT" &&
        (await tx.workOrder.count({ where: { sourceItemId: itemId } }))
      )
        throw new AuthError(409, "defect_has_follow_up");
      const note = body.note ?? item.note;
      const reading = body.reading !== undefined ? body.reading : item.reading;
      if (reading !== null && !item.readingUnit)
        throw new AuthError(400, "reading_unit_required");
      if ((result === "DEFECT" || result === "NA") && !note.trim())
        throw new AuthError(400, "result_reason_required");
      if (result && result !== "NA" && item.readingUnit && reading === null)
        throw new AuthError(400, "reading_required");
      if (result === "DEFECT" && item.result !== "DEFECT")
        await notifyWork(
          tx,
          {
            whatsapp: this.auth.config.WHATSAPP_ENABLED,
            telegram: this.auth.config.TELEGRAM_ENABLED,
          },
          fresh.userId,
          order,
          "DEFECT_FOUND",
          `Defect found: ${item.label}`,
        );
      await tx.workOrderItem.update({
        where: { id: itemId },
        data: {
          note,
          result,
          reading,
          ...(body.actions !== undefined
            ? { actions: [...new Set(body.actions)] }
            : {}),
          checked: result !== null,
          checkedAt: result ? new Date() : null,
          checkedById: result ? fresh.userId : null,
        },
      });
      await this.log(
        tx,
        fresh,
        "work_order_checklist_updated",
        "work_order",
        id,
        ip,
        item.label,
      );
    });
    return this.getWork(id);
  }
  async comment(actor: AuthSession, id: string, body: string, ip: string) {
    await this.auth.db.$transaction(async (tx) => {
      const fresh = await this.writeSession(tx, actor);
      const order = await tx.workOrder.findUnique({ where: { id } });
      if (!order) throw new AuthError(404, "work_order_not_found");
      if (
        !canCoordinate(fresh.user.role) &&
        order.assignedToId !== fresh.userId
      )
        throw new AuthError(403, "work_order_forbidden");
      await tx.workOrderComment.create({
        data: { workOrderId: id, authorId: fresh.userId, body },
      });
      await this.log(
        tx,
        fresh,
        "work_order_note_added",
        "work_order",
        id,
        ip,
        order.title,
      );
    });
    return this.getWork(id);
  }
  listPlans() {
    return this.auth.db.maintenancePlan.findMany({
      include: {
        items: { orderBy: { position: "asc" } },
        workOrders: {
          where: { status: { in: [...activeStatuses] } },
          select: { id: true, number: true },
        },
        _count: { select: { workOrders: true } },
      },
      orderBy: [{ active: "desc" }, { nextDueAt: "asc" }],
      take: 500,
    });
  }
  async createPlan(actor: AuthSession, body: PlanBody, ip: string) {
    return this.auth.db.$transaction(async (tx) => {
      const fresh = await this.writeSession(tx, actor);
      if (!canCoordinate(fresh.user.role))
        throw new AuthError(403, "coordination_required");
      const { items, nextDueAt, assetId, managerId, ...rest } = body;
      const plan = await tx.maintenancePlan.create({
        data: {
          ...rest,
          managerId: await this.manager(tx, fresh, managerId),
          assetId: await this.validAsset(tx, assetId),
          nextDueAt: dateValue(nextDueAt),
          items: {
            create: items.map((item, position) => ({ ...item, position })),
          },
        },
        include: { items: { orderBy: { position: "asc" } } },
      });
      await this.log(
        tx,
        fresh,
        "maintenance_plan_created",
        "maintenance_plan",
        plan.id,
        ip,
        plan.title,
      );
      return plan;
    });
  }
  async updatePlan(
    actor: AuthSession,
    id: string,
    body: PlanUpdate,
    ip: string,
  ) {
    return this.auth.db.$transaction(async (tx) => {
      const fresh = await this.writeSession(tx, actor);
      if (!canCoordinate(fresh.user.role))
        throw new AuthError(403, "coordination_required");
      await tx.$queryRaw`SELECT id FROM "MaintenancePlan" WHERE id = ${id}::uuid FOR UPDATE`;
      const existing = await tx.maintenancePlan.findUnique({ where: { id } });
      if (!existing) throw new AuthError(404, "maintenance_plan_not_found");
      if (
        body.expectedUpdatedAt &&
        body.expectedUpdatedAt !== existing.updatedAt.toISOString()
      )
        throw new AuthError(409, "record_changed");
      const {
        items,
        nextDueAt,
        assetId,
        managerId,
        expectedUpdatedAt: _version,
        ...rest
      } = body;
      if (items) await tx.maintenanceItem.deleteMany({ where: { planId: id } });
      const plan = await tx.maintenancePlan.update({
        where: { id },
        data: {
          ...rest,
          ...(managerId !== undefined
            ? { managerId: await this.manager(tx, fresh, managerId) }
            : {}),
          ...(assetId !== undefined
            ? {
                assetId:
                  assetId === existing.assetId
                    ? assetId
                    : await this.validAsset(tx, assetId),
              }
            : {}),
          ...(nextDueAt ? { nextDueAt: dateValue(nextDueAt) } : {}),
          ...(items
            ? {
                items: {
                  create: items.map((item, position) => ({
                    ...item,
                    position,
                  })),
                },
              }
            : {}),
        },
        include: { items: { orderBy: { position: "asc" } } },
      });
      await this.log(
        tx,
        fresh,
        "maintenance_plan_updated",
        "maintenance_plan",
        id,
        ip,
        plan.title,
      );
      return plan;
    });
  }
  async startPlan(
    actor: AuthSession,
    id: string,
    assignedToId: string | null | undefined,
    ip: string,
  ) {
    return this.auth.db.$transaction(async (tx) => {
      const fresh = await this.writeSession(tx, actor);
      await tx.$queryRaw`SELECT id FROM "MaintenancePlan" WHERE id = ${id}::uuid FOR UPDATE`;
      const plan = await tx.maintenancePlan.findUnique({
        where: { id },
        include: {
          items: { orderBy: { position: "asc" } },
          workOrders: {
            where: { status: { in: [...activeStatuses] } },
            select: { id: true },
          },
        },
      });
      if (!plan) throw new AuthError(404, "maintenance_plan_not_found");
      if (!plan.active) throw new AuthError(409, "maintenance_plan_paused");
      if (plan.workOrders.length)
        throw new AuthError(409, "maintenance_already_active");
      const assigned = await this.assignee(
        tx,
        fresh,
        assignedToId,
        fresh.userId,
      );
      const order = await tx.workOrder.create({
        data: {
          title: plan.title,
          asset: plan.asset,
          managerId: plan.managerId,
          assetId: await this.validAsset(tx, plan.assetId),
          approvalRequired: true,
          description: plan.description,
          priority: "NORMAL",
          dueAt: plan.nextDueAt,
          planId: plan.id,
          assignedToId: assigned,
          createdById: fresh.userId,
          items: {
            create: plan.items.map(
              ({ label, required, position, readingUnit, section }) => ({
                label,
                readingUnit,
                section,
                required,
                position,
              }),
            ),
          },
        },
        include: summary,
      });
      await this.log(
        tx,
        fresh,
        "work_order_created",
        "work_order",
        order.id,
        ip,
        order.title,
      );
      await notifyWork(
        tx,
        {
          whatsapp: this.auth.config.WHATSAPP_ENABLED,
          telegram: this.auth.config.TELEGRAM_ENABLED,
        },
        fresh.userId,
        order,
        "ASSIGNED",
        "Maintenance assigned: " + order.title,
      );
      return order;
    });
  }
}
