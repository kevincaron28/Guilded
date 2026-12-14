-- (14 Dec 2026) An officer's "same person" on a raid post: an unlinked in-game character name that is a member's (no character link).
CREATE TABLE "RaidSamePerson" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "gameKey" TEXT NOT NULL,
    "gameName" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RaidSamePerson_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RaidSamePerson_guildId_gameKey_key" ON "RaidSamePerson"("guildId", "gameKey");
CREATE INDEX "RaidSamePerson_memberId_idx" ON "RaidSamePerson"("memberId");
ALTER TABLE "RaidSamePerson" ADD CONSTRAINT "RaidSamePerson_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RaidSamePerson" ADD CONSTRAINT "RaidSamePerson_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;
