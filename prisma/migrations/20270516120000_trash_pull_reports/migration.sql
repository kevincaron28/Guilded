-- Trash Pull: a player's name another player reported (services/trash-pull-hub.ts). Two reports of the same name take it off.
CREATE TABLE "TrashPullReport" (
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrashPullReport_pkey" PRIMARY KEY ("fromId", "toId")
);
CREATE INDEX "TrashPullReport_toId_name_idx" ON "TrashPullReport"("toId", "name");
