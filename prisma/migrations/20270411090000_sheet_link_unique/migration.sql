-- Raid sheet sync guard (docs/RAID_SHEET_SYNC.md, 6 December 2026): one server per sheet. Additive: one unique index.
CREATE UNIQUE INDEX "SheetLink_spreadsheetId_key" ON "SheetLink"("spreadsheetId");
