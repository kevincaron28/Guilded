-- (15 Dec 2026) Raid chat congratulation cards (raid-cheers.ts): an officer switch, ON by default, and an optional channel.
ALTER TABLE "GuildSettings" ADD COLUMN "raidCheersEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "GuildSettings" ADD COLUMN "raidCheerChannelId" TEXT;
