-- Per-player numbers from the game's damage meter (9.6.11): stage 1 of per-role dungeon scoring. Display only; no score reads them yet.
ALTER TABLE "DungeonRun" ADD COLUMN "meterSec" INTEGER;
ALTER TABLE "DungeonRunPlayer" ADD COLUMN "meterDamage" INTEGER;
ALTER TABLE "DungeonRunPlayer" ADD COLUMN "meterHealing" INTEGER;
ALTER TABLE "DungeonRunPlayer" ADD COLUMN "meterTaken" INTEGER;
ALTER TABLE "DungeonRunPlayer" ADD COLUMN "meterInterrupts" INTEGER;
ALTER TABLE "DungeonRunPlayer" ADD COLUMN "meterDispels" INTEGER;
