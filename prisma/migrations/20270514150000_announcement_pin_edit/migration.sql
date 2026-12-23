-- Phone page review 12: officers pin one announcement to the top of News and can edit one after posting.
ALTER TABLE "GuildAnnouncement" ADD COLUMN "pinnedAt" TIMESTAMP(3);
ALTER TABLE "GuildAnnouncement" ADD COLUMN "editedAt" TIMESTAMP(3);
