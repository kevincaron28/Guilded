-- Moving a character to another Guilded server, with officer approval on both sides (6 December 2026). Additive only.
CREATE TABLE "CharacterTransfer" (
    "id" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,
    "characterName" TEXT NOT NULL,
    "fromGuildId" TEXT NOT NULL,
    "toGuildId" TEXT NOT NULL,
    "fromMemberId" TEXT NOT NULL,
    "toMemberId" TEXT NOT NULL,
    "requesterDiscordId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "fromApprovedBy" TEXT,
    "fromApprovedAt" TIMESTAMP(3),
    "toApprovedBy" TEXT,
    "toApprovedAt" TIMESTAMP(3),
    "decidedBy" TEXT,
    "reason" TEXT,
    "fromChannelId" TEXT,
    "fromMessageId" TEXT,
    "toChannelId" TEXT,
    "toMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "doneAt" TIMESTAMP(3),
    CONSTRAINT "CharacterTransfer_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CharacterTransfer_characterId_status_idx" ON "CharacterTransfer"("characterId", "status");
CREATE INDEX "CharacterTransfer_requesterDiscordId_status_idx" ON "CharacterTransfer"("requesterDiscordId", "status");
CREATE INDEX "CharacterTransfer_status_expiresAt_idx" ON "CharacterTransfer"("status", "expiresAt");
