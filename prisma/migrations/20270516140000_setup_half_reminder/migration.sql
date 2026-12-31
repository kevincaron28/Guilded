-- When a server that stopped halfway through /setup got its one reminder (services/setup-welcome.ts). Null: not yet.
-- Also covers servers the bot was in before the welcome existed (Kevin, 31 December 2026).
ALTER TABLE "SetupWelcome" ADD COLUMN "halfRemindedAt" TIMESTAMP(3);
