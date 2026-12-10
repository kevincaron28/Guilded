-- In-game calendar answers from characters not linked to a Discord member, shown on the raid's sign-up post.
ALTER TABLE "Raid" ADD COLUMN "calendarUnlinked" TEXT[] DEFAULT ARRAY[]::TEXT[];
