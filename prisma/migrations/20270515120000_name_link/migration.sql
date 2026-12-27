-- Link a character whose first and last name is exactly one member's Discord name (/setup start step 7). On for every server.
ALTER TABLE "GuildSettings" ADD COLUMN "nameLinkEnabled" BOOLEAN NOT NULL DEFAULT true;
