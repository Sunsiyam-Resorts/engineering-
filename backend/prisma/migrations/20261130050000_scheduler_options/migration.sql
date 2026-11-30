ALTER TABLE "MaintenancePlan" ADD COLUMN "defaultTechnicianId" UUID;
ALTER TABLE "MaintenancePlan" ADD CONSTRAINT "MaintenancePlan_defaultTechnicianId_fkey" FOREIGN KEY ("defaultTechnicianId") REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TABLE "OperationsSettings" (
  id TEXT PRIMARY KEY,
  "blockedReminderTime" TEXT NOT NULL DEFAULT '09:00' CHECK ("blockedReminderTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  "blockedReminderEveryDays" INTEGER NOT NULL DEFAULT 1 CHECK ("blockedReminderEveryDays" BETWEEN 1 AND 365),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
