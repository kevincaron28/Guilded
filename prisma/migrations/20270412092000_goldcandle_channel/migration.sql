-- GoldCandle market channel (7 December 2026): an optional /setup channel where the bot posts GoldCandle's auction house
-- recaps. Additive: new nullable or defaulted columns only, so the running code works on the new schema.
ALTER TABLE "GuildSettings" ADD COLUMN "goldCandleChannelId" TEXT;
ALTER TABLE "GuildSettings" ADD COLUMN "goldCandleRegion" TEXT NOT NULL DEFAULT 'us';
ALTER TABLE "GuildSettings" ADD COLUMN "goldCandleHouse" INTEGER NOT NULL DEFAULT 113;
ALTER TABLE "GuildSettings" ADD COLUMN "goldCandlePosted" JSONB;
