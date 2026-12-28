-- A raid core's own strategies channel (owner, 28 December 2026). Empty for every existing core: the channel is made with a new core,
-- or when an officer presses "Create channels & role" in /core edit.
ALTER TABLE "RaidCore" ADD COLUMN "strategyChannelId" TEXT;
ALTER TABLE "RaidCore" ADD COLUMN "strategyMessageId" TEXT;

CREATE TABLE "RaidCoreStrategy" (
    "id" TEXT NOT NULL,
    "coreId" TEXT NOT NULL,
    "raidKey" TEXT NOT NULL,
    "bossKey" TEXT NOT NULL,
    "messageId" TEXT,
    "plan" TEXT NOT NULL DEFAULT '',
    "planAt" TIMESTAMP(3),

    CONSTRAINT "RaidCoreStrategy_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RaidCoreStrategy_coreId_raidKey_bossKey_key" ON "RaidCoreStrategy"("coreId", "raidKey", "bossKey");

ALTER TABLE "RaidCoreStrategy" ADD CONSTRAINT "RaidCoreStrategy_coreId_fkey" FOREIGN KEY ("coreId") REFERENCES "RaidCore"("id") ON DELETE CASCADE ON UPDATE CASCADE;
