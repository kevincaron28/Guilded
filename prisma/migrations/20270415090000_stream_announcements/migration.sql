-- Go-live announcements (7 December 2026): a server's streams channel and its members' Twitch, Kick and YouTube channels.
-- Additive only: two new tables.
CREATE TABLE "StreamAnnounceConfig" (
    "discordId" TEXT NOT NULL,
    "channelId" TEXT,
    "panelMessageId" TEXT,
    "wowOnly" BOOLEAN NOT NULL DEFAULT false,
    "pingRoleId" TEXT,
    "lang" TEXT NOT NULL DEFAULT 'en',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StreamAnnounceConfig_pkey" PRIMARY KEY ("discordId")
);

CREATE TABLE "StreamAccount" (
    "id" TEXT NOT NULL,
    "discordId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "login" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "addedBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "liveId" TEXT,
    "liveSince" TIMESTAMP(3),
    "messageId" TEXT,
    "lastLiveAt" TIMESTAMP(3),
    CONSTRAINT "StreamAccount_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StreamAccount_discordId_platform_login_key" ON "StreamAccount"("discordId", "platform", "login");
CREATE INDEX "StreamAccount_platform_login_idx" ON "StreamAccount"("platform", "login");
CREATE INDEX "StreamAccount_userId_idx" ON "StreamAccount"("userId");
