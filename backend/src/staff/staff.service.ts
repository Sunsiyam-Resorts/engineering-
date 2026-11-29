import { cardNumberLoginEnabled } from "../config.js";
import type { AuthService } from "../auth/auth.service.js";
import type { AuthSession } from "../sessions/session.service.js";
import {
  EngineeringService,
  activeStatuses,
} from "../engineering/engineering.service.js";
import { AuthError } from "../auth/errors.js";
import { opaqueToken } from "../auth/challenges.js";
import type { Prisma } from "../generated/prisma/client.js";
import type { StaffCreate, StaffUpdate, staffQuery } from "./staff.schemas.js";
import type { z } from "zod";
const fields = {
  id: true,
  username: true,
  fullName: true,
  staffNumber: true,
  jobTitle: true,
  department: true,
  email: true,
  role: true,
  active: true,
  createdAt: true,
  updatedAt: true,
} as const;
const counts = {
  credentials: { where: { revokedAt: null } },
  assignedWorkOrders: { where: { status: { in: [...activeStatuses] } } },
  toolHoldings: { where: { returnedAt: null } },
} satisfies Prisma.UserCountOutputTypeSelect;
export class StaffService {
  private engineering: EngineeringService;
  constructor(private auth: AuthService) {
    this.engineering = new EngineeringService(auth);
  }
  async list(query: z.output<typeof staffQuery>) {
    const where: Prisma.UserWhereInput = {
      ...(query.status !== "ALL" ? { active: query.status === "ACTIVE" } : {}),
      ...(query.role ? { role: query.role } : {}),
      ...(query.search
        ? {
            OR: [
              "username",
              "fullName",
              "staffNumber",
              "jobTitle",
              "department",
              "email",
            ].map((field) => ({
              [field]: { contains: query.search, mode: "insensitive" },
            })),
          }
        : {}),
    };
    const [users, total, active, inactive, admins] =
      await this.auth.db.$transaction(
        [
          this.auth.db.user.findMany({
            where,
            select: { ...fields, _count: { select: counts } },
            orderBy: [{ fullName: "asc" }, { username: "asc" }],
            skip: (query.page - 1) * 20,
            take: 20,
          }),
          this.auth.db.user.count({ where }),
          this.auth.db.user.count({ where: { active: true } }),
          this.auth.db.user.count({ where: { active: false } }),
          this.auth.db.user.count({ where: { active: true, role: "ADMIN" } }),
        ],
        { isolationLevel: "RepeatableRead" },
      );
    return {
      users,
      total,
      page: query.page,
      limit: 20,
      stats: { active, inactive, admins },
    };
  }
  async detail(id: string) {
    return this.auth.db.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({
          where: { id },
          select: {
            ...fields,
            sessionsRevokedAt: true,
            _count: {
              select: {
                ...counts,
                managedWorkOrders: {
                  where: { closedAt: null, status: { not: "CANCELLED" } },
                },
                managedPlans: { where: { active: true } },
              },
            },
            credentials: {
              select: {
                id: true,
                label: true,
                kind: true,
                createdAt: true,
                lastUsedAt: true,
                revokedAt: true,
              },
              orderBy: { createdAt: "desc" },
              take: 100,
            },
            assignedWorkOrders: {
              where: { status: { in: [...activeStatuses] } },
              select: { id: true, number: true, title: true, status: true },
              orderBy: { createdAt: "desc" },
              take: 10,
            },
            toolHoldings: {
              where: { returnedAt: null },
              select: {
                id: true,
                tool: { select: { id: true, assetTag: true, name: true } },
                issuedAt: true,
                expectedReturnAt: true,
              },
              orderBy: { issuedAt: "desc" },
              take: 10,
            },
          },
        });
        if (!user) throw new AuthError(404, "staff_not_found");
        const { sessionsRevokedAt, ...safe } = user;
        const activeSessions = await tx.session.count({
          where: {
            userId: id,
            bootstrap: false,
            expiresAt: { gt: new Date() },
            ...(sessionsRevokedAt
              ? { createdAt: { gt: sessionsRevokedAt } }
              : {}),
            credential: {
              revokedAt: null,
              kind: {
                in: cardNumberLoginEnabled(this.auth.config)
                  ? ["WEBAUTHN", "CARD_NUMBER_TEST"]
                  : ["WEBAUTHN"],
              },
            },
          },
        });
        return {
          ...safe,
          activeSessions: user.active ? activeSessions : 0,
          timeZone: this.auth.config.OPERATIONS_TIME_ZONE,
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  private async administrator(
    tx: Prisma.TransactionClient,
    actor: AuthSession,
  ) {
    // Serialize access changes before locking actor authority. No session-row deletion is needed.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('staff-access-management',0))::text`;
    const fresh = await this.engineering.writeSession(tx, actor);
    if (fresh.user.role !== "ADMIN")
      throw new AuthError(403, "administrator_required");
    return fresh;
  }
  async create(actor: AuthSession, body: StaffCreate, ip: string) {
    return this.auth.db.$transaction(async (tx) => {
      const fresh = await this.administrator(tx, actor);
      if (await tx.user.findUnique({ where: { username: body.username } }))
        throw new AuthError(409, "username_taken");
      if (
        body.staffNumber &&
        (await tx.user.findUnique({ where: { staffNumber: body.staffNumber } }))
      )
        throw new AuthError(409, "staff_number_taken");
      const user = await tx.user.create({
        data: { ...body, webauthnHandle: opaqueToken() },
        select: fields,
      });
      await this.engineering.log(
        tx,
        fresh,
        "staff_created",
        "staff",
        user.id,
        ip,
        body.role,
      );
      return user;
    });
  }
  async update(actor: AuthSession, id: string, body: StaffUpdate, ip: string) {
    return this.auth.db.$transaction(async (tx) => {
      const fresh = await this.administrator(tx, actor);
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${id}::uuid FOR NO KEY UPDATE`;
      const existing = await tx.user.findUnique({ where: { id } });
      if (!existing) throw new AuthError(404, "staff_not_found");
      if (existing.updatedAt.toISOString() !== body.expectedUpdatedAt)
        throw new AuthError(409, "record_changed");
      if (id === fresh.userId && (!body.active || body.role !== "ADMIN"))
        throw new AuthError(409, "self_access_change_forbidden");
      if (
        existing.active &&
        existing.role === "ADMIN" &&
        (!body.active || body.role !== "ADMIN") &&
        (await tx.user.count({ where: { active: true, role: "ADMIN" } })) <= 1
      )
        throw new AuthError(409, "last_administrator");
      if (
        body.staffNumber &&
        (await tx.user.findFirst({
          where: { staffNumber: body.staffNumber, id: { not: id } },
        }))
      )
        throw new AuthError(409, "staff_number_taken");
      const { expectedUpdatedAt: _, ...data } = body;
      const accessChanged =
        existing.role !== body.role || existing.active !== body.active;
      const user = await tx.user.update({
        where: { id },
        data: {
          ...data,
          ...(accessChanged ? { sessionsRevokedAt: new Date() } : {}),
        },
        select: fields,
      });
      if (!body.active)
        await tx.telegramDelivery.updateMany({
          where: { notification: { recipientId: id }, status: "QUEUED" },
          data: { status: "SKIPPED", lastErrorCode: "RECIPIENT_INACTIVE" },
        });
      if (!body.active)
        await tx.whatsAppDelivery.updateMany({
          where: { notification: { recipientId: id }, status: "QUEUED" },
          data: { status: "SKIPPED", lastErrorCode: "RECIPIENT_INACTIVE" },
        });
      await this.engineering.log(
        tx,
        fresh,
        "staff_updated",
        "staff",
        id,
        ip,
        accessChanged
          ? `access:${existing.role}/${existing.active} -> ${body.role}/${body.active}`
          : "profile",
      );
      return user;
    });
  }
  async endSessions(
    actor: AuthSession,
    id: string,
    expectedUpdatedAt: string,
    ip: string,
  ) {
    await this.auth.db.$transaction(async (tx) => {
      const fresh = await this.administrator(tx, actor);
      await tx.$queryRaw`SELECT id FROM "User" WHERE id=${id}::uuid FOR NO KEY UPDATE`;
      const user = await tx.user.findUnique({ where: { id } });
      if (!user) throw new AuthError(404, "staff_not_found");
      if (user.updatedAt.toISOString() !== expectedUpdatedAt)
        throw new AuthError(409, "record_changed");
      await tx.user.update({
        where: { id },
        data: { sessionsRevokedAt: new Date() },
      });
      await this.engineering.log(
        tx,
        fresh,
        "staff_sessions_ended",
        "staff",
        id,
        ip,
      );
    });
    return { ended: true };
  }
}
