-- Trash Pull online: guest accounts, cloud save and friends (services/trash-pull-hub.ts).
CREATE TABLE "TrashPullPlayer" (
    "id" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "friendCode" TEXT NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "recent" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "saveData" TEXT,
    "saveAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrashPullPlayer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TrashPullPlayer_friendCode_key" ON "TrashPullPlayer"("friendCode");

CREATE TABLE "TrashPullFriend" (
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TrashPullFriend_pkey" PRIMARY KEY ("fromId","toId")
);
CREATE INDEX "TrashPullFriend_toId_idx" ON "TrashPullFriend"("toId");
