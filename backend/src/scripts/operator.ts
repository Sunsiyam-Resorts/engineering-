import { readConfig } from "../config.js";
import { createDatabase } from "../database/client.js";
import { phoneNumber } from "../auth/phone.js";
const config = readConfig(), db = createDatabase(config.DATABASE_URL);
try {
  const [command, value, phone] = process.argv.slice(2);
  if (command === "create-user" || command === "create-admin") {
    if (!value || !/^[a-zA-Z0-9._@-]{1,80}$/.test(value)) throw new Error("Provide a valid username");
    const number = phoneNumber.parse(phone);
    const user = await db.$transaction(async tx => {
      const created = await tx.user.create({ data: { username: value, phoneNumber: number,
        role: command === "create-admin" ? "ADMIN" : "TECHNICIAN" } });
      await tx.auditLog.create({ data: { event: "operator_user_created", targetUserId: created.id,
        ip: "local-operator", reason: created.role } });
      return created;
    });
    console.log(`User ID: ${user.id}`);
  } else if (command === "set-phone") {
    if (!value) throw new Error("Provide the staff username");
    const number = phoneNumber.parse(phone);
    await db.$transaction(async tx => {
      const user = await tx.user.update({ where: { username: value }, data: { phoneNumber: number, sessionsRevokedAt: new Date() } });
      await tx.smsLoginChallenge.deleteMany({ where: { userId: user.id } });
      await tx.auditLog.create({ data: { event: "operator_phone_changed", targetUserId: user.id, ip: "local-operator" } });
    });
    console.log("Login phone number saved; existing sessions ended.");
  } else if (command === "cleanup") {
    const now = new Date();
    await db.session.deleteMany({ where: { expiresAt: { lte: now } } });
    await db.smsLoginChallenge.deleteMany({ where: { expiresAt: { lte: now } } });
    await db.messagingWorker.deleteMany({ where: { heartbeatAt: { lt: new Date(Date.now() - 86400000) } } });
    await db.telegramLink.deleteMany({ where: { expiresAt: { lte: now } } });
    console.log("Expired sessions and login codes cleaned up.");
  } else throw new Error("Usage: npm run operator -- create-admin <username> <phone> | create-user <username> <phone> | set-phone <username> <phone> | cleanup");
} finally { await db.$disconnect(); }
