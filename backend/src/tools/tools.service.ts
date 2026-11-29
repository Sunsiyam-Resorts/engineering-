import type { Prisma } from "../generated/prisma/client.js";
import type { AuthService } from "../auth/auth.service.js";
import type { AuthSession } from "../sessions/session.service.js";
import { AuthError } from "../auth/errors.js";
import { EngineeringService } from "../engineering/engineering.service.js";
import { dateValue } from "../engineering/engineering.schemas.js";
import type {
  ToolBody,
  ToolUpdate,
  IssueBody,
  ReturnBody,
  ToolsQuery,
  PageQuery,
} from "./tools.schemas.js";
const person = { id: true, username: true } as const;
const issuePeople = {
  workOrder: { select: { id: true, number: true, title: true } },
  staff: { select: person },
  issuedBy: { select: person },
  receivedBy: { select: person },
} as const;
const currentIssue = {
  issues: { where: { returnedAt: null }, include: issuePeople, take: 1 },
} as const;
const available = {
  serviceStatus: "ACTIVE",
  issues: { none: { returnedAt: null } },
} satisfies Prisma.ToolWhereInput;
export class ToolsService {
  private engineering: EngineeringService;
  constructor(private auth: AuthService) {
    this.engineering = new EngineeringService(auth);
  }
  async admin(tx: Prisma.TransactionClient, actor: AuthSession) {
    const fresh = await this.engineering.writeSession(tx, actor);
    if (fresh.user.role !== "ADMIN")
      throw new AuthError(403, "administrator_required");
    return fresh;
  }
  async list(query: ToolsQuery, actor: AuthSession) {
    const today = this.engineering.today;
    const status: Prisma.ToolWhereInput =
      query.status === "AVAILABLE"
        ? available
        : query.status === "ISSUED"
          ? { issues: { some: { returnedAt: null } } }
          : query.status === "OVERDUE"
            ? {
                issues: {
                  some: { returnedAt: null, expectedReturnAt: { lt: today } },
                },
              }
            : query.status
              ? { serviceStatus: query.status as "MAINTENANCE" | "RETIRED" }
              : {};
    const where: Prisma.ToolWhereInput = {
      AND: [
        status,
        ...(query.issuedTo
          ? [
              {
                issues: {
                  some: {
                    returnedAt: null,
                    staffId:
                      query.issuedTo === "me" ? actor.userId : query.issuedTo,
                  },
                },
              },
            ]
          : []),
        ...(query.search
          ? [
              {
                OR: ["name", "assetTag", "category", "serialNumber"].map(
                  (key) => ({
                    [key]: { contains: query.search, mode: "insensitive" },
                  }),
                ),
              },
            ]
          : []),
      ],
    };
    const [
      tools,
      total,
      registered,
      availableCount,
      issued,
      overdue,
      maintenance,
      retired,
    ] = await this.auth.db.$transaction(
      [
        this.auth.db.tool.findMany({
          where,
          include: currentIssue,
          orderBy: { assetTag: "asc" },
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        }),
        this.auth.db.tool.count({ where }),
        this.auth.db.tool.count(),
        this.auth.db.tool.count({ where: available }),
        this.auth.db.tool.count({
          where: { issues: { some: { returnedAt: null } } },
        }),
        this.auth.db.tool.count({
          where: {
            issues: {
              some: { returnedAt: null, expectedReturnAt: { lt: today } },
            },
          },
        }),
        this.auth.db.tool.count({ where: { serviceStatus: "MAINTENANCE" } }),
        this.auth.db.tool.count({ where: { serviceStatus: "RETIRED" } }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return {
      tools: tools.map(({ issues, ...tool }) => ({
        ...tool,
        currentIssue: issues[0] ?? null,
      })),
      total,
      page: query.page,
      limit: query.limit,
      stats: {
        total: registered,
        available: availableCount,
        issued,
        overdue,
        maintenance,
        retired,
      },
      today: today.toISOString().slice(0, 10),
      timeZone: this.auth.config.OPERATIONS_TIME_ZONE,
    };
  }
  async detail(id: string, query: PageQuery) {
    return this.auth.db.$transaction(
      async (tx) => {
        const tool = await tx.tool.findUnique({
          where: { id },
          include: currentIssue,
        });
        if (!tool) throw new AuthError(404, "tool_not_found");
        const [issues, total] = await Promise.all([
          tx.toolIssue.findMany({
            where: { toolId: id },
            include: issuePeople,
            orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
            skip: (query.page - 1) * query.limit,
            take: query.limit,
          }),
          tx.toolIssue.count({ where: { toolId: id } }),
        ]);
        const { issues: activeIssues, ...fields } = tool;
        return {
          tool: { ...fields, currentIssue: activeIssues[0] ?? null },
          issues,
          total,
          page: query.page,
          limit: query.limit,
          today: this.engineering.today.toISOString().slice(0, 10),
          timeZone: this.auth.config.OPERATIONS_TIME_ZONE,
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async create(actor: AuthSession, body: ToolBody, ip: string) {
    try {
      return await this.auth.db.$transaction(async (tx) => {
        const fresh = await this.admin(tx, actor);
        const tool = await tx.tool.create({ data: body });
        await this.engineering.log(
          tx,
          fresh,
          "tool_registered",
          "tool",
          tool.id,
          ip,
          `${tool.assetTag}: ${tool.name}`,
        );
        return tool;
      });
    } catch (error) {
      if ((error as { code?: string }).code === "P2002")
        throw new AuthError(409, "tool_tag_exists");
      throw error;
    }
  }
  async update(actor: AuthSession, id: string, body: ToolUpdate, ip: string) {
    return this.auth.db.$transaction(async (tx) => {
      const fresh = await this.admin(tx, actor);
      await tx.$queryRaw`SELECT id FROM "Tool" WHERE id = ${id}::uuid FOR UPDATE`;
      const tool = await tx.tool.findUnique({
        where: { id },
        include: currentIssue,
      });
      if (!tool) throw new AuthError(404, "tool_not_found");
      if (tool.updatedAt.toISOString() !== body.expectedUpdatedAt)
        throw new AuthError(409, "tool_record_changed");
      if (
        tool.issues.length &&
        body.serviceStatus &&
        body.serviceStatus !== "ACTIVE"
      )
        throw new AuthError(409, "tool_still_issued");
      const { expectedUpdatedAt: _version, ...data } = body;
      const updated = await tx.tool.update({ where: { id }, data });
      await this.engineering.log(
        tx,
        fresh,
        "tool_updated",
        "tool",
        id,
        ip,
        `${updated.assetTag}: ${updated.name}`,
      );
      return updated;
    });
  }
  async issue(actor: AuthSession, id: string, body: IssueBody, ip: string) {
    return this.auth.db.$transaction(async (tx) => {
      const fresh = await this.admin(tx, actor);
      await tx.$queryRaw`SELECT id FROM "Tool" WHERE id = ${id}::uuid FOR UPDATE`;
      const tool = await tx.tool.findUnique({
        where: { id },
        include: currentIssue,
      });
      if (!tool) throw new AuthError(404, "tool_not_found");
      if (tool.serviceStatus !== "ACTIVE")
        throw new AuthError(409, "tool_unavailable");
      if (tool.issues.length) throw new AuthError(409, "tool_already_issued");
      const staff = await tx.user.findFirst({
        where: { id: body.staffId, active: true },
        select: person,
      });
      if (!staff) throw new AuthError(400, "assignee_not_found");
      if (body.workOrderId) {
        await tx.$queryRaw`SELECT id FROM "WorkOrder" WHERE id=${body.workOrderId}::uuid FOR UPDATE`;
        const job = await tx.workOrder.findUnique({
          where: { id: body.workOrderId },
        });
        if (!job) throw new AuthError(404, "work_order_not_found");
        if (!["OPEN", "IN_PROGRESS", "WAITING"].includes(job.status))
          throw new AuthError(409, "work_order_closed");
        if (job.assignedToId !== body.staffId)
          throw new AuthError(409, "tool_job_assignee_mismatch");
      }
      const due = body.expectedReturnAt
        ? dateValue(body.expectedReturnAt)
        : null;
      if (due && due < this.engineering.today)
        throw new AuthError(400, "tool_return_date_in_past");
      const issue = await tx.toolIssue.create({
        data: {
          toolId: id,
          workOrderId: body.workOrderId ?? null,
          staffId: staff.id,
          issuedById: fresh.userId,
          expectedReturnAt: due,
          issueNote: body.issueNote,
        },
        include: issuePeople,
      });
      await tx.tool.update({ where: { id }, data: { updatedAt: new Date() } });
      await this.engineering.log(
        tx,
        fresh,
        "tool_issued",
        "tool",
        id,
        ip,
        `${tool.assetTag}: ${tool.name} · ${staff.username}`,
      );
      return issue;
    });
  }
  async receive(
    actor: AuthSession,
    id: string,
    issueId: string,
    body: ReturnBody,
    ip: string,
  ) {
    return this.auth.db.$transaction(async (tx) => {
      const fresh = await this.admin(tx, actor);
      await tx.$queryRaw`SELECT id FROM "Tool" WHERE id = ${id}::uuid FOR UPDATE`;
      const tool = await tx.tool.findUnique({ where: { id } });
      if (!tool) throw new AuthError(404, "tool_not_found");
      const issue = await tx.toolIssue.findFirst({
        where: { id: issueId, toolId: id },
      });
      if (!issue) throw new AuthError(404, "tool_issue_not_found");
      if (issue.returnedAt) throw new AuthError(409, "tool_already_returned");
      const returned = await tx.toolIssue.update({
        where: { id: issueId },
        data: {
          returnedAt: new Date(),
          receivedById: fresh.userId,
          returnCondition: body.condition,
          returnNote: body.returnNote,
        },
        include: issuePeople,
      });
      await tx.tool.update({
        where: { id },
        data: {
          updatedAt: new Date(),
          ...(body.condition === "DAMAGED" && tool.serviceStatus !== "RETIRED"
            ? { serviceStatus: "MAINTENANCE" as const }
            : {}),
        },
      });
      await this.engineering.log(
        tx,
        fresh,
        "tool_returned",
        "tool",
        id,
        ip,
        `${tool.assetTag}: ${tool.name} · ${returned.staff.username}`,
      );
      return returned;
    });
  }
}
