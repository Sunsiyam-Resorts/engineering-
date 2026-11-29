-- CreateEnum
CREATE TYPE "ToolServiceStatus" AS ENUM ('ACTIVE', 'MAINTENANCE', 'RETIRED');

-- CreateEnum
CREATE TYPE "ToolReturnCondition" AS ENUM ('GOOD', 'DAMAGED');

-- CreateTable
CREATE TABLE "Tool" (
    "id" UUID NOT NULL,
    "assetTag" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT '',
    "serialNumber" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "serviceStatus" "ToolServiceStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tool_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ToolIssue" (
    "id" UUID NOT NULL,
    "toolId" UUID NOT NULL,
    "staffId" UUID NOT NULL,
    "issuedById" UUID NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expectedReturnAt" DATE,
    "issueNote" TEXT NOT NULL DEFAULT '',
    "returnedAt" TIMESTAMP(3),
    "receivedById" UUID,
    "returnCondition" "ToolReturnCondition",
    "returnNote" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "ToolIssue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tool_assetTag_key" ON "Tool"("assetTag");

-- CreateIndex
CREATE INDEX "Tool_serviceStatus_idx" ON "Tool"("serviceStatus");

-- CreateIndex
CREATE INDEX "ToolIssue_toolId_issuedAt_idx" ON "ToolIssue"("toolId", "issuedAt");

-- CreateIndex
CREATE INDEX "ToolIssue_staffId_returnedAt_idx" ON "ToolIssue"("staffId", "returnedAt");

-- CreateIndex
CREATE INDEX "ToolIssue_returnedAt_expectedReturnAt_idx" ON "ToolIssue"("returnedAt", "expectedReturnAt");

-- AddForeignKey
ALTER TABLE "ToolIssue" ADD CONSTRAINT "ToolIssue_toolId_fkey" FOREIGN KEY ("toolId") REFERENCES "Tool"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ToolIssue" ADD CONSTRAINT "ToolIssue_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ToolIssue" ADD CONSTRAINT "ToolIssue_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ToolIssue" ADD CONSTRAINT "ToolIssue_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A physical tool can have only one outstanding issue.
CREATE UNIQUE INDEX "ToolIssue_one_open_per_tool" ON "ToolIssue"("toolId") WHERE "returnedAt" IS NULL;
ALTER TABLE "Tool" ADD CONSTRAINT "Tool_assetTag_uppercase" CHECK ("assetTag" = upper("assetTag"));
ALTER TABLE "ToolIssue" ADD CONSTRAINT "ToolIssue_return_integrity" CHECK (
  ("returnedAt" IS NULL AND "receivedById" IS NULL AND "returnCondition" IS NULL)
  OR ("returnedAt" IS NOT NULL AND "receivedById" IS NOT NULL AND "returnCondition" IS NOT NULL AND "returnedAt" >= "issuedAt")
);
