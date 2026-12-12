-- Review hold for very fast dungeon runs (12 December 2026 scoring review): when an officer or the owner approved such a run.
ALTER TABLE "DungeonRun" ADD COLUMN "reviewedAt" TIMESTAMP(3);
ALTER TABLE "PublicRun" ADD COLUMN "reviewedAt" TIMESTAMP(3);
