import { cardNumberLoginEnabled } from "../config.js";
import type { Request, Response } from "express";
import { z } from "zod";
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import type { AuthService } from "./auth.service.js";
import {
  cookieNames,
  cookieOptions,
  hashToken,
} from "../sessions/session.service.js";
import { CredentialsService } from "../credentials/credentials.service.js";
import { AuthError } from "./errors.js";
const id = z
  .string()
  .min(1)
  .max(1024)
  .regex(/^[A-Za-z0-9_-]+$/);
const responseSchema = z
  .object({
    id,
    rawId: id,
    type: z.literal("public-key"),
    response: z.record(z.string(), z.unknown()),
    clientExtensionResults: z.record(z.string(), z.unknown()),
    authenticatorAttachment: z.enum(["platform", "cross-platform"]).optional(),
  })
  .refine((r) => r.id === r.rawId)
  .passthrough();
export function controllers(auth: AuthService) {
  const config = auth.config;
  const names = cookieNames(config);
  const credentials = new CredentialsService(auth);
  const context = (req: Request) => ({ ip: req.ip ?? "unknown" });
  const challengeCookie = (res: Response, name: string, value: string) =>
    res.cookie(name, value, {
      ...cookieOptions(config),
      maxAge: config.CHALLENGE_TTL_SECONDS * 1000,
    });
  return {
    registerOptions: async (req: Request, res: Response) => {
      const body = z
        .object({ userId: z.uuid(), label: z.string().trim().min(1).max(80) })
        .strict()
        .parse(req.body);
      const result = await auth.registerOptions(
        req.authSession!,
        body.userId,
        body.label,
      );
      challengeCookie(res, names.register, result.ceremonyId);
      res.json(result.options);
    },
    registerVerify: async (req: Request, res: Response) => {
      const response = responseSchema.parse(
        req.body,
      ) as unknown as RegistrationResponseJSON;
      res.clearCookie(names.register, cookieOptions(config));
      const replacement = await auth.registerVerify(
        req.authSession!,
        req.cookies[names.register],
        response,
        context(req),
      );
      if (replacement) auth.sessions.setCookie(res, replacement);
      res.status(201).json({ verified: true });
    },
    loginOptions: async (_req: Request, res: Response) => {
      const result = await auth.loginOptions();
      challengeCookie(res, names.login, result.ceremonyId);
      res.json(result.options);
    },
    loginVerify: async (req: Request, res: Response) => {
      const response = responseSchema.parse(
        req.body,
      ) as unknown as AuthenticationResponseJSON;
      res.clearCookie(names.login, cookieOptions(config));
      const token = await auth.loginVerify(
        req.cookies[names.login],
        response,
        req.cookies[names.session],
        context(req),
      );
      auth.sessions.setCookie(res, token);
      res.json({ verified: true });
    },
    session: async (req: Request, res: Response) => {
      const session = req.authSession;
      if (!session) {
        auth.sessions.clearCookie(res);
        res.json({
          user: null,
          cardNumberLoginEnabled: cardNumberLoginEnabled(config),
          cardNumberTestMode:
            config.ENABLE_CARD_NUMBER_TEST_MODE &&
            config.NODE_ENV !== "production",
        });
        return;
      }
      res.json({
        user: {
          id: session.user.id,
          username: session.user.username,
          role: session.user.role,
        },
        cardNumberLoginEnabled: cardNumberLoginEnabled(config),
        cardNumberTestMode:
          config.ENABLE_CARD_NUMBER_TEST_MODE &&
          config.NODE_ENV !== "production",
        bootstrap: session.bootstrap,
        expiresAt: session.expiresAt,
      });
    },
    logout: async (req: Request, res: Response) => {
      if (req.cookies[names.session]) {
        await auth.db.$transaction(async (tx) => {
          await tx.session.deleteMany({
            where: { tokenHash: hashToken(req.cookies[names.session]) },
          });
          await tx.auditLog.create({
            data: {
              event: "logout",
              actorId: req.authSession?.userId,
              ip: context(req).ip,
            },
          });
        });
      }
      auth.sessions.clearCookie(res);
      for (const name of [names.login, names.register]) {
        await auth.challenges.consume(req.cookies[name]);
        res.clearCookie(name, cookieOptions(config));
      }
      res.status(204).end();
    },
    list: async (req: Request, res: Response) =>
      res.json({ credentials: await credentials.list(req.authSession!) }),
    revoke: async (req: Request, res: Response) => {
      await credentials.revoke(
        req.authSession!,
        id.parse(req.params.id),
        context(req),
      );
      res.status(204).end();
    },
    bootstrap: async (req: Request, res: Response) => {
      if (req.authSession) throw new AuthError(409, "already_authenticated");
      const { ticket } = z
        .object({ ticket: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
        .strict()
        .parse(req.body);
      const token = await auth.bootstrap(ticket, context(req));
      auth.sessions.setCookie(res, token, true);
      res.status(204).end();
    },
  };
}
