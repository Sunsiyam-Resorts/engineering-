import type { WhatsAppConfig } from "./whatsapp.config.js";
export class DeliveryError extends Error {
  constructor(
    public code: string,
    public retryable: boolean,
  ) {
    super(code);
  }
}
export type TemplateMessage = {
  to: string;
  workNumber: string;
  title: string;
  message: string;
  link: string;
};
export async function sendWhatsApp(
  config: WhatsAppConfig,
  message: TemplateMessage,
  fetcher: typeof fetch = fetch,
) {
  const values = [
    message.workNumber,
    message.title,
    message.message,
    message.link,
  ].map((v, i) => {
    const text = v.replace(/\s+/g, " ").trim();
    return i === 2 ? text.slice(0, 1000) : text;
  });
  let url: string;
  let headers: Record<string, string>;
  let body: string;
  if (config.WHATSAPP_PROVIDER === "meta") {
    url = `https://graph.facebook.com/${config.WHATSAPP_API_VERSION}/${config.WHATSAPP_PHONE_NUMBER_ID}/messages`;
    headers = {
      Authorization: `Bearer ${config.WHATSAPP_ACCESS_TOKEN}`,
      "Content-Type": "application/json",
    };
    body = JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: message.to.slice(1),
      type: "template",
      template: {
        name: config.WHATSAPP_TEMPLATE_NAME,
        language: { code: config.WHATSAPP_TEMPLATE_LANGUAGE },
        components: [
          {
            type: "body",
            parameters: values.map((text) => ({ type: "text", text })),
          },
        ],
      },
    });
  } else {
    url = `https://api.twilio.com/2010-04-01/Accounts/${config.TWILIO_ACCOUNT_SID}/Messages.json`;
    headers = {
      Authorization:
        "Basic " +
        Buffer.from(
          `${config.TWILIO_ACCOUNT_SID}:${config.TWILIO_AUTH_TOKEN}`,
        ).toString("base64"),
      "Content-Type": "application/x-www-form-urlencoded",
    };
    body = new URLSearchParams({
      To: "whatsapp:" + message.to,
      From: "whatsapp:" + config.TWILIO_WHATSAPP_FROM,
      ContentSid: config.TWILIO_CONTENT_SID,
      ContentVariables: JSON.stringify(
        Object.fromEntries(values.map((v, i) => [String(i + 1), v])),
      ),
    }).toString();
  }
  let response: Response;
  try {
    response = await fetcher(url, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
  } catch {
    throw new DeliveryError("NETWORK_OR_TIMEOUT", true);
  }
  if (!response.ok)
    throw new DeliveryError(
      `PROVIDER_HTTP_${response.status}`,
      response.status === 429 || response.status >= 500,
    );
  const result = (await response.json().catch(() => null)) as {
    messages?: { id?: string }[];
    sid?: string;
  } | null;
  const id =
    config.WHATSAPP_PROVIDER === "meta"
      ? result?.messages?.[0]?.id
      : result?.sid;
  if (!id || typeof id !== "string" || id.length > 512)
    throw new DeliveryError("INVALID_PROVIDER_RESPONSE", true);
  return id;
}
