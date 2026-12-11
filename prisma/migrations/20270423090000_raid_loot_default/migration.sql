-- (11 Dec 2026) Raids whose loot method nobody picked show the default with "check with the raid leader".
ALTER TABLE "Raid" ADD COLUMN "lootDefault" BOOLEAN NOT NULL DEFAULT false;
-- Open raids already made from in-game events with no Loot: line in their description took the default.
UPDATE "Raid" SET "lootDefault" = true
WHERE "open" = true AND "gameEventRef" IS NOT NULL AND "lootMethod" = 'MS_OS_PLUS1'
  AND COALESCE("description", '') !~* '(loot|butin)\s*:';
