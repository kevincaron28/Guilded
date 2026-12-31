-- Who may post open raids (31 December 2026). Off for every server: any member may, as /raid open has allowed since December.
-- Officers switch it on in /setup start to keep open raids to Raid Leaders and above.
ALTER TABLE "GuildSettings" ADD COLUMN "openRaidsLeadersOnly" BOOLEAN NOT NULL DEFAULT false;
