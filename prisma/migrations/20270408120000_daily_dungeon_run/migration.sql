-- Daily Dungeon Run (docs/plans/DAILY_DUNGEON_RUN.md, 6 December 2026). Additive only: one new table.
CREATE TABLE "DailyDungeonRun" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "engineVersion" INTEGER NOT NULL,
    "picks" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "finished" BOOLEAN NOT NULL DEFAULT false,
    "won" BOOLEAN NOT NULL DEFAULT false,
    "rooms" INTEGER NOT NULL DEFAULT 0,
    "hero" TEXT,
    "score" INTEGER NOT NULL DEFAULT 0,
    "rounds" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    CONSTRAINT "DailyDungeonRun_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DailyDungeonRun_memberId_day_key" ON "DailyDungeonRun"("memberId", "day");
CREATE INDEX "DailyDungeonRun_guildId_day_idx" ON "DailyDungeonRun"("guildId", "day");
ALTER TABLE "DailyDungeonRun" ADD CONSTRAINT "DailyDungeonRun_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DailyDungeonRun" ADD CONSTRAINT "DailyDungeonRun_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
