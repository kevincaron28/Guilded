-- (22 Dec 2026) Raid sign-up channel cleanup: past raids' sign-up posts and members' older posts leave the channel. Off by default.
ALTER TABLE "GuildSettings" ADD COLUMN "raidSignupCleanupEnabled" BOOLEAN NOT NULL DEFAULT false;
