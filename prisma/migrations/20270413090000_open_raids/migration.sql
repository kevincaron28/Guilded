-- Open raids (December 2026): a guild raid with no core, a loot method and a volunteer leader.
ALTER TABLE "Raid" ADD COLUMN "open" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Raid" ADD COLUMN "lootMethod" TEXT;
ALTER TABLE "Raid" ADD COLUMN "leaderMemberId" TEXT;
ALTER TABLE "Raid" ADD COLUMN "leaderPromptAt" TIMESTAMP(3);
ALTER TABLE "Raid" ADD CONSTRAINT "Raid_leaderMemberId_fkey" FOREIGN KEY ("leaderMemberId") REFERENCES "Member"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Raid_open_status_scheduledAt_idx" ON "Raid"("open", "status", "scheduledAt");
