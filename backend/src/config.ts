import { readTelegramConfig } from "./notifications/telegram.config.js";
import "dotenv/config";
import { readWhatsAppConfig } from "./notifications/whatsapp.config.js";
import { z } from "zod";
const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DEV_LOGIN_ENABLED: z.enum(["true", "false"]).transform(value => value === "true").optional(),
  RUN_SCHEDULER: z.enum(["true", "false"]).transform(v => v === "true").optional(),
  BLOCKED_REMINDER_HOUR: z.coerce.number().int().min(0).max(23).optional(),
  MSGOWL_ACCESS_KEY: z.string().min(1).optional(),
  MSGOWL_SENDER_ID: z.string().min(1).max(50).optional(),
  INTEGRATION_ENCRYPTION_KEY: z.string().optional(),
  RUN_NOTIFICATION_WORKER: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  TELEGRAM_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  TELEGRAM_BOT_USERNAME: z
    .string()
    .regex(/^[A-Za-z][A-Za-z0-9_]{4,31}$/)
    .optional(),
  WHATSAPP_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.url(),
  APP_ORIGIN: z.url(),
  OPERATIONS_TIME_ZONE: z
    .string()
    .default("Indian/Maldives")
    .refine((value) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, "Invalid operations time zone"),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
});
export type Config = z.infer<typeof schema>;
export function readConfig(): Config {
  const config = schema.parse(process.env);
  const origin = new URL(config.APP_ORIGIN);
  if (origin.origin !== config.APP_ORIGIN)
    throw new Error("APP_ORIGIN must be an exact origin");
  if (config.NODE_ENV === "production" && origin.protocol !== "https:")
    throw new Error("Production requires HTTPS");
  if (
    config.NODE_ENV !== "production" &&
    origin.protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(origin.hostname)
  )
    throw new Error("Non-local origins require HTTPS");
  readWhatsAppConfig(process.env, config.WHATSAPP_ENABLED);
  readTelegramConfig(process.env, config.TELEGRAM_ENABLED);
  return config;
}

export function developmentLoginEnabled(config: Config) {
  return config.NODE_ENV === "development" && config.DEV_LOGIN_ENABLED === true &&
    config.TRUST_PROXY_HOPS === 0 &&
    ["localhost", "127.0.0.1", "[::1]"].includes(new URL(config.APP_ORIGIN).hostname);
}
