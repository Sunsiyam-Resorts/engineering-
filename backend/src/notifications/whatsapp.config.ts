import { z } from "zod";
const phone = z.string().regex(/^\+[1-9]\d{6,14}$/);
const meta = z.object({
  WHATSAPP_PROVIDER: z.literal("meta"),
  WHATSAPP_ACCESS_TOKEN: z.string().min(1),
  WHATSAPP_PHONE_NUMBER_ID: z.string().regex(/^\d+$/),
  WHATSAPP_API_VERSION: z.string().regex(/^v\d+\.\d+$/),
  WHATSAPP_TEMPLATE_NAME: z.string().regex(/^[a-z0-9_]{1,512}$/),
  WHATSAPP_TEMPLATE_LANGUAGE: z
    .string()
    .regex(/^[a-z]{2,3}(?:_[A-Z]{2})?$/)
    .default("en_US"),
});
const twilio = z.object({
  WHATSAPP_PROVIDER: z.literal("twilio"),
  TWILIO_ACCOUNT_SID: z.string().regex(/^AC[a-f0-9]{32}$/i),
  TWILIO_AUTH_TOKEN: z.string().min(1),
  TWILIO_WHATSAPP_FROM: phone,
  TWILIO_CONTENT_SID: z.string().regex(/^HX[a-f0-9]{32}$/i),
});
export type WhatsAppConfig = z.infer<typeof meta> | z.infer<typeof twilio>;
export function readWhatsAppConfig(
  env: NodeJS.ProcessEnv,
  enabled: boolean,
): WhatsAppConfig | null {
  if (!enabled) return null;
  const result = z
    .discriminatedUnion("WHATSAPP_PROVIDER", [meta, twilio])
    .safeParse(env);
  // Do not expose environment values or tokens in startup errors.
  if (!result.success)
    throw new Error(
      "WhatsApp configuration is incomplete or invalid. Check backend/.env.example.",
    );
  return result.data;
}
