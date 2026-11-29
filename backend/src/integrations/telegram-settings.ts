import type { Prisma } from "../generated/prisma/client.js";
import type { Database } from "../database/client.js";
import type { Config } from "../config.js";
import { decryptToken } from "../security/integration-secrets.js";
import {
  readTelegramConfig,
  type TelegramConfig,
} from "../notifications/telegram.config.js";
export async function telegramState(
  db: Pick<Database, "messagingIntegration"> | Prisma.TransactionClient,
  config: Config,
) {
  const stored = await db.messagingIntegration.findUnique({
    where: { id: "telegram" },
  });
  return stored
    ? {
        enabled: stored.enabled,
        username: stored.botUsername || null,
        botId: stored.botId || null,
        revision: String(stored.revision),
        stored: true,
      }
    : {
        enabled: config.TELEGRAM_ENABLED,
        username: config.TELEGRAM_BOT_USERNAME ?? null,
        botId: null,
        revision: "environment",
        stored: false,
      };
}
export async function telegramCredentials(
  db: Database,
  config: Config,
): Promise<{
  credentials: TelegramConfig;
  botId: string | null;
  revision: string;
} | null> {
  const stored = await db.messagingIntegration.findUnique({
    where: { id: "telegram" },
  });
  if (stored) {
    if (!stored.enabled) return null;
    return {
      credentials: {
        TELEGRAM_BOT_TOKEN: decryptToken(stored.encryptedToken, config),
        TELEGRAM_BOT_USERNAME: stored.botUsername,
      },
      botId: stored.botId,
      revision: String(stored.revision),
    };
  }
  const env = readTelegramConfig(process.env, config.TELEGRAM_ENABLED);
  return env
    ? { credentials: env, botId: null, revision: "environment" }
    : null;
}
