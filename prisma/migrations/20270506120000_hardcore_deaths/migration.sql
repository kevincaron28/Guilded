-- (16 Dec 2026, 10.1) Hardcore death cards (hardcore.ts): members' own Hardcore characters and their deaths, and an officer switch
-- (ON by default) with an optional channel.
ALTER TABLE "GuildSettings" ADD COLUMN "hardcoreCardsEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "GuildSettings" ADD COLUMN "hardcoreChannelId" TEXT;

CREATE TABLE "HardcoreCharacter" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "realm" TEXT NOT NULL DEFAULT '',
    "className" TEXT,
    "level" INTEGER,
    "playedSec" INTEGER,
    "firstSeenAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "diedAt" TIMESTAMP(3),
    "diedLevel" INTEGER,
    "zone" TEXT,
    "killer" TEXT,
    "lateDeath" BOOLEAN NOT NULL DEFAULT false,
    "announcedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HardcoreCharacter_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "HardcoreCharacter_guildId_memberId_name_realm_key" ON "HardcoreCharacter"("guildId", "memberId", "name", "realm");
CREATE INDEX "HardcoreCharacter_guildId_diedAt_idx" ON "HardcoreCharacter"("guildId", "diedAt");

ALTER TABLE "HardcoreCharacter" ADD CONSTRAINT "HardcoreCharacter_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HardcoreCharacter" ADD CONSTRAINT "HardcoreCharacter_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
