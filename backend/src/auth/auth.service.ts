import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
} from "@simplewebauthn/server";
import type { Prisma } from "../generated/prisma/client.js";
import type { Config } from "../config.js";
import type { Database } from "../database/client.js";
import type { AuthSession } from "../sessions/session.service.js";
import { Sessions, hashToken } from "../sessions/session.service.js";
import { Challenges, type TemporaryStore } from "./challenges.js";
import { AuthError } from "./errors.js";
export type AuditContext = { ip: string };
export class AuthService {
  challenges: Challenges;
  sessions: Sessions;
  constructor(
    public db: Database,
    public store: TemporaryStore,
    public config: Config,
  ) {
    this.challenges = new Challenges(store, config.CHALLENGE_TTL_SECONDS);
    this.sessions = new Sessions(db, config);
  }
  async audit(
    event: string,
    ctx: AuditContext,
    actorId?: string,
    reason?: string,
  ) {
    await this.db.auditLog.create({
      data: { event, ip: ctx.ip, actorId, reason },
    });
  }
  async adminInTransaction(tx: Prisma.TransactionClient, actor: AuthSession) {
    // Serialize authorization against logout, card revocation, and account changes.
    await tx.$queryRaw`SELECT "tokenHash" FROM "Session" WHERE "tokenHash" = ${actor.tokenHash} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${actor.userId}::uuid FOR UPDATE`;
    if (actor.credentialId)
      await tx.$queryRaw`SELECT id FROM "Credential" WHERE id = ${actor.credentialId} FOR UPDATE`;
    const session = await tx.session.findUnique({
      where: { tokenHash: actor.tokenHash },
      include: { user: true, credential: true },
    });
    if (
      !session ||
      session.expiresAt <= new Date() ||
      !session.user.active ||
      (session.user.sessionsRevokedAt !== null &&
        session.createdAt <= session.user.sessionsRevokedAt) ||
      session.user.role !== "ADMIN" ||
      (!session.bootstrap &&
        (!session.credential || session.credential.revokedAt))
    )
      throw new AuthError(403, "administrator_required");
  }
  async registerOptions(actor: AuthSession, userId: string, label: string) {
    if (actor.bootstrap && actor.userId !== userId)
      throw new AuthError(403, "bootstrap_self_only");
    const user = await this.db.user.findUnique({
      where: { id: userId },
      include: { credentials: true },
    });
    if (!user?.active) throw new AuthError(404, "user_not_found");
    // Explicit policy permits resident credential discovery without requesting a PIN.
    const extensions = {
      credProps: true,
      credentialProtectionPolicy: "userVerificationOptional",
      enforceCredentialProtectionPolicy: true,
    };
    const options = await generateRegistrationOptions({
      rpName: this.config.RP_NAME,
      rpID: this.config.RP_ID,
      userID: new Uint8Array(Buffer.from(user.webauthnHandle, "base64url")),
      userName: user.username,
      userDisplayName: user.username,
      attestationType: "none",
      preferredAuthenticatorType: "securityKey",
      supportedAlgorithmIDs: [-7, -257],
      authenticatorSelection: {
        authenticatorAttachment: "cross-platform",
        residentKey: "required",
        requireResidentKey: true,
        userVerification: "discouraged",
      },
      extensions,
      excludeCredentials: user.credentials
        .filter((c) => c.kind === "WEBAUTHN")
        .map((c) => ({ id: c.id })),
      timeout: this.config.CHALLENGE_TTL_SECONDS * 1000,
    });
    const ceremonyId = await this.challenges.issue({
      kind: "register",
      challenge: options.challenge,
      sessionHash: actor.tokenHash,
      userId,
      label,
    });
    return { options, ceremonyId };
  }
  async registerVerify(
    actor: AuthSession,
    ceremonyId: string | undefined,
    response: RegistrationResponseJSON,
    ctx: AuditContext,
  ) {
    const pending = await this.challenges.consume(ceremonyId);
    if (
      !pending ||
      pending.kind !== "register" ||
      pending.sessionHash !== actor.tokenHash ||
      !pending.userId ||
      !pending.label
    )
      throw new AuthError(400, "challenge_invalid_or_expired");
    if (actor.bootstrap && pending.userId !== actor.userId)
      throw new AuthError(403, "bootstrap_self_only");
    const result = await verifyRegistrationResponse({
      response,
      expectedChallenge: pending.challenge,
      expectedOrigin: this.config.APP_ORIGIN,
      expectedRPID: this.config.RP_ID,
      requireUserVerification: false,
      requireUserPresence: true,
      supportedAlgorithmIDs: [-7, -257],
    });
    if (!result.verified || !result.registrationInfo)
      throw new AuthError(401, "registration_failed");
    const info = result.registrationInfo;
    const protection = (
      info.authenticatorExtensionResults as
        | { credProtect?: unknown }
        | undefined
    )?.credProtect;
    if (protection !== undefined && protection !== 1)
      throw new AuthError(400, "external_discoverable_card_required");
    if (
      info.credentialDeviceType !== "singleDevice" ||
      info.credentialBackedUp ||
      response.authenticatorAttachment === "platform" ||
      response.clientExtensionResults.credProps?.rk === false
    )
      throw new AuthError(400, "external_discoverable_card_required");
    const replacement = actor.bootstrap
      ? this.sessions.fresh(actor.userId, info.credential.id)
      : null;
    await this.db.$transaction(async (tx) => {
      await this.adminInTransaction(tx, actor);
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${pending.userId}::uuid FOR UPDATE`;
      const target = await tx.user.findUnique({
        where: { id: pending.userId! },
      });
      if (!target?.active) throw new AuthError(404, "user_not_found");
      await tx.credential.create({
        data: {
          id: info.credential.id,
          userId: target.id,
          label: pending.label!,
          publicKey: new Uint8Array(info.credential.publicKey),
          counter: BigInt(info.credential.counter),
          transports: info.credential.transports ?? [],
          deviceType: info.credentialDeviceType,
          backedUp: info.credentialBackedUp,
        },
      });
      if (replacement) {
        await tx.session.delete({ where: { tokenHash: actor.tokenHash } });
        await tx.session.create({ data: replacement.data });
      }
      await tx.auditLog.create({
        data: {
          event: "card_registered",
          actorId: actor.userId,
          targetUserId: target.id,
          credentialId: info.credential.id,
          ip: ctx.ip,
        },
      });
    });
    return replacement?.token;
  }
  async loginOptions() {
    const options = await generateAuthenticationOptions({
      rpID: this.config.RP_ID,
      userVerification: "discouraged",
      timeout: this.config.CHALLENGE_TTL_SECONDS * 1000,
    });
    // No allowCredentials: the authenticator selects a resident credential without a username.
    const ceremonyId = await this.challenges.issue({
      kind: "login",
      challenge: options.challenge,
    });
    return { options, ceremonyId };
  }
  async loginVerify(
    ceremonyId: string | undefined,
    response: AuthenticationResponseJSON,
    oldToken: string | undefined,
    ctx: AuditContext,
  ) {
    const pending = await this.challenges.consume(ceremonyId);
    if (!pending || pending.kind !== "login")
      throw new AuthError(400, "challenge_invalid_or_expired");
    return this.db.$transaction(async (tx) => {
      // Lock through verification and session creation; revocation cannot race a login.
      await tx.$queryRaw`SELECT id FROM "Credential" WHERE id = ${response.id} FOR UPDATE`;
      const card = await tx.credential.findUnique({
        where: { id: response.id },
        include: { user: true },
      });
      if (
        !card ||
        card.kind !== "WEBAUTHN" ||
        card.revokedAt ||
        !card.user.active ||
        response.response.userHandle !== card.user.webauthnHandle
      )
        throw new AuthError(401, "authentication_failed");
      const verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: pending.challenge,
        expectedOrigin: this.config.APP_ORIGIN,
        expectedRPID: this.config.RP_ID,
        requireUserVerification: false,
        credential: {
          id: card.id,
          publicKey: new Uint8Array(card.publicKey),
          counter: Number(card.counter),
          transports: card.transports as NonNullable<
            Parameters<
              typeof generateRegistrationOptions
            >[0]["excludeCredentials"]
          >[number]["transports"],
        },
      });
      if (
        !verification.verified ||
        verification.authenticationInfo.credentialBackedUp ||
        verification.authenticationInfo.credentialDeviceType !== "singleDevice"
      )
        throw new AuthError(401, "authentication_failed");
      await tx.credential.update({
        where: { id: card.id },
        data: {
          counter: BigInt(verification.authenticationInfo.newCounter),
          lastUsedAt: new Date(),
        },
      });
      const session = this.sessions.fresh(card.userId, card.id);
      if (oldToken)
        await tx.session.deleteMany({
          where: { tokenHash: hashToken(oldToken) },
        });
      await tx.session.create({ data: session.data });
      await tx.auditLog.create({
        data: {
          event: "login_succeeded",
          actorId: card.userId,
          credentialId: card.id,
          ip: ctx.ip,
        },
      });
      return session.token;
    });
  }
  async bootstrap(ticket: string, ctx: AuditContext) {
    const userId = await this.store.take("bootstrap:" + hashToken(ticket));
    if (!userId) throw new AuthError(401, "setup_ticket_invalid");
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId}::uuid FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user?.active || user.role !== "ADMIN")
        throw new AuthError(403, "administrator_required");
      const session = this.sessions.fresh(userId, null, true);
      await tx.session.create({ data: session.data });
      await tx.auditLog.create({
        data: { event: "operator_setup_redeemed", actorId: userId, ip: ctx.ip },
      });
      return session.token;
    });
  }
}
