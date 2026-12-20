-- (20 Dec 2026) Guild invites: a request whose character is already in another guild. When the member was told to leave it, and when they said they had.
ALTER TABLE "InviteRequest" ADD COLUMN "inGuildAskedAt" TIMESTAMP(3);
ALTER TABLE "InviteRequest" ADD COLUMN "requeuedAt" TIMESTAMP(3);
