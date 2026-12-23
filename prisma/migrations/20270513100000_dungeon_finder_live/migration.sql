-- Live dungeon finder stage 1 (docs/plans/DUNGEON_FINDER_STAGE1.md): optional listing fields, the character on a signup,
-- a character's ruleset when its realm does not say, and the phone's group finder pushes. Additive only.
ALTER TABLE "DungeonGroup" ADD COLUMN "dungeonKey" TEXT;
ALTER TABLE "DungeonGroup" ADD COLUMN "dungeonName" TEXT;
ALTER TABLE "DungeonGroup" ADD COLUMN "leaderCharacterId" TEXT;
ALTER TABLE "DungeonGroup" ADD COLUMN "ruleset" TEXT;
ALTER TABLE "DungeonGroup" ADD COLUMN "faction" TEXT;
ALTER TABLE "DungeonGroup" ADD COLUMN "hardcore" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DungeonGroup" ADD COLUMN "minRating" INTEGER;
ALTER TABLE "DungeonGroup" ADD COLUMN "minGrade" INTEGER;
ALTER TABLE "DungeonGroup" ADD COLUMN "voiceOptional" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DungeonGroup" ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'GUILD';
ALTER TABLE "DungeonGroupSignup" ADD COLUMN "characterId" TEXT;
ALTER TABLE "Character" ADD COLUMN "ruleset" TEXT;
ALTER TABLE "MobileDevice" ADD COLUMN "groupJoins" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "MobileDevice" ADD COLUMN "groupAccepted" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "MobileDevice" ADD COLUMN "groupFull" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "MobileDevice" ADD COLUMN "groupMatches" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "MobileDevice" ADD COLUMN "groupFilter" JSONB;
