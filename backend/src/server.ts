import { startSchedulerRuntime } from "./scheduler/scheduler-runtime.js";
import { initializeIntegrationKey } from "./security/integration-secrets.js";
import { startNotificationRuntime } from "./notifications/notification-runtime.js";
import { readConfig } from "./config.js";
import { createDatabase } from "./database/client.js";
import { createRedis } from "./database/redis.js";
import { AuthService } from "./auth/auth.service.js";
import { createApp } from "./app.js";
const config = readConfig();
try {
  await initializeIntegrationKey(config);
} catch {
  console.error(
    "Integration encryption is unavailable; Telegram setup is disabled until the private server key is fixed.",
  );
}
const db = createDatabase(config.DATABASE_URL);
const redis = createRedis(config.REDIS_URL);
await db.$connect();
await redis.client.connect();
const auth = new AuthService(db, redis.store, config);
const notifications =
  (config.RUN_NOTIFICATION_WORKER ?? config.NODE_ENV === "development")
    ? startNotificationRuntime(auth)
    : null;
const scheduler = (config.RUN_SCHEDULER ?? true) ? startSchedulerRuntime(auth) : null;
const server = createApp(auth).listen(config.PORT, "0.0.0.0", () =>
  console.log(`Authentication API listening on ${config.PORT}`),
);
async function shutdown() {
  server.close(async () => {
    await notifications?.stop();
    await scheduler?.stop();
    await redis.client.quit();
    await db.$disconnect();
    process.exit(0);
  });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
