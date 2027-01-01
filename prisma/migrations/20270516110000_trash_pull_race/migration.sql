-- Trash Pull's weekly crypt race (services/trash-pull-race.ts): each week's crypt, the players' counted tries, and their best three added up.
CREATE TABLE "TrashPullRace" (
    "week" TEXT NOT NULL,
    "seed" INTEGER NOT NULL,
    "hero" TEXT NOT NULL,

    CONSTRAINT "TrashPullRace_pkey" PRIMARY KEY ("week")
);
CREATE TABLE "TrashPullRaceTry" (
    "id" TEXT NOT NULL,
    "week" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "n" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "score" INTEGER,
    "opening" TEXT,

    CONSTRAINT "TrashPullRaceTry_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TrashPullRaceTry_week_playerId_n_key" ON "TrashPullRaceTry"("week", "playerId", "n");
CREATE INDEX "TrashPullRaceTry_week_opening_idx" ON "TrashPullRaceTry"("week", "opening");
CREATE INDEX "TrashPullRaceTry_playerId_idx" ON "TrashPullRaceTry"("playerId");
CREATE TABLE "TrashPullRaceEntry" (
    "week" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "best" INTEGER[],
    "total" INTEGER NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrashPullRaceEntry_pkey" PRIMARY KEY ("week", "playerId")
);
CREATE INDEX "TrashPullRaceEntry_week_total_idx" ON "TrashPullRaceEntry"("week", "total");
CREATE INDEX "TrashPullRaceEntry_playerId_idx" ON "TrashPullRaceEntry"("playerId");
