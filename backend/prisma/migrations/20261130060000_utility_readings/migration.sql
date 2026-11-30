CREATE TYPE "UtilityMeterKind" AS ENUM ('GENERATOR','WATER');
CREATE TYPE "UtilityMeterUnit" AS ENUM ('KW','M3','L');
CREATE TABLE "UtilityMeter" (
 id UUID PRIMARY KEY, code TEXT NOT NULL, name TEXT NOT NULL,
 kind "UtilityMeterKind" NOT NULL, unit "UtilityMeterUnit" NOT NULL,
 "assetId" UUID NOT NULL REFERENCES "Asset"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 active BOOLEAN NOT NULL DEFAULT true,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CHECK ((kind='GENERATOR' AND unit='KW') OR (kind='WATER' AND unit IN ('M3','L')))
);
CREATE UNIQUE INDEX "UtilityMeter_code_key" ON "UtilityMeter"(code);
CREATE INDEX "UtilityMeter_assetId_idx" ON "UtilityMeter"("assetId");
CREATE TABLE "UtilityReading" (
 id UUID PRIMARY KEY,
 "meterId" UUID NOT NULL REFERENCES "UtilityMeter"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "observedAt" TIMESTAMP(3) NOT NULL, "slotAt" TIMESTAMP(3) NOT NULL,
 value DECIMAL(12,3) NOT NULL CHECK (value >= 0), note TEXT NOT NULL DEFAULT '',
 "recordedById" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "UtilityReading_meterId_slotAt_key" ON "UtilityReading"("meterId","slotAt");
CREATE INDEX "UtilityReading_meterId_observedAt_idx" ON "UtilityReading"("meterId","observedAt");
CREATE TABLE "UtilityReadingChange" (
 id UUID PRIMARY KEY,
 "readingId" UUID NOT NULL REFERENCES "UtilityReading"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 "actorId" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 before JSONB NOT NULL, after JSONB NOT NULL, reason TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "UtilityReadingChange_readingId_createdAt_idx" ON "UtilityReadingChange"("readingId","createdAt");
