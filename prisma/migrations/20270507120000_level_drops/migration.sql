-- (20 Dec 2026) Race to 60: since when a character's reported level has been below the stored one. A drop that comes back is an old
-- report, not levels gained.
ALTER TABLE "LevelRaceEntry" ADD COLUMN "lowerSince" TIMESTAMP(3);
