import { readConfig } from "../config.js";
import { createDatabase } from "../database/client.js";
import { createRedis } from "../database/redis.js";
import { AuthService } from "../auth/auth.service.js";
import { initializeIntegrationKey } from "../security/integration-secrets.js";
import { startNotificationRuntime } from "../notifications/notification-runtime.js";
const config = readConfig();
try {
  await initializeIntegrationKey(config);
} catch {
  console.error(
    "Integration encryption is unavailable; check the private server key.",
  );
}
const db = createDatabase(config.DATABASE_URL),
  redis = createRedis(config.REDIS_URL);
await db.$connect();
const runtime = startNotificationRuntime(
  new AuthService(db, redis.store, config),
);
async function shutdown() {
  await runtime.stop();
  await db.$disconnect();
  process.exit(0);
}
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
console.log(
  "Notification worker is running and watching Administration settings.",
);
await runtime.done;
