-- (10.0) Per-role dungeon grades (role-grades.ts): a 0-100 grade for each player's run, compared with the same role in the same dungeon and season.
ALTER TABLE "DungeonRunPlayer" ADD COLUMN "roleGrade" INTEGER;
ALTER TABLE "DungeonRunPlayer" ADD COLUMN "roleGradeOf" INTEGER;
