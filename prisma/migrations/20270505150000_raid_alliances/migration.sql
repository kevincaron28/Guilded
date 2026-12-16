-- AlterTable
ALTER TABLE "Raid" ADD COLUMN     "allianceId" TEXT;

-- CreateTable
CREATE TABLE "RaidAlliance" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hostGuildId" TEXT NOT NULL,
    "inviteHash" TEXT,
    "inviteExpiresAt" TIMESTAMP(3),
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RaidAlliance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RaidAllianceGuild" (
    "allianceId" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "joinedBy" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RaidAllianceGuild_pkey" PRIMARY KEY ("allianceId","guildId")
);

-- CreateTable
CREATE TABLE "RaidAlliancePost" (
    "raidId" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,

    CONSTRAINT "RaidAlliancePost_pkey" PRIMARY KEY ("raidId","guildId")
);

-- CreateTable
CREATE TABLE "RaidAllianceSignup" (
    "id" TEXT NOT NULL,
    "raidId" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "characterId" TEXT,
    "characterName" TEXT,
    "className" TEXT,
    "role" "RaidRole" NOT NULL DEFAULT 'DPS',
    "status" "RaidSignupStatus" NOT NULL DEFAULT 'SIGNED_UP',
    "signedUpAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RaidAllianceSignup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RaidAllianceAttendance" (
    "raidId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "status" "RaidAttendanceStatus" NOT NULL,
    "recordedBy" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RaidAllianceAttendance_pkey" PRIMARY KEY ("raidId","memberId")
);

-- CreateTable
CREATE TABLE "RaidAllianceLoot" (
    "id" TEXT NOT NULL,
    "allianceId" TEXT NOT NULL,
    "raidId" TEXT,
    "raidTitle" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "memberId" TEXT,
    "playerName" TEXT NOT NULL,
    "itemName" TEXT NOT NULL,
    "bossName" TEXT,
    "recordedBy" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RaidAllianceLoot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RaidAlliance_inviteHash_key" ON "RaidAlliance"("inviteHash");

-- CreateIndex
CREATE INDEX "RaidAlliance_hostGuildId_idx" ON "RaidAlliance"("hostGuildId");

-- CreateIndex
CREATE UNIQUE INDEX "RaidAllianceGuild_guildId_key" ON "RaidAllianceGuild"("guildId");

-- CreateIndex
CREATE INDEX "RaidAllianceSignup_raidId_status_idx" ON "RaidAllianceSignup"("raidId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "RaidAllianceSignup_raidId_memberId_key" ON "RaidAllianceSignup"("raidId", "memberId");

-- CreateIndex
CREATE INDEX "RaidAllianceLoot_allianceId_recordedAt_idx" ON "RaidAllianceLoot"("allianceId", "recordedAt");

-- CreateIndex
CREATE INDEX "RaidAllianceLoot_memberId_idx" ON "RaidAllianceLoot"("memberId");

-- AddForeignKey
ALTER TABLE "Raid" ADD CONSTRAINT "Raid_allianceId_fkey" FOREIGN KEY ("allianceId") REFERENCES "RaidAlliance"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidAlliance" ADD CONSTRAINT "RaidAlliance_hostGuildId_fkey" FOREIGN KEY ("hostGuildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidAllianceGuild" ADD CONSTRAINT "RaidAllianceGuild_allianceId_fkey" FOREIGN KEY ("allianceId") REFERENCES "RaidAlliance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidAllianceGuild" ADD CONSTRAINT "RaidAllianceGuild_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidAlliancePost" ADD CONSTRAINT "RaidAlliancePost_raidId_fkey" FOREIGN KEY ("raidId") REFERENCES "Raid"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidAlliancePost" ADD CONSTRAINT "RaidAlliancePost_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidAllianceSignup" ADD CONSTRAINT "RaidAllianceSignup_raidId_fkey" FOREIGN KEY ("raidId") REFERENCES "Raid"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidAllianceSignup" ADD CONSTRAINT "RaidAllianceSignup_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidAllianceSignup" ADD CONSTRAINT "RaidAllianceSignup_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidAllianceSignup" ADD CONSTRAINT "RaidAllianceSignup_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidAllianceAttendance" ADD CONSTRAINT "RaidAllianceAttendance_raidId_fkey" FOREIGN KEY ("raidId") REFERENCES "Raid"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidAllianceAttendance" ADD CONSTRAINT "RaidAllianceAttendance_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidAllianceLoot" ADD CONSTRAINT "RaidAllianceLoot_allianceId_fkey" FOREIGN KEY ("allianceId") REFERENCES "RaidAlliance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

