-- Raid notification settings (22 December 2026): two phone switches for raid reminders and for raid changes or cancellations,
-- which now reach a phone only for raids its member signed up for. On by default. Additive only.
ALTER TABLE "MobileDevice" ADD COLUMN "raidReminders" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "MobileDevice" ADD COLUMN "raidChanges" BOOLEAN NOT NULL DEFAULT true;
