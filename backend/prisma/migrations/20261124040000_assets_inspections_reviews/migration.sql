-- CreateEnum
CREATE TYPE "InspectionResult" AS ENUM ('OK', 'DEFECT', 'NA');

-- CreateEnum
CREATE TYPE "ReviewStage" AS ENUM ('TECHNICIAN', 'SUPERVISOR', 'MANAGEMENT');

-- AlterTable
ALTER TABLE "MaintenanceItem" ADD COLUMN     "readingUnit" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "MaintenancePlan" ADD COLUMN     "assetId" UUID;

-- AlterTable
ALTER TABLE "WorkOrder" ADD COLUMN     "approvalRequired" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "assetId" UUID;

-- AlterTable
ALTER TABLE "WorkOrderItem" ADD COLUMN     "actions" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "reading" DOUBLE PRECISION,
ADD COLUMN     "readingUnit" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "result" "InspectionResult";

-- CreateTable
CREATE TABLE "Asset" (
    "id" UUID NOT NULL,
    "assetTag" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT NOT NULL DEFAULT '',
    "department" TEXT NOT NULL DEFAULT '',
    "manufacturer" TEXT NOT NULL DEFAULT '',
    "model" TEXT NOT NULL DEFAULT '',
    "serialNumber" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkReview" (
    "id" UUID NOT NULL,
    "workOrderId" UUID NOT NULL,
    "stage" "ReviewStage" NOT NULL,
    "actorId" UUID NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Asset_assetTag_key" ON "Asset"("assetTag");

-- CreateIndex
CREATE UNIQUE INDEX "WorkReview_workOrderId_stage_key" ON "WorkReview"("workOrderId", "stage");

-- AddForeignKey
ALTER TABLE "WorkReview" ADD CONSTRAINT "WorkReview_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkReview" ADD CONSTRAINT "WorkReview_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenancePlan" ADD CONSTRAINT "MaintenancePlan_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Preserve the meaning of existing completed checkbox results.
UPDATE "WorkOrderItem" SET result = 'OK' WHERE checked = true;
CREATE UNIQUE INDEX "WorkReview_independent_actors" ON "WorkReview" ("workOrderId", "actorId");
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_tag_format" CHECK ("assetTag" ~ '^[A-Z0-9][A-Z0-9._/\-]*$');
