-- (14 Dec 2026) Dungeon run posts an applied upload still owes Discord, so a restart no longer loses them.
CREATE TABLE "PendingRunPost" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "discordId" TEXT NOT NULL,
    "dungeons" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PendingRunPost_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PendingRunPost_createdAt_idx" ON "PendingRunPost"("createdAt");
