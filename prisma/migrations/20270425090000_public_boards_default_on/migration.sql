-- Guilds appear on the public boards by default (Kevin, 13 December 2026: "make guild appear by default on board").
-- New settings rows share; every server that does not share yet starts now. Only runs from now on are shared
-- (publicDungeonRunsSince), so older history stays private. A server the owner turned off in the owner console (its latest
-- "Toggle public sharing" audit line says off) stays off. Test servers stay off the boards through Guild.isTestServer.
ALTER TABLE "GuildSettings" ALTER COLUMN "publicDungeonRuns" SET DEFAULT true;

UPDATE "GuildSettings" AS s
SET "publicDungeonRuns" = true, "publicDungeonRunsSince" = now()
FROM "Guild" AS g
WHERE g."id" = s."guildId"
  AND s."publicDungeonRuns" = false
  AND NOT EXISTS (
    SELECT 1 FROM (
      SELECT DISTINCT ON (a."targetGuildId") a."detail"
      FROM "OwnerConsoleAudit" a
      WHERE a."targetGuildId" = g."discordId" AND a."action" = 'Toggle public sharing'
      ORDER BY a."targetGuildId", a."createdAt" DESC
    ) latest
    WHERE latest."detail" LIKE '%sharing off%'
  );
