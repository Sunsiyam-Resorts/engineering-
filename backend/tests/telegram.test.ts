import { describe, it, expect, vi } from "vitest";
import {
  TelegramAPI,
  TelegramError,
} from "../src/notifications/telegram.provider.js";
import {
  readTelegramConfig,
  type TelegramConfig,
} from "../src/notifications/telegram.config.js";
const config: TelegramConfig = {
  TELEGRAM_BOT_TOKEN: "123456789:" + "a".repeat(35),
  TELEGRAM_BOT_USERNAME: "engineering_updates_bot",
};
const message = {
  to: "70000001",
  workNumber: "WO-0001",
  title: "Generator <inspection>",
  message: "Record the reading & verify.",
  link: "https://engineering.example/work-orders/123",
};
const response = (result: unknown) =>
  new Response(JSON.stringify({ ok: true, result }), { status: 200 });
describe("Telegram Bot API adapter", () => {
  it("sends plain private-chat notifications with previews disabled and no parse mode", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(response({ message_id: 123 }));
    expect(await new TelegramAPI(config, fetcher).send(message)).toBe("123");
    const [url, options] = fetcher.mock.calls[0]!;
    expect(url).toBe(
      `https://api.telegram.org/bot${config.TELEGRAM_BOT_TOKEN}/sendMessage`,
    );
    expect(options?.redirect).toBe("error");
    const body = JSON.parse(options?.body as string);
    expect(body.chat_id).toBe(message.to);
    expect(body.text).toContain(message.title);
    expect(body.text).toContain(message.link);
    expect(body.parse_mode).toBeUndefined();
    expect(body.link_preview_options.is_disabled).toBe(true);
    expect(body.protect_content).toBe(true);
    expect(JSON.stringify(body)).not.toContain(config.TELEGRAM_BOT_TOKEN);
  });
  it("validates configured bot identity before starting workers", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      response({
        id: 123456789,
        is_bot: true,
        username: config.TELEGRAM_BOT_USERNAME,
      }),
    );
    expect((await new TelegramAPI(config, fetcher).identity()).id).toBe(
      "123456789",
    );
    const other = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        response({ id: 1, is_bot: true, username: "wrong_bot" }),
      );
    await expect(
      new TelegramAPI(config, other).identity(),
    ).rejects.toMatchObject({
      code: "TELEGRAM_BOT_MISMATCH",
      retryable: false,
    });
  });
  it("polls only message updates with a persistent offset", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(response([{ update_id: 42, message: {} }]));
    expect(await new TelegramAPI(config, fetcher).updates(41)).toHaveLength(1);
    expect(JSON.parse(fetcher.mock.calls[0]![1]?.body as string)).toMatchObject(
      { offset: 41, allowed_updates: ["message"], timeout: 5, limit: 20 },
    );
  });
  it("honors Telegram retry_after without exposing provider error text", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          error_code: 429,
          description: "private provider payload",
          parameters: { retry_after: 120 },
        }),
        { status: 429 },
      ),
    );
    try {
      await new TelegramAPI(config, fetcher).send(message);
      throw new Error("Expected failure");
    } catch (e) {
      expect(e).toBeInstanceOf(TelegramError);
      expect(e).toMatchObject({
        code: "TELEGRAM_HTTP_429",
        retryable: true,
        retryAfterMs: 120000,
      });
      expect(String(e)).not.toContain("private provider");
    }
  });
  it.each([400, 401, 403])(
    "treats provider %i as a terminal error",
    async (status) => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ ok: false, error_code: status }), {
          status,
        }),
      );
      await expect(
        new TelegramAPI(config, fetcher).send(message),
      ).rejects.toMatchObject({
        code: `TELEGRAM_HTTP_${status}`,
        retryable: false,
      });
    },
  );
  it("retries server and network errors using sanitized codes", async () => {
    const offline = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error(`request ${config.TELEGRAM_BOT_TOKEN}`));
    await expect(
      new TelegramAPI(config, offline).send(message),
    ).rejects.toMatchObject({
      code: "TELEGRAM_NETWORK_OR_TIMEOUT",
      retryable: true,
    });
    const server = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("{}", { status: 503 }));
    await expect(
      new TelegramAPI(config, server).send(message),
    ).rejects.toMatchObject({ code: "TELEGRAM_HTTP_503", retryable: true });
  });
  it("rejects malformed successful responses and group destinations", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(response({ message_id: "wrong" }));
    await expect(
      new TelegramAPI(config, fetcher).send(message),
    ).rejects.toMatchObject({ code: "TELEGRAM_INVALID_RESPONSE" });
    await expect(
      new TelegramAPI(config, fetcher).send({ ...message, to: "-1001234" }),
    ).rejects.toMatchObject({ code: "TELEGRAM_PRIVATE_CHAT_REQUIRED" });
  });
  it("requires secrets only when enabled and uses generic configuration failures", () => {
    expect(readTelegramConfig({}, false)).toBeNull();
    expect(readTelegramConfig(config, true)).toEqual(config);
    expect(() =>
      readTelegramConfig({ TELEGRAM_BOT_TOKEN: "private-secret" }, true),
    ).toThrow("Telegram configuration is incomplete");
    expect(() =>
      readTelegramConfig({ TELEGRAM_BOT_TOKEN: "private-secret" }, true),
    ).not.toThrow("private-secret");
  });
});
