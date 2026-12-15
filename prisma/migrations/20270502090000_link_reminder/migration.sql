-- (15 Dec 2026) Character link reminder (services/link-reminder.ts): one private message to a member with the
-- World of Warcraft role and no linked character. Off by default; only on servers whose welcome goes by DM.
ALTER TABLE "GuildSettings" ADD COLUMN "linkReminderAuto" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "MemberOnboarding" ADD COLUMN "linkReminderAt" TIMESTAMP(3);
ALTER TABLE "MemberOnboarding" ADD COLUMN "linkReminderSentAt" TIMESTAMP(3);
