-- GoldCandle price alerts on Discord (7 December 2026, /craft market alert). Additive: one new table.
CREATE TABLE "GoldCandleAlert" (
    "id" TEXT NOT NULL,
    "discordUserId" TEXT NOT NULL,
    "guildId" TEXT,
    "region" TEXT NOT NULL,
    "house" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,
    "itemName" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "op" TEXT NOT NULL,
    "price" BIGINT NOT NULL,
    "lang" TEXT NOT NULL DEFAULT 'en',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firedAt" TIMESTAMP(3),
    "firedValue" BIGINT,
    "delivered" BOOLEAN,
    CONSTRAINT "GoldCandleAlert_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "GoldCandleAlert_discordUserId_idx" ON "GoldCandleAlert"("discordUserId");
CREATE INDEX "GoldCandleAlert_active_idx" ON "GoldCandleAlert"("active");
