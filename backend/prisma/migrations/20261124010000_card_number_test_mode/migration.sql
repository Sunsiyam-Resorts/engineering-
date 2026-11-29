ALTER TABLE "Credential" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'WEBAUTHN';
ALTER TABLE "Credential" ADD COLUMN "cardNumberDigest" TEXT;
CREATE UNIQUE INDEX "Credential_cardNumberDigest_key" ON "Credential"("cardNumberDigest");
