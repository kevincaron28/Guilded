-- Raid cores are private (owner, 27 December 2026): a core's raid is posted only in the core's own channel
-- until an officer presses Recruit for it. "recruitingAt" is that press; empty = private.
ALTER TABLE "Raid" ADD COLUMN "recruitingAt" TIMESTAMP(3);
ALTER TABLE "Raid" ADD COLUMN "recruitingBy" TEXT;

-- The core's "we are recruiting" post, so Stop recruiting can take it down.
ALTER TABLE "RaidCore" ADD COLUMN "recruitPostChannelId" TEXT;
ALTER TABLE "RaidCore" ADD COLUMN "recruitPostMessageId" TEXT;

-- "Members only" is now how every core starts, and existing cores follow. An officer can still turn it off per core in /core edit.
ALTER TABLE "RaidCore" ALTER COLUMN "membersOnly" SET DEFAULT true;
UPDATE "RaidCore" SET "membersOnly" = true WHERE "membersOnly" = false;

-- An officer already asked for outside players for these raids (public sharing or an open PUG request): they stay public.
UPDATE "Raid" SET "recruitingAt" = CURRENT_TIMESTAMP
WHERE "coreId" IS NOT NULL AND "status" = 'PLANNED'
  AND ("publicPug" = true OR EXISTS (SELECT 1 FROM "PugRequest" p WHERE p."raidId" = "Raid"."id" AND p."status" = 'OPEN'));
