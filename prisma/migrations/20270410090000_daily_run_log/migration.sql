-- Daily Dungeon Run engine version 2 (docs/plans/DAILY_DUNGEON_RUN.md section 5): the run log the bot replays. Additive only.
ALTER TABLE "DailyDungeonRun" ADD COLUMN "log" TEXT;
