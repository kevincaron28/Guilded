-- Raid kill refusals, pulls (wipes, longest pull, best boss health) and lockouts (raid-progress.ts, 10 Dec 2026).
CREATE TABLE "RaidKillRefusal" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "instanceId" INTEGER NOT NULL,
    "encounterId" INTEGER NOT NULL,
    "instanceName" TEXT NOT NULL,
    "bossName" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "lastAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RaidKillRefusal_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RaidKillRefusal_guildId_instanceId_encounterId_reason_key" ON "RaidKillRefusal"("guildId", "instanceId", "encounterId", "reason");
CREATE INDEX "RaidKillRefusal_lastAt_idx" ON "RaidKillRefusal"("lastAt");
ALTER TABLE "RaidKillRefusal" ADD CONSTRAINT "RaidKillRefusal_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "RaidPull" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "instanceId" INTEGER NOT NULL,
    "encounterId" INTEGER NOT NULL,
    "difficultyId" INTEGER NOT NULL DEFAULT 0,
    "instanceName" TEXT NOT NULL,
    "bossName" TEXT NOT NULL,
    "wipes" INTEGER NOT NULL DEFAULT 0,
    "longestSec" INTEGER,
    "bestPct" DOUBLE PRECISION,
    "firstPullAt" TIMESTAMP(3) NOT NULL,
    "lastPullAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RaidPull_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RaidPull_guildId_instanceId_encounterId_difficultyId_key" ON "RaidPull"("guildId", "instanceId", "encounterId", "difficultyId");
ALTER TABLE "RaidPull" ADD CONSTRAINT "RaidPull_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "RaidLockout" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "characterKey" TEXT NOT NULL,
    "instanceId" INTEGER NOT NULL,
    "difficultyId" INTEGER NOT NULL DEFAULT 0,
    "instanceName" TEXT NOT NULL,
    "killed" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "resetAt" TIMESTAMP(3) NOT NULL,
    "seenAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RaidLockout_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RaidLockout_guildId_characterKey_instanceId_difficultyId_key" ON "RaidLockout"("guildId", "characterKey", "instanceId", "difficultyId");
CREATE INDEX "RaidLockout_guildId_resetAt_idx" ON "RaidLockout"("guildId", "resetAt");
ALTER TABLE "RaidLockout" ADD CONSTRAINT "RaidLockout_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;
