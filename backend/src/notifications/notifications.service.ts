import { managerRoles } from "../authorization/permissions.js";
import type { Prisma } from "../generated/prisma/client.js";
// Durable in-app delivery is part of the task transaction: a committed event cannot lose its inbox entries.
export async function notifyWork(
  tx: Prisma.TransactionClient,
  channels: boolean | { whatsapp: boolean; telegram: boolean },
  actorId: string,
  order: {
    id: string;
    number: number;
    title: string;
    assignedToId: string | null;
    managerId: string | null;
    status?: string;
  },
  kind: string,
  message: string,
  extraRecipients: string[] = [],
  followUpDate?: Date,
) {
  const managers = await tx.user.findMany({
    where: {
      active: true,
      role: { in: [...managerRoles] },
      ...(order.managerId ? { id: order.managerId } : {}),
    },
    select: { id: true },
  });
  // An unavailable/demoted designated manager must not silently disable manager alerts.
  const routedManagers =
    managers.length || !order.managerId
      ? managers
      : await tx.user.findMany({
          where: { active: true, role: { in: [...managerRoles] } },
          select: { id: true },
        });
  // No designated supervisor exists yet: notify active supervisors when a submission needs verification.
  const supervisors =
    order.status === "COMPLETED" && kind === "STATUS_CHANGED"
      ? await tx.user.findMany({
          where: { active: true, role: "SUPERVISOR" },
          select: { id: true },
        })
      : [];
  const ids = [
    ...new Set([
      ...(order.assignedToId ? [order.assignedToId] : []),
      ...routedManagers.map((u) => u.id),
      ...supervisors.map((u) => u.id),
      ...extraRecipients,
    ]),
  ];
  return notifyRecipients(tx,channels,actorId,ids,{workOrderId:order.id,followUpDate},kind,message);
}

export async function notifyRecipients(tx:Prisma.TransactionClient,channels:boolean|{whatsapp:boolean;telegram:boolean},actorId:string,ids:string[],target:Pick<Prisma.NotificationUncheckedCreateInput,"workOrderId"|"meterId"|"followUpDate"|"meterPeriodStart"|"meterPeriodEnd"|"meterScheduleVersion">,kind:string,message:string){
  const whatsappEnabled =
    typeof channels === "boolean" ? channels : channels.whatsapp;
  const configuredTelegram = await tx.messagingIntegration.findUnique({
    where: { id: "telegram" },
    select: { enabled: true },
  });
  const telegramEnabled =
    configuredTelegram?.enabled ??
    (typeof channels === "boolean" ? false : channels.telegram);
  const recipients = await tx.user.findMany({
    where: { id: { in: ids }, active: true },
    select: { id: true, whatsappContact: true, telegramContact: true },
  });
  for (const recipient of recipients) {
    const contact = recipient.whatsappContact;
    await tx.notification.create({
      data: {
        ...target,
        recipientId: recipient.id,
        actorId,
        kind,
        message,
        ...(recipient.telegramContact?.optedIn
          ? {
              telegram: {
                create: {
                  botId: recipient.telegramContact.botId,
                  destination: recipient.telegramContact.chatId,
                  status: telegramEnabled ? "QUEUED" : "SKIPPED",
                  lastErrorCode: telegramEnabled ? null : "NOT_CONFIGURED",
                },
              },
            }
          : {}),
        ...(contact?.optedIn
          ? {
              whatsapp: {
                create: {
                  destination: contact.number,
                  status: whatsappEnabled ? "QUEUED" : "SKIPPED",
                  lastErrorCode: whatsappEnabled ? null : "NOT_CONFIGURED",
                },
              },
            }
          : {}),
      },
    });
  }
  return recipients.length;
}
