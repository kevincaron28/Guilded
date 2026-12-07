-- GoldCandle "My trading": one Guilded Market ledger summary per Discord account.
CREATE TABLE "MarketLedger" (
    "discordUserId" TEXT NOT NULL,
    "readKey" TEXT NOT NULL,
    "data" JSONB,
    "uploadedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketLedger_pkey" PRIMARY KEY ("discordUserId")
);
CREATE UNIQUE INDEX "MarketLedger_readKey_key" ON "MarketLedger"("readKey");
