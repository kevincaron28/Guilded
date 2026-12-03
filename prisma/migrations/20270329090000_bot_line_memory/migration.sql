-- Which congratulation lines a server saw last, so the bot does not repeat them after a restart.
CREATE TABLE "BotLineMemory" (
  "slot" TEXT NOT NULL,
  "picks" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BotLineMemory_pkey" PRIMARY KEY ("slot")
);
