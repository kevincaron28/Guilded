-- (1 Jan 2027, dungeon season titles, from Season 3) Who earned which title in a season: torchbearer, gatebreaker, deepwalker, timetamer,
-- legend, and the crown of the top three at the season's end. A new table only: nothing that exists is changed or filled in.
CREATE TABLE "DungeonTitle" (
  "id" TEXT NOT NULL,
  "gameEdition" TEXT NOT NULL DEFAULT 'forever',
  "season" INTEGER NOT NULL,
  "bracket" TEXT NOT NULL,
  "playerKey" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "points" INTEGER NOT NULL,
  "place" INTEGER,
  "runIds" TEXT[],
  "earnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedAt" TIMESTAMP(3),
  CONSTRAINT "DungeonTitle_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DungeonTitle_gameEdition_season_bracket_playerKey_title_key" ON "DungeonTitle"("gameEdition", "season", "bracket", "playerKey", "title");
CREATE INDEX "DungeonTitle_gameEdition_playerKey_idx" ON "DungeonTitle"("gameEdition", "playerKey");
