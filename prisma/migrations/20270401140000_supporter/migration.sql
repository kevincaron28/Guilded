-- Supporters see no ads on guildedwow.com (docs/plans/SUPPORTER_REMOVES_ADS.md). Added by the owner's
-- /guilded-console supporter command; a future payment webhook writes the same row.
CREATE TABLE IF NOT EXISTS "Supporter" (
    "discordUserId" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'owner',
    "reference" TEXT,
    "note" TEXT,
    "until" TIMESTAMP(3),
    "addedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Supporter_pkey" PRIMARY KEY ("discordUserId")
);
