-- (28 Dec 2026) One recap channel, off by default: the race to 60 shares the weekly report channel; where it was before is kept to undo it.
ALTER TABLE "GuildSettings" ADD COLUMN "recapChannelEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "GuildSettings" ADD COLUMN "recapOldRaceChannelId" TEXT;
ALTER TABLE "GuildSettings" ADD COLUMN "recapOldRaceMessageId" TEXT;
