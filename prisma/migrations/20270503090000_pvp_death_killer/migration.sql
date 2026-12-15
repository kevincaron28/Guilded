-- (15 Dec 2026) ROADMAP E5: a world PvP death keeps its killer's name (the guild chose to keep it) and the zone's name, for the
-- members-only gank log. Both optional; the killer is cleared after 7 days by the daily purge.
ALTER TABLE "WorldPvpEvent" ADD COLUMN "killer" TEXT;
ALTER TABLE "WorldPvpEvent" ADD COLUMN "zone" TEXT;
