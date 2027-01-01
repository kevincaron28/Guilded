-- An optional planned end for raids (Kevin, 31 December 2026). Raids already posted have none and stay as they are.
ALTER TABLE "Raid" ADD COLUMN "plannedEndAt" TIMESTAMP(3);
