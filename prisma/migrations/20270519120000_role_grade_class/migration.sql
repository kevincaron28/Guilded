-- (31 Dec 2026, role grades version 4) How many of the runs a role grade was compared with were of the player's own class, counted up to 20.
-- Optional: null on a grade from before version 4; the next regrade (every 15 minutes) fills the current season.
ALTER TABLE "DungeonRunPlayer" ADD COLUMN "roleGradeClassOf" INTEGER;
