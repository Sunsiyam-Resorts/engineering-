import { z } from "zod";
import type { TelegramConfig } from "./telegram.config.js";
export class TelegramError extends Error {
  constructor(
    public code: string,
    public retryable: boolean,
    public retryAfterMs?: number,
  ) {
    super(code);
  }
}
const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const telegramUpdates = z
  .array(
    z.object({
      update_id: z
        .number()
        .int()
        .min(0)
        .max(Number.MAX_SAFE_INTEGER - 1),
      message: z.unknown().optional(),
    }),
  )
  .max(100);
export type TelegramUpdate = z.infer<typeof telegramUpdates>[number];
export type TelegramMessage = {
  to: string;
  workNumber: string;
  title: string;
  message: string;
  link: string;
};
export class TelegramAPI {
  constructor(
    private config: TelegramConfig,
    private fetcher: typeof fetch = fetch,
  ) {}
  async request(
    method: "sendMessage" | "getUpdates" | "getMe" | "getWebhookInfo",
    payload: object,
  ): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetcher(
        `https://api.telegram.org/bot${this.config.TELEGRAM_BOT_TOKEN}/${method}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10000),
          redirect: "error",
        },
      );
    } catch {
      throw new TelegramError("TELEGRAM_NETWORK_OR_TIMEOUT", true);
    }
    const raw = (await response.json().catch(() => null)) as {
      ok?: unknown;
      error_code?: unknown;
      parameters?: { retry_after?: unknown };
      result?: unknown;
    } | null;
    if (!response.ok || raw?.ok === false) {
      const code =
        typeof raw?.error_code === "number" &&
        Number.isInteger(raw.error_code) &&
        raw.error_code >= 100 &&
        raw.error_code <= 599
          ? raw.error_code
          : response.status;
      const after = raw?.parameters?.retry_after;
      throw new TelegramError(
        `TELEGRAM_HTTP_${code}`,
        code === 429 || code >= 500,
        typeof after === "number" &&
        Number.isInteger(after) &&
        after >= 1 &&
        after <= 86400
          ? after * 1000
          : undefined,
      );
    }
    if (raw?.ok !== true)
      throw new TelegramError("TELEGRAM_INVALID_RESPONSE", true);
    return raw.result;
  }
  async bot() {
    const result = z
      .object({
        id,
        is_bot: z.literal(true),
        username: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{4,31}$/),
      })
      .safeParse(await this.request("getMe", {}));
    if (!result.success)
      throw new TelegramError("TELEGRAM_INVALID_RESPONSE", true);
    return { id: String(result.data.id), username: result.data.username };
  }
  async identity() {
    const bot = await this.bot();
    if (
      bot.username.toLowerCase() !==
      this.config.TELEGRAM_BOT_USERNAME.toLowerCase()
    )
      throw new TelegramError("TELEGRAM_BOT_MISMATCH", false);
    return bot;
  }
  async webhookConfigured() {
    const result = z
      .object({ url: z.string() })
      .safeParse(await this.request("getWebhookInfo", {}));
    if (!result.success)
      throw new TelegramError("TELEGRAM_INVALID_RESPONSE", true);
    return result.data.url.length > 0;
  }
  async updates(offset: number) {
    const result = telegramUpdates.safeParse(
      await this.request("getUpdates", {
        offset,
        limit: 20,
        timeout: 5,
        allowed_updates: ["message"],
      }),
    );
    if (!result.success)
      throw new TelegramError("TELEGRAM_INVALID_RESPONSE", true);
    return result.data;
  }
  async send(message: TelegramMessage) {
    if (!/^[1-9]\d{0,15}$/.test(message.to))
      throw new TelegramError("TELEGRAM_PRIVATE_CHAT_REQUIRED", false);
    const result = z.object({ message_id: id }).safeParse(
      await this.request("sendMessage", {
        chat_id: message.to,
        text: `${message.workNumber} · ${message.title.slice(0, 160)}\n\n${message.message.slice(0, 1000)}\n\n${message.link}`.slice(
          0,
          4096,
        ),
        link_preview_options: { is_disabled: true },
        protect_content: true,
      }),
    );
    if (!result.success)
      throw new TelegramError("TELEGRAM_INVALID_RESPONSE", true);
    return String(result.data.message_id);
  }
}
