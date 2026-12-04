-- Raid sign-up extras (4 December 2026): remembered raid role, Remind me, officer switches.
ALTER TABLE "Member" ADD COLUMN "signupRole" "RaidRole";
ALTER TABLE "Character" ADD COLUMN "raidRole" "RaidRole";
ALTER TABLE "GuildSettings" ADD COLUMN "raidRemindMe" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "GuildSettings" ADD COLUMN "raidClassRole" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "RaidDmReminder" (
    "raidId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    CONSTRAINT "RaidDmReminder_pkey" PRIMARY KEY ("raidId","memberId")
);
CREATE INDEX "RaidDmReminder_sentAt_idx" ON "RaidDmReminder"("sentAt");
ALTER TABLE "RaidDmReminder" ADD CONSTRAINT "RaidDmReminder_raidId_fkey" FOREIGN KEY ("raidId") REFERENCES "Raid"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RaidDmReminder" ADD CONSTRAINT "RaidDmReminder_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
