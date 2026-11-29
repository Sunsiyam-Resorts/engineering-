import { readConfig } from "../config.js";
import { createDatabase } from "../database/client.js";
import { createRedis } from "../database/redis.js";
import { opaqueToken } from "../auth/challenges.js";
import { hashToken } from "../sessions/session.service.js";
const config = readConfig();
const db = createDatabase(config.DATABASE_URL);
const redis = createRedis(config.REDIS_URL);
try {
  const [command, value] = process.argv.slice(2);
  if (command === "create-user" || command === "create-admin") {
    if (!value || !/^[a-zA-Z0-9._@-]{1,80}$/.test(value))
      throw new Error("Provide a username (1–80 letters, numbers, . _ @ -)");
    const user = await db.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          username: value,
          role: command === "create-admin" ? "ADMIN" : "TECHNICIAN",
          webauthnHandle: opaqueToken(),
        },
      });
      await tx.auditLog.create({
        data: {
          event: "operator_user_created",
          targetUserId: created.id,
          ip: "local-operator",
          reason: created.role,
        },
      });
      return created;
    });
    console.log(`User ID: ${user.id}`);
  } else if (command === "setup-ticket") {
    if (!value) throw new Error("Provide the administrator user ID");
    const user = await db.user.findUnique({ where: { id: value } });
    if (!user?.active || user.role !== "ADMIN")
      throw new Error("An active administrator is required");
    await redis.client.connect();
    const ticket = opaqueToken();
    await db.auditLog.create({
      data: {
        event: "operator_setup_issued",
        actorId: user.id,
        ip: "local-operator",
      },
    });
    await redis.store.put("bootstrap:" + hashToken(ticket), user.id, 300);
    console.log(
      `One-use administrator setup link (expires in 5 minutes):\n${config.APP_ORIGIN}/setup#${ticket}\nTreat this URL as a password. Open it only on the trusted enrollment device.`,
    );
  } else if (command === "cleanup") {
    const result = await db.session.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    });
    await db.messagingWorker.deleteMany({where:{heartbeatAt:{lt:new Date(Date.now()-86400000)}}});
    await db.telegramLink.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    });
    console.log(
      `Deleted ${result.count} expired sessions and cleaned up expired Telegram connection requests`,
    );
  } else
    throw new Error(
      "Usage: npm run operator -- create-admin <username> | create-user <username> | setup-ticket <admin-id> | cleanup",
    );
} finally {
  if (redis.client.isOpen) await redis.client.quit();
  await db.$disconnect();
}
