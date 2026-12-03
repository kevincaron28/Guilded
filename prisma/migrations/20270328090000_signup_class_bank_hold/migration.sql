-- 3 December 2026 audit, items 8 and 9.
-- The class a member without a saved character picked on a raid sign-up.
ALTER TABLE "Member" ADD COLUMN "signupClass" TEXT;

-- Guild bank uploads by non-officers waiting for an officer's decision.
CREATE TABLE "GuildBankHold" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "reporterKey" TEXT NOT NULL,
    "reportedById" TEXT,
    "pending" BOOLEAN NOT NULL DEFAULT true,
    "payload" JSONB NOT NULL,
    "digest" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "rejectedBefore" TIMESTAMP(3),
    "decidedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuildBankHold_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "GuildBankHold_guildId_reporterKey_key" ON "GuildBankHold"("guildId", "reporterKey");
CREATE INDEX "GuildBankHold_guildId_pending_idx" ON "GuildBankHold"("guildId", "pending");
