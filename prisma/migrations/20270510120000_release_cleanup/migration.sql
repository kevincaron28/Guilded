-- (20 Dec 2026) Release post cleanup, on by default: a new release post removes the bot's older post for the same product.
ALTER TABLE "GuildSettings" ADD COLUMN "releaseCleanupEnabled" BOOLEAN NOT NULL DEFAULT true;
