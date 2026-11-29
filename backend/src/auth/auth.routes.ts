import { Router } from "express";
import { cardNumberRoutes } from "./card-number.routes.js";
import type { AuthService } from "./auth.service.js";
import { controllers } from "./auth.controller.js";
import {
  authenticate,
  requireAdmin,
  rateLimit,
} from "../middleware/security.js";
export function authRoutes(service: AuthService) {
  const router = Router();
  const c = controllers(service);
  router.use(
    rateLimit(service.store),
    authenticate(service.sessions, service.config),
  );
  router.use("/card-number", cardNumberRoutes(service));
  router.post("/register/options", requireAdmin, c.registerOptions);
  router.post("/register/verify", requireAdmin, c.registerVerify);
  router.post("/login/options", c.loginOptions);
  router.post("/login/verify", c.loginVerify);
  router.post("/logout", c.logout);
  router.get("/session", c.session);
  router.get("/credentials", requireAdmin, c.list);
  router.post("/credentials/:id/revoke", requireAdmin, c.revoke);
  router.post("/bootstrap", c.bootstrap);
  return router;
}
