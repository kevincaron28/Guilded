-- (2 December 2026) WoW Forever guilds that are not on Guilded, found in Guilded's own data (public runs, duels, companions), and their
-- Blizzard Armory roster (services/armory-outside.ts). Public Blizzard data, first names only. Nobody is contacted and no account is made.
CREATE TABLE "ArmoryOutsideGuild" (
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "faction" TEXT,
    "memberCount" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "misses" INTEGER NOT NULL DEFAULT 0,
    "seenCount" INTEGER NOT NULL DEFAULT 0,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fetchedAt" TIMESTAMP(3),
    "nextFetchAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hiddenAt" TIMESTAMP(3),
    "hiddenBy" TEXT,

    CONSTRAINT "ArmoryOutsideGuild_pkey" PRIMARY KEY ("slug")
);

CREATE INDEX "ArmoryOutsideGuild_nextFetchAt_idx" ON "ArmoryOutsideGuild"("nextFetchAt");

CREATE TABLE "ArmoryOutsideMember" (
    "id" TEXT NOT NULL,
    "guildSlug" TEXT NOT NULL,
    "wowId" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "level" INTEGER,
    "classId" INTEGER,
    "raceId" INTEGER,
    "rank" INTEGER,
    "seenAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArmoryOutsideMember_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ArmoryOutsideMember_guildSlug_wowId_key" ON "ArmoryOutsideMember"("guildSlug", "wowId");
CREATE INDEX "ArmoryOutsideMember_wowId_idx" ON "ArmoryOutsideMember"("wowId");

ALTER TABLE "ArmoryOutsideMember" ADD CONSTRAINT "ArmoryOutsideMember_guildSlug_fkey" FOREIGN KEY ("guildSlug") REFERENCES "ArmoryOutsideGuild"("slug") ON DELETE CASCADE ON UPDATE CASCADE;

-- A carried duel's challenge is looked up by its value alone (services/duel-global.ts): the addon got it from a carrier's addon.
CREATE INDEX "DuelChallenge_nonce_idx" ON "DuelChallenge"("nonce");
