-- The welcome a new server's owner gets before /setup, and the one reminder a day later (services/setup-welcome.ts).
CREATE TABLE "SetupWelcome" (
  "discordGuildId" TEXT NOT NULL,
  "welcomedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dmDelivered" BOOLEAN NOT NULL DEFAULT false,
  "remindedAt" TIMESTAMP(3),
  CONSTRAINT "SetupWelcome_pkey" PRIMARY KEY ("discordGuildId")
);

CREATE INDEX "SetupWelcome_remindedAt_welcomedAt_idx" ON "SetupWelcome"("remindedAt", "welcomedAt");

-- Every server the bot already knows counts as welcomed and reminded, so the first deploy sends them nothing
-- (only a real join after the deploy is welcomed; setup-welcome.ts also skips servers joined over an hour ago).
INSERT INTO "SetupWelcome" ("discordGuildId", "welcomedAt", "dmDelivered", "remindedAt")
SELECT DISTINCT "discordId", CURRENT_TIMESTAMP, false, CURRENT_TIMESTAMP FROM "Guild"
ON CONFLICT ("discordGuildId") DO NOTHING;
