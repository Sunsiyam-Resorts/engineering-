-- Replace all legacy authentication and invalidate existing sessions.
DELETE FROM "Session";
ALTER TABLE "Session" DROP CONSTRAINT "Session_credentialId_fkey";
DROP INDEX "Session_credentialId_idx";
ALTER TABLE "Session" DROP COLUMN "credentialId", DROP COLUMN "bootstrap";
DROP TABLE "Credential";
ALTER TABLE "User" DROP COLUMN "webauthnHandle", ADD COLUMN "phoneNumber" TEXT;
CREATE UNIQUE INDEX "User_phoneNumber_key" ON "User"("phoneNumber");
CREATE TABLE "SmsLoginChallenge" (
  "phoneNumber" TEXT PRIMARY KEY,
  "tokenHash" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "userId" UUID NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX "SmsLoginChallenge_tokenHash_key" ON "SmsLoginChallenge"("tokenHash");
CREATE INDEX "SmsLoginChallenge_expiresAt_idx" ON "SmsLoginChallenge"("expiresAt");
