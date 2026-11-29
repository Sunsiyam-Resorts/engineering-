import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { ZodError } from "zod";
import { AuthError } from "./auth/errors.js";
import { engineeringRoutes } from "./engineering/engineering.routes.js";
import { authRoutes } from "./auth/auth.routes.js";
import type { AuthService } from "./auth/auth.service.js";
import { originGuard } from "./middleware/security.js";
export function createApp(auth: AuthService) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", auth.config.TRUST_PROXY_HOPS);
  app.use(helmet());
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use("/api", originGuard(auth.config));
  app.use(
    express.json({ limit: "32kb", type: "application/json" }),
    cookieParser(),
  );
  app.get("/api/health/ready", async (_req, res) => {
    try {
      if ((await auth.store.hit("health:" + (_req.ip ?? "unknown"), 60)) > 30) {
        res.status(429).json({ ready: false });
        return;
      }
      await auth.db.$queryRaw`SELECT 1`;
      const key = "health:" + randomUUID();
      await auth.store.put(key, "ok", 10);
      if ((await auth.store.take(key)) !== "ok") throw new Error("unavailable");
      res.json({ ready: true });
    } catch {
      res.status(503).json({ ready: false });
    }
  });
  app.use("/api/auth", authRoutes(auth));
  app.use("/api/engineering", engineeringRoutes(auth));
  app.use((_req, res) => res.status(404).json({ error: "not_found" }));
  const errors: ErrorRequestHandler = async (error, req, res, _next) => {
    let status = 500;
    let code = "request_failed";
    if (error instanceof AuthError) {
      status = error.status;
      code = error.code;
    } else if (
      error instanceof ZodError ||
      error?.type === "entity.parse.failed"
    ) {
      status = 400;
      code = "invalid_request";
    } else if (error?.code === "P2002") {
      status = 409;
      code = req.originalUrl.startsWith("/api/engineering")
        ? "record_conflict"
        : "credential_already_registered";
    } else if (error?.type === "entity.too.large") {
      status = 413;
      code = "request_too_large";
    }
    // Verification errors must not disclose card existence, key material, or library internals.
    else if (req.path.endsWith("/verify") && !error?.code?.startsWith("P")) {
      status = 401;
      code = "authentication_failed";
    }
    try {
      await auth.audit(
        "request_rejected",
        { ip: req.ip ?? "unknown" },
        req.authSession?.userId,
        `${req.method} ${req.route?.path ?? req.path.split("/").slice(0, 4).join("/")}: ${code}`,
      );
    } catch {
      status = 503;
      code = "audit_unavailable";
    }
    res.status(status).json({ error: code });
  };
  app.use(errors);
  return app;
}
