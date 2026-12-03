-- Unranked dungeon runs that set nothing are not posted to Discord unless an officer asks (/officer dungeon announce unranked).
ALTER TABLE "GuildSettings" ADD COLUMN "dungeonUnrankedPosts" BOOLEAN NOT NULL DEFAULT false;
