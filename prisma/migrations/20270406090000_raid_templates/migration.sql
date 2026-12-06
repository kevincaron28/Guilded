-- Raid templates and temporary raid roles (6 December 2026). Additive only.
ALTER TABLE "GuildSettings" ADD COLUMN "raidTempRoles" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Member" ADD COLUMN "raidTempRoleOff" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Raid" ADD COLUMN "tempRoleId" TEXT;
ALTER TABLE "Raid" ADD COLUMN "tempRoleUserIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "RaidTemplate" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "time" TEXT,
    "coreId" TEXT,
    "tankLimit" INTEGER,
    "healerLimit" INTEGER,
    "dpsLimit" INTEGER,
    "meleeLimit" INTEGER,
    "rangedLimit" INTEGER,
    "bosses" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "closeHours" INTEGER,
    "repeatWeekly" BOOLEAN NOT NULL DEFAULT false,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RaidTemplate_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RaidTemplate_guildId_nameKey_key" ON "RaidTemplate"("guildId", "nameKey");
ALTER TABLE "RaidTemplate" ADD CONSTRAINT "RaidTemplate_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;
