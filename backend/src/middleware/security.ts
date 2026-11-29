import { canCoordinate } from "../authorization/permissions.js";
import type { RequestHandler } from "express";
import type { Config } from "../config.js";
import type { TemporaryStore } from "../auth/challenges.js";
import type { AuthSession, Sessions } from "../sessions/session.service.js";
import { cookieNames } from "../sessions/session.service.js";
import { AuthError } from "../auth/errors.js";
declare global {
  namespace Express {
    interface Request {
      authSession?: AuthSession;
    }
  }
}
export function originGuard(config: Config): RequestHandler {
  return (req, _res, next) => {
    if (config.NODE_ENV === "production" && !req.secure)
      return next(new AuthError(400, "https_required"));
    if (req.method !== "GET" && req.headers.origin !== config.APP_ORIGIN)
      return next(new AuthError(403, "origin_rejected"));
    if (req.headers["sec-fetch-site"] === "cross-site")
      return next(new AuthError(403, "origin_rejected"));
    next();
  };
}
export function rateLimit(store: TemporaryStore): RequestHandler {
  return async (req, res, next) => {
    const hits = await store.hit(req.ip ?? "unknown", 60);
    if (hits > 30) {
      res.setHeader("Retry-After", "60");
      throw new AuthError(429, "rate_limited");
    }
    next();
  };
}
export function authenticate(
  sessions: Sessions,
  config: Config,
): RequestHandler {
  return async (req, _res, next) => {
    req.authSession =
      (await sessions.resolve(req.cookies[cookieNames(config).session])) ??
      undefined;
    next();
  };
}
export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (!req.authSession)
    return next(new AuthError(401, "authentication_required"));
  if (req.authSession.user.role !== "ADMIN")
    return next(new AuthError(403, "administrator_required"));
  next();
};

export const requireCoordinator: RequestHandler = (req, _res, next) => {
  if (!req.authSession)
    return next(new AuthError(401, "authentication_required"));
  if (!canCoordinate(req.authSession.user.role))
    return next(new AuthError(403, "coordination_required"));
  next();
};
