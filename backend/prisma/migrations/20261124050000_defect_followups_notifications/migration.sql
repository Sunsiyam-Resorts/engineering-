-- AlterTable
ALTER TABLE "MaintenancePlan" ADD COLUMN     "managerId" UUID;

-- AlterTable
ALTER TABLE "WorkOrder" ADD COLUMN     "managerId" UUID,
ADD COLUMN     "sourceFinding" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "sourceItemId" UUID;

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "recipientId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "workOrderId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3),

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Notification_recipientId_readAt_createdAt_idx" ON "Notification"("recipientId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_workOrderId_idx" ON "Notification"("workOrderId");

-- CreateIndex
CREATE INDEX "WorkOrder_sourceItemId_idx" ON "WorkOrder"("sourceItemId");

-- CreateIndex
CREATE INDEX "WorkOrder_managerId_idx" ON "WorkOrder"("managerId");

-- AddForeignKey
ALTER TABLE "MaintenancePlan" ADD CONSTRAINT "MaintenancePlan_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_sourceItemId_fkey" FOREIGN KEY ("sourceItemId") REFERENCES "WorkOrderItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkOrder" ADD CONSTRAINT "WorkOrder_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Only one active corrective job per recorded defect; terminal jobs stay in history.
CREATE UNIQUE INDEX "WorkOrder_one_active_defect" ON "WorkOrder" ("sourceItemId") WHERE "sourceItemId" IS NOT NULL AND status IN ('OPEN', 'IN_PROGRESS');
