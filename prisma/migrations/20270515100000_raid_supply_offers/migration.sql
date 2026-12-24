-- Raid supplies (NV1): who brings how many of a flask or food to a raid, one row per raid, member and item. Quantity 0 = withdrawn.
CREATE TABLE "RaidSupplyOffer" (
    "raidId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "itemId" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RaidSupplyOffer_pkey" PRIMARY KEY ("raidId","memberId","itemId")
);

CREATE INDEX "RaidSupplyOffer_memberId_idx" ON "RaidSupplyOffer"("memberId");

ALTER TABLE "RaidSupplyOffer" ADD CONSTRAINT "RaidSupplyOffer_raidId_fkey" FOREIGN KEY ("raidId") REFERENCES "Raid"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RaidSupplyOffer" ADD CONSTRAINT "RaidSupplyOffer_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The Supplies button on raid sign-up posts and the supplies list in game. Officers turn it off.
ALTER TABLE "GuildSettings" ADD COLUMN "raidSupplies" BOOLEAN NOT NULL DEFAULT true;
