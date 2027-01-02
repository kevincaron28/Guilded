-- Trash Pull's packs of Shinies: one row per Google Play purchase counted (services/trash-pull-packs.ts).
CREATE TABLE "TrashPullPack" (
    "hash" TEXT NOT NULL,
    "playerId" TEXT,
    "product" TEXT NOT NULL,
    "coins" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "refundedAt" TIMESTAMP(3),

    CONSTRAINT "TrashPullPack_pkey" PRIMARY KEY ("hash")
);
CREATE INDEX "TrashPullPack_playerId_idx" ON "TrashPullPack"("playerId");
