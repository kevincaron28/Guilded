-- Raid sheet sync (docs/RAID_SHEET_SYNC.md, 6 December 2026). Additive only: one new table.
CREATE TABLE "SheetLink" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "spreadsheetId" TEXT NOT NULL,
    "title" TEXT,
    "linkedBy" TEXT NOT NULL,
    "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "syncedAt" TIMESTAMP(3),
    "lastResult" TEXT,
    "error" TEXT,
    "errorAt" TIMESTAMP(3),

    CONSTRAINT "SheetLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SheetLink_guildId_key" ON "SheetLink"("guildId");

ALTER TABLE "SheetLink" ADD CONSTRAINT "SheetLink_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;
