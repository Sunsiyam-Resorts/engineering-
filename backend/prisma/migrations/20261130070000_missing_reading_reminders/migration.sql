ALTER TABLE "UtilityMeter"
 ADD COLUMN "reminderEnabled" BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN "responsibleTechnicianId" UUID REFERENCES "User"("id") ON DELETE RESTRICT,
 ADD COLUMN "reminderFirstDueAt" TIMESTAMP(3),
 ADD COLUMN "readingEveryHours" INTEGER NOT NULL DEFAULT 1 CHECK ("readingEveryHours" BETWEEN 1 AND 8760),
 ADD COLUMN "reminderEveryMinutes" INTEGER NOT NULL DEFAULT 60 CHECK ("reminderEveryMinutes" BETWEEN 15 AND 10080),
 ADD COLUMN "reminderVersion" INTEGER NOT NULL DEFAULT 0,
 ADD COLUMN "lastRemindedAt" TIMESTAMP(3),
 ADD CONSTRAINT "UtilityMeter_reminder_configuration" CHECK (NOT "reminderEnabled" OR ("responsibleTechnicianId" IS NOT NULL AND "reminderFirstDueAt" IS NOT NULL));
ALTER TABLE "Notification" ALTER COLUMN "workOrderId" DROP NOT NULL,
 ADD COLUMN "meterId" UUID REFERENCES "UtilityMeter"("id") ON DELETE RESTRICT,
 ADD COLUMN "meterPeriodStart" TIMESTAMP(3), ADD COLUMN "meterPeriodEnd" TIMESTAMP(3), ADD COLUMN "meterScheduleVersion" INTEGER,
 ADD CONSTRAINT "Notification_one_target" CHECK (("workOrderId" IS NULL) <> ("meterId" IS NULL));
CREATE INDEX "Notification_meterId_idx" ON "Notification"("meterId");
