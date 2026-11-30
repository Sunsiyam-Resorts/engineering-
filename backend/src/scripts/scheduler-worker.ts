import { readConfig } from "../config.js";
import { createDatabase } from "../database/client.js";
import { createRedis } from "../database/redis.js";
import { AuthService } from "../auth/auth.service.js";
import { startSchedulerRuntime } from "../scheduler/scheduler-runtime.js";
const config=readConfig(), db=createDatabase(config.DATABASE_URL);
await db.$connect();
// Scheduling and durable notification creation use PostgreSQL; no Redis connection is needed.
const runtime=startSchedulerRuntime(new AuthService(db,createRedis(config.REDIS_URL).store,config));
async function shutdown(){await runtime.stop();await db.$disconnect();process.exit(0);}
process.once("SIGINT",()=>void shutdown());process.once("SIGTERM",()=>void shutdown());
console.log("Operations scheduler is creating due maintenance and blocked follow-up reminders.");
await runtime.done;
