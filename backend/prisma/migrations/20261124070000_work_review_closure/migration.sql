-- CreateEnum
CREATE TYPE "AssetCondition" AS ENUM ('UNKNOWN', 'IN_SERVICE', 'RESTRICTED', 'OUT_OF_SERVICE');

-- CreateEnum
CREATE TYPE "ReviewDecision" AS ENUM ('APPROVED', 'RETURNED');

-- AlterEnum
ALTER TYPE "WorkStatus" ADD VALUE 'WAITING';

-- DropIndex
DROP INDEX "WorkReview_independent_actors";

-- DropIndex
DROP INDEX "WorkReview_workOrderId_stage_key";

-- AlterTable
ALTER TABLE "Asset" ADD COLUMN     "condition" "AssetCondition" NOT NULL DEFAULT 'UNKNOWN';

-- AlterTable
ALTER TABLE "WorkOrder" ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "reviewRound" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "scheduleAdvancedAt" TIMESTAMP(3),
ADD COLUMN     "submittedById" UUID,
ADD COLUMN     "supervisedById" UUID,
ADD COLUMN     "waitingReason" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "WorkReview" ADD COLUMN     "decision" "ReviewDecision" NOT NULL DEFAULT 'APPROVED',
ADD COLUMN     "round" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "snapshot" JSONB;

-- CreateTable
CREATE TABLE "AssetConditionChange" (
    "id" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "from" "AssetCondition" NOT NULL,
    "to" "AssetCondition" NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetConditionChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssetConditionChange_assetId_createdAt_idx" ON "AssetConditionChange"("assetId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WorkReview_workOrderId_round_stage_key" ON "WorkReview"("workOrderId", "round", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "WorkReview_independent_actors" ON "WorkReview"("workOrderId", "round", "actorId");

-- AddForeignKey
ALTER TABLE "AssetConditionChange" ADD CONSTRAINT "AssetConditionChange_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetConditionChange" ADD CONSTRAINT "AssetConditionChange_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Preserve historical acknowledgments and recurrence dates without fabricating approvals.
UPDATE "WorkOrder" w SET "closedAt" = r."createdAt" FROM "WorkReview" r WHERE r."workOrderId"=w.id AND r.stage='MANAGEMENT' AND w.status='COMPLETED';
UPDATE "WorkOrder" SET "closedAt"="completedAt" WHERE status='COMPLETED' AND "approvalRequired"=false;
UPDATE "WorkOrder" w SET "submittedById"=r."actorId" FROM "WorkReview" r WHERE r."workOrderId"=w.id AND r.stage='TECHNICIAN';
UPDATE "WorkOrder" w SET "supervisedById"=r."actorId" FROM "WorkReview" r WHERE r."workOrderId"=w.id AND r.stage='SUPERVISOR';
UPDATE "WorkOrder" SET "scheduleAdvancedAt"="completedAt" WHERE "planId" IS NOT NULL AND "completedAt" IS NOT NULL;
