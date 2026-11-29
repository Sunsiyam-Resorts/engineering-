import type { AuthService, AuditContext } from "../auth/auth.service.js";
import type { AuthSession } from "../sessions/session.service.js";
import { AuthError } from "../auth/errors.js";
export class CredentialsService {
  constructor(private auth: AuthService) {}
  async list(actor: AuthSession) {
    return this.auth.db.credential.findMany({
      where: actor.bootstrap ? { userId: actor.userId } : {},
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        label: true,
        kind: true,
        createdAt: true,
        revokedAt: true,
        lastUsedAt: true,
        userId: true,
        user: { select: { username: true } },
      },
    });
  }
  async revoke(actor: AuthSession, id: string, ctx: AuditContext) {
    if (actor.bootstrap) throw new AuthError(403, "complete_setup_first");
    await this.auth.db.$transaction(async (tx) => {
      await this.auth.adminInTransaction(tx, actor);
      await tx.$queryRaw`SELECT id FROM "Credential" WHERE id = ${id} FOR UPDATE`;
      const card = await tx.credential.findUnique({ where: { id } });
      if (!card) throw new AuthError(404, "credential_not_found");
      if (!card.revokedAt) {
        await tx.credential.update({
          where: { id },
          data: { revokedAt: new Date() },
        });
        await tx.session.deleteMany({ where: { credentialId: id } });
        await tx.auditLog.create({
          data: {
            event: "card_revoked",
            actorId: actor.userId,
            targetUserId: card.userId,
            credentialId: id,
            ip: ctx.ip,
          },
        });
      }
    });
  }
}
