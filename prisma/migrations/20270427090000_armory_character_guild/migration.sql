-- (13 Dec 2026) Characters' guilds from Blizzard's Armory, and which public run rows were filled from it.
ALTER TABLE "PublicRunPlayer" ADD COLUMN "armoryGuildAt" TIMESTAMP(3);

CREATE TABLE "ArmoryCharacterGuild" (
    "nameKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "guild" TEXT,
    "fetchedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ArmoryCharacterGuild_pkey" PRIMARY KEY ("nameKey")
);

CREATE INDEX "ArmoryCharacterGuild_fetchedAt_idx" ON "ArmoryCharacterGuild"("fetchedAt");
