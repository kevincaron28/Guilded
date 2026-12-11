-- (11 Dec 2026) A role the addon guessed (class, talents) or a calendar sign-up with no role picked: shown with a question mark until the player picks it.
ALTER TABLE "RaidSignup" ADD COLUMN "roleGuessed" BOOLEAN NOT NULL DEFAULT false;
