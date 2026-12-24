-- The role given when a member accepts the rules (/setup step 6). Empty = none, as before.
ALTER TABLE "GuildSettings" ADD COLUMN "rulesRoleId" TEXT;
