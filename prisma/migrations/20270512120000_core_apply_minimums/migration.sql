-- Application minimums per raid core (core card Officer menu) and the check stored on each application.
ALTER TABLE "RaidCore" ADD COLUMN "applyMinLevel" INTEGER;
ALTER TABLE "RaidCore" ADD COLUMN "applyMinItemLevel" INTEGER;
ALTER TABLE "RaidCore" ADD COLUMN "applyNeedEnchants" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Application" ADD COLUMN "requirementCheck" TEXT;
