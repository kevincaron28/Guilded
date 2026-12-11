-- Raids the bot creates from in-game guild calendar events (11 Dec 2026): the event's id, last seen and first missed scans.
ALTER TABLE "Raid" ADD COLUMN "gameEventRef" TEXT;
ALTER TABLE "Raid" ADD COLUMN "gameEventSeenAt" TIMESTAMP(3);
ALTER TABLE "Raid" ADD COLUMN "gameEventMissingAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "Raid_guildId_gameEventRef_key" ON "Raid"("guildId", "gameEventRef");
