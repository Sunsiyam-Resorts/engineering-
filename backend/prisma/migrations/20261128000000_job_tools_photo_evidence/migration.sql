-- AlterTable
ALTER TABLE "ToolIssue" ADD COLUMN     "workOrderId" UUID;

-- CreateTable
CREATE TABLE "WorkPhoto" (
    "id" UUID NOT NULL,
    "workOrderId" UUID NOT NULL,
    "itemId" UUID,
    "authorId" UUID NOT NULL,
    "caption" TEXT NOT NULL,
    "content" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),
    "locked" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "WorkPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WorkPhoto_workOrderId_createdAt_idx" ON "WorkPhoto"("workOrderId", "createdAt");

-- CreateIndex
CREATE INDEX "ToolIssue_workOrderId_idx" ON "ToolIssue"("workOrderId");

-- AddForeignKey
ALTER TABLE "ToolIssue" ADD CONSTRAINT "ToolIssue_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkPhoto" ADD CONSTRAINT "WorkPhoto_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkPhoto" ADD CONSTRAINT "WorkPhoto_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "WorkOrderItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkPhoto" ADD CONSTRAINT "WorkPhoto_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

