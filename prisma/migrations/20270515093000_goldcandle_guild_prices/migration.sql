-- GoldCandle prices shared between guildmates (GP8): the freshest scan price per item, per Guilded server and auction house.
CREATE TABLE "GuildMarketPrices" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "house" INTEGER NOT NULL,
    "items" JSONB NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuildMarketPrices_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GuildMarketPrices_guildId_region_house_key" ON "GuildMarketPrices"("guildId", "region", "house");
