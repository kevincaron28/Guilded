-- The welcome a new server's owner gets before /setup, and the one reminder a day later (services/setup-welcome.ts).
CREATE TABLE "SetupWelcome" (
  "discordGuildId" TEXT NOT NULL,
  "welcomedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dmDelivered" BOOLEAN NOT NULL DEFAULT false,
  "remindedAt" TIMESTAMP(3),
  CONSTRAINT "SetupWelcome_pkey" PRIMARY KEY ("discordGuildId")
);

CREATE INDEX "SetupWelcome_remindedAt_welcomedAt_idx" ON "SetupWelcome"("remindedAt", "welcomedAt");
