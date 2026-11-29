import { readTelegramConfig } from "./notifications/telegram.config.js";
import "dotenv/config";
import { readWhatsAppConfig } from "./notifications/whatsapp.config.js";
import { z } from "zod";
const schema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  ENABLE_CARD_NUMBER_LOGIN: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  CARD_NUMBER_KEY: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .optional(),
  ENABLE_CARD_NUMBER_TEST_MODE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  CARD_NUMBER_TEST_KEY: z
    .string()
    .regex(/^[a-f0-9]{64}$/i)
    .optional(),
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
  RP_ID: z.string().min(1),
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
  RP_NAME: z.string().default("NFC Access"),
  SESSION_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(300)
    .max(86400)
    .default(28800),
  CHALLENGE_TTL_SECONDS: z.coerce.number().int().min(30).max(300).default(120),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
});
export type Config = z.infer<typeof schema>;
export function readConfig(): Config {
  const config = schema.parse(process.env);
  if (config.ENABLE_CARD_NUMBER_TEST_MODE && config.NODE_ENV === "production")
    throw new Error("Card-number test mode is forbidden in production");
  if (config.ENABLE_CARD_NUMBER_TEST_MODE && !config.CARD_NUMBER_TEST_KEY)
    throw new Error(
      "Card-number test mode requires CARD_NUMBER_TEST_KEY (32 random bytes, hex encoded)",
    );
  if (config.ENABLE_CARD_NUMBER_LOGIN && config.ENABLE_CARD_NUMBER_TEST_MODE)
    throw new Error("Choose card-number login or test mode, not both");
  if (config.ENABLE_CARD_NUMBER_LOGIN && !config.CARD_NUMBER_KEY)
    throw new Error(
      "Card-number login requires CARD_NUMBER_KEY (32 random bytes, hex encoded)",
    );
  const origin = new URL(config.APP_ORIGIN);
  if (
    origin.origin !== config.APP_ORIGIN ||
    !(
      origin.hostname === config.RP_ID ||
      origin.hostname.endsWith("." + config.RP_ID)
    )
  )
    throw new Error("APP_ORIGIN must be an exact origin within RP_ID");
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

// Keep the development flag from enabling production authentication.
export function cardNumberKey(config: Config): string | undefined {
  if (config.ENABLE_CARD_NUMBER_LOGIN && !config.ENABLE_CARD_NUMBER_TEST_MODE)
    return config.CARD_NUMBER_KEY;
  if (
    !config.ENABLE_CARD_NUMBER_LOGIN &&
    config.ENABLE_CARD_NUMBER_TEST_MODE &&
    config.NODE_ENV !== "production"
  )
    return config.CARD_NUMBER_TEST_KEY;
  return undefined;
}
export function cardNumberLoginEnabled(config: Config): boolean {
  return /^[a-f0-9]{64}$/i.test(cardNumberKey(config) ?? "");
}
