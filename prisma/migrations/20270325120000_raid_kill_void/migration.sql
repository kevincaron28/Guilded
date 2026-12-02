-- Audit 2 December 2026, finding #1: raid kills can be voided by an officer or the bot owner, and the owner confirms raid bosses.
ALTER TABLE "RaidKill" ADD COLUMN "voidedAt" TIMESTAMP(3);
ALTER TABLE "RaidKill" ADD COLUMN "voidedBy" TEXT;
ALTER TABLE "RaidKill" ADD COLUMN "voidReason" TEXT;

CREATE TABLE "RaidBossKnown" (
    "instanceId" INTEGER NOT NULL,
    "encounterId" INTEGER NOT NULL,
    "instanceName" TEXT NOT NULL,
    "bossName" TEXT NOT NULL,
    "approvedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RaidBossKnown_pkey" PRIMARY KEY ("instanceId","encounterId")
);
