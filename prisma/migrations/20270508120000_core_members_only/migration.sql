-- (20 Dec 2026) "Members only" switch of a raid core: its signups and roster channel shows only to the core, its officers and leadership.
ALTER TABLE "RaidCore" ADD COLUMN "membersOnly" BOOLEAN NOT NULL DEFAULT false;
