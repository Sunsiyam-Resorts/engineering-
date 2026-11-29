import { describe, it, expect, vi } from "vitest";
import {
  readWhatsAppConfig,
  type WhatsAppConfig,
} from "../src/notifications/whatsapp.config.js";
import { sendWhatsApp } from "../src/notifications/whatsapp.provider.js";
const meta: WhatsAppConfig = {
  WHATSAPP_PROVIDER: "meta",
  WHATSAPP_ACCESS_TOKEN: "test-only-access-token",
  WHATSAPP_PHONE_NUMBER_ID: "123456",
  WHATSAPP_API_VERSION: "v23.0",
  WHATSAPP_TEMPLATE_NAME: "engineering_task_update",
  WHATSAPP_TEMPLATE_LANGUAGE: "en_US",
};
const twilio: WhatsAppConfig = {
  WHATSAPP_PROVIDER: "twilio",
  TWILIO_ACCOUNT_SID: "AC" + "a".repeat(32),
  TWILIO_AUTH_TOKEN: "test-only-token",
  TWILIO_WHATSAPP_FROM: "+15555550100",
  TWILIO_CONTENT_SID: "HX" + "b".repeat(32),
};
const message = {
  to: "+9607000001",
  workNumber: "WO-0001",
  title: "Repair filter",
  message: "Please inspect\nand replace.",
  link: "https://engineering.example/work-orders/example",
};
describe("WhatsApp template adapters (no network)", () => {
  it("is disabled without credentials and validates enabled configuration without leaking values", () => {
    expect(readWhatsAppConfig({}, false)).toBeNull();
    expect(() =>
      readWhatsAppConfig(
        { WHATSAPP_PROVIDER: "meta", WHATSAPP_ACCESS_TOKEN: "secret-sentinel" },
        true,
      ),
    ).toThrow("configuration is incomplete");
    try {
      readWhatsAppConfig(
        { WHATSAPP_PROVIDER: "meta", WHATSAPP_ACCESS_TOKEN: "secret-sentinel" },
        true,
      );
    } catch (error) {
      expect(String(error)).not.toContain("secret-sentinel");
    }
    expect(readWhatsAppConfig(meta, true)).toMatchObject(meta);
    expect(readWhatsAppConfig(twilio, true)).toMatchObject(twilio);
  });
  it("sends approved Meta templates using positional parameters and server-held credentials", async () => {
    const mocked = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ messages: [{ id: "wamid.accepted" }] }), {
        status: 200,
      }),
    );
    expect(await sendWhatsApp(meta, message, mocked)).toBe("wamid.accepted");
    const [url, options] = mocked.mock.calls[0]!;
    expect(url).toBe("https://graph.facebook.com/v23.0/123456/messages");
    const body = JSON.parse(options!.body as string);
    expect(body.type).toBe("template");
    expect(body.to).toBe("9607000001");
    expect(
      body.template.components[0].parameters.map(
        (p: { text: string }) => p.text,
      ),
    ).toEqual([
      "WO-0001",
      "Repair filter",
      "Please inspect and replace.",
      message.link,
    ]);
    expect(options!.redirect).toBe("error");
    expect(JSON.stringify(body)).not.toContain(meta.WHATSAPP_ACCESS_TOKEN);
  });
  it("sends Twilio ContentSid templates rather than free text outside the conversation window", async () => {
    const mocked = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ sid: "SM-test" }), { status: 201 }),
      );
    expect(await sendWhatsApp(twilio, message, mocked)).toBe("SM-test");
    const [url, options] = mocked.mock.calls[0]!;
    expect(url).toContain("https://api.twilio.com/2010-04-01/Accounts/AC");
    const body = new URLSearchParams(options!.body as string);
    expect(body.get("To")).toBe("whatsapp:+9607000001");
    expect(body.get("ContentSid")).toBe(twilio.TWILIO_CONTENT_SID);
    expect(body.has("Body")).toBe(false);
    expect(JSON.parse(body.get("ContentVariables")!)).toEqual({
      "1": "WO-0001",
      "2": "Repair filter",
      "3": "Please inspect and replace.",
      "4": message.link,
    });
  });
  it.each([400, 401, 403])(
    "treats HTTP %i as a terminal failure",
    async (status) => {
      const mocked = vi
        .fn<typeof fetch>()
        .mockResolvedValue(
          new Response("sensitive provider detail", { status }),
        );
      await expect(sendWhatsApp(meta, message, mocked)).rejects.toMatchObject({
        code: `PROVIDER_HTTP_${status}`,
        retryable: false,
      });
    },
  );
  it.each([429, 500, 503])(
    "retries HTTP %i without storing provider response details",
    async (status) => {
      const mocked = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response("private", { status }));
      await expect(sendWhatsApp(meta, message, mocked)).rejects.toMatchObject({
        code: `PROVIDER_HTTP_${status}`,
        retryable: true,
      });
    },
  );
  it("classifies network failures and malformed success responses safely", async () => {
    const failed = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("secret request data"));
    await expect(sendWhatsApp(meta, message, failed)).rejects.toMatchObject({
      code: "NETWORK_OR_TIMEOUT",
      retryable: true,
    });
    const malformed = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("{}", { status: 200 }));
    await expect(sendWhatsApp(meta, message, malformed)).rejects.toMatchObject({
      code: "INVALID_PROVIDER_RESPONSE",
      retryable: true,
    });
  });
});

it("bounds long review text for WhatsApp while retaining the job link", async () => {
  const mocked = vi
    .fn<typeof fetch>()
    .mockResolvedValue(
      new Response(JSON.stringify({ sid: "SM-long" }), { status: 201 }),
    );
  await sendWhatsApp(twilio, { ...message, message: "x".repeat(2000) }, mocked);
  const body = new URLSearchParams(mocked.mock.calls[0]![1]!.body as string);
  expect(JSON.parse(body.get("ContentVariables")!)["3"]).toHaveLength(1000);
  expect(JSON.parse(body.get("ContentVariables")!)["4"]).toBe(message.link);
});
