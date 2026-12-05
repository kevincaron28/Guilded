-- Audit 2 Dec 2026: the companion standings answer reads a guild's runs stored in the last days ("createdAt" >= since, newest first).
CREATE INDEX IF NOT EXISTS "DungeonRun_guildId_createdAt_idx" ON "DungeonRun"("guildId", "createdAt");
