-- Board proof relax (docs/plans/BOARD_PROOF_RELAX_2026-12-02.md): a character name an officer or the bot owner took off every public page.
CREATE TABLE "PublicBoardHide" (
    "id" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "realmKey" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "guildId" TEXT,
    "reason" TEXT NOT NULL DEFAULT '',
    "hiddenBy" TEXT NOT NULL,
    "hiddenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicBoardHide_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PublicBoardHide_nameKey_realmKey_key" ON "PublicBoardHide"("nameKey", "realmKey");
CREATE INDEX "PublicBoardHide_guildId_idx" ON "PublicBoardHide"("guildId");
