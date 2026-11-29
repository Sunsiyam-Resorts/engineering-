import { z } from "zod";
const telegram = z.object({
  TELEGRAM_BOT_TOKEN: z.string().regex(/^\d{5,20}:[A-Za-z0-9_-]{20,200}$/),
  TELEGRAM_BOT_USERNAME: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{4,31}$/),
});
export type TelegramConfig = z.infer<typeof telegram>;
export function readTelegramConfig(
  env: NodeJS.ProcessEnv,
  enabled: boolean,
): TelegramConfig | null {
  if (!enabled) return null;
  const result = telegram.safeParse(env);
  if (!result.success)
    throw new Error(
      "Telegram configuration is incomplete or invalid. Check backend/.env.example.",
    );
  return result.data;
}
