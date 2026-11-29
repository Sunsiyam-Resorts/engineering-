-- CreateEnum
CREATE TYPE "TelegramDeliveryStatus" AS ENUM ('QUEUED', 'PROCESSING', 'ACCEPTED', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "TelegramContact" (
    "userId" UUID NOT NULL,
    "botId" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "username" TEXT,
    "optedIn" BOOLEAN NOT NULL DEFAULT true,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TelegramContact_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "TelegramLink" (
    "userId" UUID NOT NULL,
    "id" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "sessionHash" TEXT NOT NULL,
    "botUsername" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "chatId" TEXT,
    "botId" TEXT,
    "username" TEXT,

    CONSTRAINT "TelegramLink_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "TelegramDelivery" (
    "id" UUID NOT NULL,
    "notificationId" UUID NOT NULL,
    "botId" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "status" "TelegramDeliveryStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "leaseToken" TEXT,
    "providerMessageId" TEXT,
    "lastErrorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TelegramDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TelegramCursor" (
    "botId" TEXT NOT NULL,
    "nextUpdateId" BIGINT NOT NULL DEFAULT 0,
    "leaseUntil" TIMESTAMP(3),
    "leaseToken" TEXT,

    CONSTRAINT "TelegramCursor_pkey" PRIMARY KEY ("botId")
);

-- CreateIndex
CREATE UNIQUE INDEX "TelegramContact_botId_chatId_key" ON "TelegramContact"("botId", "chatId");

-- CreateIndex
CREATE UNIQUE INDEX "TelegramLink_id_key" ON "TelegramLink"("id");

-- CreateIndex
CREATE UNIQUE INDEX "TelegramLink_tokenHash_key" ON "TelegramLink"("tokenHash");

-- CreateIndex
CREATE INDEX "TelegramLink_expiresAt_idx" ON "TelegramLink"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "TelegramDelivery_notificationId_key" ON "TelegramDelivery"("notificationId");

-- CreateIndex
CREATE INDEX "TelegramDelivery_status_nextAttemptAt_idx" ON "TelegramDelivery"("status", "nextAttemptAt");

-- AddForeignKey
ALTER TABLE "TelegramContact" ADD CONSTRAINT "TelegramContact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TelegramLink" ADD CONSTRAINT "TelegramLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TelegramDelivery" ADD CONSTRAINT "TelegramDelivery_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;

