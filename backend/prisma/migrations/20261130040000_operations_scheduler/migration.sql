ALTER TABLE "WorkOrder" ADD COLUMN "scheduledFor" DATE, ADD COLUMN "blockedReminderSentOn" DATE;
CREATE UNIQUE INDEX "WorkOrder_planId_scheduledFor_key" ON "WorkOrder"("planId", "scheduledFor");
CREATE INDEX "WorkOrder_blocked_reminders_idx" ON "WorkOrder"("blockedFollowUpAt", "blockedReminderSentOn") WHERE status = 'WAITING';
ALTER TABLE "Notification" ADD COLUMN "followUpDate" DATE;
CREATE TABLE "SchedulerState" (
  id TEXT PRIMARY KEY,
  "heartbeatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSucceededAt" TIMESTAMP(3),
  "lastErrorCode" TEXT
);
