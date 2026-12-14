-- (14 Dec 2026) Release posts in each server's announcements channel: which feed entries were posted, and the officers' off switch.
ALTER TABLE "GuildSettings" ADD COLUMN "announcedReleases" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "GuildSettings" ADD COLUMN "releasePostsEnabled" BOOLEAN NOT NULL DEFAULT true;
