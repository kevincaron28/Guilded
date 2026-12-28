-- (28 Dec 2026) Old cards leave the hall-of-fame channel, off by default; and officers can choose where the promotion cards go.
ALTER TABLE "CommunityHonors" ADD COLUMN "cleanupEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "CommunityHonors" ADD COLUMN "cleanupKeepDays" INTEGER NOT NULL DEFAULT 2;
ALTER TABLE "GuildSettings" ADD COLUMN "promotionCongratsChannelId" TEXT;
