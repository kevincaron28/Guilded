-- (20 Dec 2026) Old ordinary dungeon run posts leave the dungeon runs channel after two weeks. Off by default.
ALTER TABLE "GuildSettings" ADD COLUMN "dungeonPostCleanupEnabled" BOOLEAN NOT NULL DEFAULT false;
