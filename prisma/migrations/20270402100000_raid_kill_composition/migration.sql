-- Per-raid boards (December 2026): the raid group's class and role counts at a kill, when the addon (9.5.12+) sent them.
-- Nullable: older addons and companions send none, and earlier kills keep null.
ALTER TABLE "RaidKill" ADD COLUMN "composition" JSONB;
