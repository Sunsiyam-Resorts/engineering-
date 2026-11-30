import type { Config } from "../config.js";
import { AuthError } from "./errors.js";
export interface SmsSender { send(phone: string, code: string): Promise<void> }
export class MsgOwlSender implements SmsSender {
  constructor(private config: Config) {}
  async send(phone: string, code: string) {
    if (!this.config.MSGOWL_ACCESS_KEY || !this.config.MSGOWL_SENDER_ID)
      throw new AuthError(503, "sms_unavailable");
    try {
      const response = await fetch("https://rest.msgowl.com/messages", {
        method: "POST",
        headers: { Authorization: `AccessKey ${this.config.MSGOWL_ACCESS_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ recipients: phone.slice(1), sender_id: this.config.MSGOWL_SENDER_ID,
          body: `Your Engineering login code is ${code}. It expires in 5 minutes. Do not share this code.` }),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error("delivery_failed");
      const result = await response.json() as { id?: unknown };
      if (typeof result.id !== "number" && typeof result.id !== "string") throw new Error("delivery_failed");
    } catch { throw new AuthError(503, "sms_unavailable"); }
  }
}
