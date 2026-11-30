import { scheduledReminderIsCurrent } from "../scheduler/reminder-validity.js";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "../generated/prisma/client.js";
import {
  sendWhatsApp,
  DeliveryError,
  type TemplateMessage,
} from "./whatsapp.provider.js";
export type WhatsAppSender = (message: TemplateMessage) => Promise<string>;
export class WhatsAppWorker {
  constructor(
    private db: PrismaClient,
    private origin: string,
    private send: WhatsAppSender,
  ) {}
  async runOnce() {
    const now = new Date();
    // Recover exhausted leases after a process crash; never leave a fifth attempt stuck forever.
    await this.db.whatsAppDelivery.updateMany({
      where: {
        status: "PROCESSING",
        leaseUntil: { lt: now },
        attempts: { gte: 5 },
      },
      data: {
        status: "FAILED",
        lastErrorCode: "LEASE_EXHAUSTED",
        leaseUntil: null,
        leaseToken: null,
      },
    });
    const job = await this.db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM "WhatsAppDelivery" WHERE attempts < 5 AND ((status = 'QUEUED' AND "nextAttemptAt" <= ${now}) OR (status = 'PROCESSING' AND "leaseUntil" < ${now})) ORDER BY "nextAttemptAt", id FOR UPDATE SKIP LOCKED LIMIT 1`;
      if (!rows[0]) return null;
      return tx.whatsAppDelivery.update({
        where: { id: rows[0].id },
        data: {
          status: "PROCESSING",
          attempts: { increment: 1 },
          leaseUntil: new Date(Date.now() + 60000),
          leaseToken: randomUUID(),
        },
        include: {
          notification: {
            include: {
              recipient: { include: { whatsappContact: true } },
              workOrder: true,
              meter: true,
            },
          },
        },
      });
    });
    if (!job) return false;
    const contact = job.notification.recipient.whatsappContact;
    const where = {
      id: job.id,
      leaseToken: job.leaseToken,
      status: "PROCESSING" as const,
    };
    if (
      !(await scheduledReminderIsCurrent(this.db, job.notification)) ||
      !job.notification.recipient.active ||
      !contact?.optedIn ||
      contact.number !== job.destination
    ) {
      await this.db.whatsAppDelivery.updateMany({
        where,
        data: {
          status: "SKIPPED",
          lastErrorCode: "RECIPIENT_UNAVAILABLE",
          leaseUntil: null,
          leaseToken: null,
        },
      });
      return true;
    }
    try {
      const order = job.notification.workOrder;
      const meter=job.notification.meter;
      if(!order && !meter) throw new Error("Notification target missing");
      const providerMessageId = await this.send({
        to: job.destination,
        workNumber: order ? "WO-" + String(order.number).padStart(4, "0") : meter!.code,
        title: order?.title ?? meter!.name,
        message: job.notification.message,
        link: order ? `${this.origin}/work-orders/${order.id}` : `${this.origin}/utilities?meter=${meter!.id}`,
      });
      await this.db.whatsAppDelivery.updateMany({
        where,
        data: {
          status: "ACCEPTED",
          providerMessageId,
          lastErrorCode: null,
          leaseUntil: null,
          leaseToken: null,
        },
      });
    } catch (error) {
      const code =
        error instanceof DeliveryError ? error.code : "DELIVERY_ERROR";
      const retry =
        error instanceof DeliveryError && error.retryable && job.attempts < 5;
      const delays = [60000, 300000, 900000, 3600000];
      await this.db.whatsAppDelivery.updateMany({
        where,
        data: {
          status: retry ? "QUEUED" : "FAILED",
          nextAttemptAt: new Date(
            Date.now() + (delays[job.attempts - 1] ?? 3600000),
          ),
          lastErrorCode: code,
          leaseUntil: null,
          leaseToken: null,
        },
      });
    }
    return true;
  }
}
export { sendWhatsApp };
