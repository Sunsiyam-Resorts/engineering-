import { randomUUID } from "node:crypto";
import type { AuthService } from "../auth/auth.service.js";
import {
  telegramCredentials,
  telegramState,
} from "../integrations/telegram-settings.js";
import { TelegramAPI, TelegramError } from "./telegram.provider.js";
import { TelegramWorker } from "./telegram.worker.js";
import { TelegramPoller } from "./telegram.poller.js";
import { readWhatsAppConfig } from "./whatsapp.config.js";
import { WhatsAppWorker, sendWhatsApp } from "./whatsapp.worker.js";
export function startNotificationRuntime(auth: AuthService) {
  const id = randomUUID();
  let stopping = false,
    revision = "environment",
    configurationError: string | null = null,
    pollError: string | null = null,
    queueError: string | null = null;
  let current: {
    revision: string;
    delivery: TelegramWorker;
    poller: TelegramPoller;
  } | null = null;
  const sleep = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));
  const safeCode = (e: unknown) =>
    e instanceof TelegramError ? e.code : "INTEGRATION_UNAVAILABLE";
  async function run(task: () => Promise<void>, wait: number) {
    while (!stopping) {
      try {
        await task();
      } catch {
        console.error("Notification worker cycle is unavailable; retrying.");
      }
      await sleep(wait);
    }
  }
  const tasks = [
    run(async () => {
      try {
        const state = await telegramState(auth.db, auth.config);
        revision = state.revision;
        if (!state.enabled) {
          current = null;
          configurationError = null;
          pollError = null;
          queueError = null;
        } else if (!current || current.revision !== revision) {
          current = null;
          const selected = await telegramCredentials(auth.db, auth.config);
          if (selected) {
            const api = new TelegramAPI(selected.credentials),
              bot = await api.identity();
            if (await api.webhookConfigured())
              throw new TelegramError("TELEGRAM_WEBHOOK_CONFIGURED", false);
            if (selected.botId && selected.botId !== bot.id)
              throw new TelegramError("TELEGRAM_BOT_MISMATCH", false);
            const captured = selected.revision;
            const valid = async () => {
              if (stopping) return false;
              const latest = await telegramState(auth.db, auth.config);
              return (
                latest.enabled &&
                latest.revision === captured &&
                (!latest.botId || latest.botId === bot.id)
              );
            };
            if (await valid()) {
              current = {
                revision: captured,
                delivery: new TelegramWorker(
                  auth.db,
                  auth.config.APP_ORIGIN,
                  (m) => api.send(m),
                  bot.id,
                  valid,
                ),
                poller: new TelegramPoller(
                  auth.db,
                  bot,
                  (offset) => api.updates(offset),
                  valid,
                ),
              };
              configurationError = null;
              pollError = null;
              queueError = null;
            }
          }
        }
      } catch (error) {
        current = null;
        configurationError = safeCode(error);
      }
      const errorCode = configurationError ?? pollError ?? queueError;
      await auth.db.messagingWorker.upsert({
        where: { id },
        create: {
          id,
          revision,
          state: errorCode ? "ERROR" : current ? "READY" : "DISABLED",
          errorCode,
          heartbeatAt: new Date(),
        },
        update: {
          revision,
          state: errorCode ? "ERROR" : current ? "READY" : "DISABLED",
          errorCode,
          heartbeatAt: new Date(),
        },
      });
    }, 1000),
    run(async () => {
      const context = current;
      if (!context) return;
      try {
        await context.delivery.runOnce();
        queueError = null;
      } catch (error) {
        queueError = safeCode(error);
      }
    }, 1000),
    run(async () => {
      const context = current;
      if (!context) return;
      try {
        await context.poller.runOnce();
        pollError = null;
      } catch (error) {
        pollError = safeCode(error);
      }
    }, 500),
  ];
  const whatsapp = readWhatsAppConfig(
    process.env,
    auth.config.WHATSAPP_ENABLED,
  );
  if (whatsapp) {
    const worker = new WhatsAppWorker(auth.db, auth.config.APP_ORIGIN, (m) =>
      sendWhatsApp(whatsapp, m),
    );
    tasks.push(
      run(async () => {
        await worker.runOnce();
      }, 1000),
    );
  }
  const done = Promise.all(tasks);
  return {
    done,
    async stop() {
      stopping = true;
      await done;
      await auth.db.messagingWorker.deleteMany({ where: { id } });
    },
  };
}
