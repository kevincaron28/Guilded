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

-- Supporter gift codes: only an HMAC of each code and its last 4 characters, never the code itself.
CREATE TABLE IF NOT EXISTS "SupporterCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "last4" TEXT NOT NULL,
    "days" INTEGER,
    "note" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "redeemedBy" TEXT,
    "redeemedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "SupporterCode_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SupporterCode_codeHash_key" ON "SupporterCode"("codeHash");
CREATE INDEX IF NOT EXISTS "SupporterCode_last4_idx" ON "SupporterCode"("last4");
CREATE INDEX IF NOT EXISTS "SupporterCode_redeemedBy_idx" ON "SupporterCode"("redeemedBy");
