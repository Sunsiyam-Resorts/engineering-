import { cardNumberLoginEnabled } from "../config.js";
import { createHash } from "node:crypto";
import type { Response } from "express";
import type { Config } from "../config.js";
import type { Database } from "../database/client.js";
import { opaqueToken } from "../auth/challenges.js";
export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export function cookieNames(config: Config) {
  const prefix = config.NODE_ENV === "production" ? "__Host-" : "";
  return {
    session: prefix + "nfc_session",
    login: prefix + "nfc_login",
    register: prefix + "nfc_register",
  };
}
export function cookieOptions(config: Config) {
  return {
    httpOnly: true,
    secure:
      config.NODE_ENV === "production" ||
      config.APP_ORIGIN.startsWith("https:"),
    sameSite: "strict" as const,
    path: "/",
  };
}
export class Sessions {
  constructor(
    private db: Database,
    private config: Config,
  ) {}
  async resolve(token?: string) {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const session = await this.db.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true, credential: true },
    });
    if (
      !session ||
      session.expiresAt <= new Date() ||
      !session.user.active ||
      (session.user.sessionsRevokedAt !== null &&
        session.createdAt <= session.user.sessionsRevokedAt) ||
      (!session.bootstrap &&
        (!session.credential ||
          session.credential.revokedAt ||
          (session.credential.kind !== "WEBAUTHN" &&
            (!cardNumberLoginEnabled(this.config) ||
              session.credential.kind !== "CARD_NUMBER_TEST"))))
    )
      return null;
    return session;
  }
  fresh(userId: string, credentialId: string | null, bootstrap = false) {
    const token = opaqueToken();
    const ttl = bootstrap ? 600 : this.config.SESSION_TTL_SECONDS;
    return {
      token,
      data: {
        tokenHash: hashToken(token),
        userId,
        credentialId,
        bootstrap,
        expiresAt: new Date(Date.now() + ttl * 1000),
      },
    };
  }
  setCookie(res: Response, token: string, bootstrap = false) {
    res.cookie(cookieNames(this.config).session, token, {
      ...cookieOptions(this.config),
      maxAge: (bootstrap ? 600 : this.config.SESSION_TTL_SECONDS) * 1000,
    });
  }
  clearCookie(res: Response) {
    res.clearCookie(
      cookieNames(this.config).session,
      cookieOptions(this.config),
    );
  }
}
export type AuthSession = NonNullable<Awaited<ReturnType<Sessions["resolve"]>>>;
