CREATE TYPE "BlockedReason" AS ENUM ('PARTS', 'ACCESS', 'SPECIALIST', 'SHUTDOWN', 'OTHER');

ALTER TABLE "WorkOrder"
  ADD COLUMN "blockedReason" "BlockedReason",
  ADD COLUMN "blockedOwnerId" UUID,
  ADD COLUMN "blockedFollowUpAt" DATE;

ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_blockedOwnerId_fkey"
  FOREIGN KEY ("blockedOwnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "WorkOrder_status_blockedFollowUpAt_idx" ON "WorkOrder"("status", "blockedFollowUpAt");
CREATE INDEX "WorkOrder_blockedOwnerId_idx" ON "WorkOrder"("blockedOwnerId");
