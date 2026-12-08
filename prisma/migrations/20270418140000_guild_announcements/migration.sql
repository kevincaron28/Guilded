-- Phone app 1.0: officer announcements written in the app.
CREATE TABLE "GuildAnnouncement" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "authorMemberId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "pushed" BOOLEAN NOT NULL DEFAULT false,
    "discordMessageId" TEXT,
    "discordChannelId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "GuildAnnouncement_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "GuildAnnouncement_guildId_createdAt_idx" ON "GuildAnnouncement"("guildId", "createdAt");
