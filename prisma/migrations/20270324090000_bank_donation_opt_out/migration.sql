-- Guild bank donation opt-out (owner, 30 November 2026): members who want their donations kept off Discord and the phone app
-- (BankDonationHidden, /character privacy, per Discord user) and officers hiding one bank log name in a server (BankDonorHidden,
-- /officer bank hide-donor). Bank transactions are unchanged (bank-donor-privacy.ts).
CREATE TABLE "BankDonationHidden" (
    "discordUserId" TEXT NOT NULL,
    "hiddenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankDonationHidden_pkey" PRIMARY KEY ("discordUserId")
);

CREATE TABLE "BankDonorHidden" (
    "guildId" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hiddenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankDonorHidden_pkey" PRIMARY KEY ("guildId","nameKey")
);
