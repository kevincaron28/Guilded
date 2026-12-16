-- (16 Dec 2026, roadmap G7) The avoidable damage each player took in a dungeon run (the game's damage meter type 8), for role grades.
-- Optional: null when not known (older addons), 0 when none was taken.
ALTER TABLE "DungeonRunPlayer" ADD COLUMN "meterAvoidable" INTEGER;
