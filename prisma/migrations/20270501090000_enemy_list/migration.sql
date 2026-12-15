-- (15 Dec 2026) Gank log and enemy list (ROADMAP E1 to E6): two officer switches, ON by default, and the guild's enemy list.
ALTER TABLE "GuildSettings" ADD COLUMN "pvpGankLogEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "GuildSettings" ADD COLUMN "pvpEnemyListEnabled" BOOLEAN NOT NULL DEFAULT true;
CREATE TABLE "GuildEnemy" (
    "id" TEXT NOT NULL,
    "guildId" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "note" TEXT,
    "listed" BOOLEAN NOT NULL DEFAULT false,
    "suggestedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "GuildEnemy_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "GuildEnemy_guildId_nameKey_key" ON "GuildEnemy"("guildId", "nameKey");
CREATE INDEX "GuildEnemy_guildId_listed_idx" ON "GuildEnemy"("guildId", "listed");
CREATE INDEX "GuildEnemy_suggestedBy_idx" ON "GuildEnemy"("suggestedBy");
ALTER TABLE "GuildEnemy" ADD CONSTRAINT "GuildEnemy_guildId_fkey" FOREIGN KEY ("guildId") REFERENCES "Guild"("id") ON DELETE CASCADE ON UPDATE CASCADE;
