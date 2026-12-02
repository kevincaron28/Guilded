-- Per-core officer channel and the common Raider role (2 December 2026).
ALTER TABLE "RaidCore" ADD COLUMN "officerChannelId" TEXT;
ALTER TABLE "GuildSettings" ADD COLUMN "raiderRoleId" TEXT;
ALTER TABLE "GuildSettings" ADD COLUMN "raiderRoleManaged" BOOLEAN NOT NULL DEFAULT false;
