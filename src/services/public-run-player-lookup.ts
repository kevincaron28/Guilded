import { Prisma, type PrismaClient } from "../generated/prisma/client.js";

// Finding a player's public runs by name (3 December 2026). Prisma sends a case-insensitive `equals` as ILIKE, which no
// btree index serves: with 25 characters ORed, every profile and player page read the whole PublicRunPlayer table and
// pages timed out in bursts (docs/plans/E2E_SYNC_CHECK_2026-12-03.md). These queries compare lower(character) and
// lower(realm), which the expression index "PublicRunPlayer_lower_character_realm_idx" (text_pattern_ops, so a prefix
// LIKE uses it too) answers. Expected plan: a BitmapOr of Bitmap Index Scans on that index, then the PublicRun pkey.

/** One name to look for: an exact character name, or with `prefix`, any name that starts with it. A null realm is any realm. */
export interface PlayerNameMatch { name: string; realm: string | null; prefix?: boolean; gameEdition?: string }

const likeEscape = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

function nameCondition(match: PlayerNameMatch): Prisma.Sql {
  const parts: Prisma.Sql[] = [match.prefix
    ? Prisma.sql`lower(p."character") LIKE (lower(${likeEscape(match.name)}) || '%') ESCAPE '\\'`
    : Prisma.sql`lower(p."character") = lower(${match.name})`];
  if (match.realm !== null) parts.push(Prisma.sql`lower(p."realm") = lower(${match.realm})`);
  if (match.gameEdition !== undefined) parts.push(Prisma.sql`r."gameEdition" = ${match.gameEdition}`);
  return Prisma.sql`(${Prisma.join(parts, " AND ")})`;
}

/** True when this client can run the indexed lookup (test fakes without $queryRaw keep the Prisma filter). */
export function canLookUpPlayersByIndex(database: PrismaClient): boolean {
  return typeof (database as { $queryRaw?: unknown }).$queryRaw === "function";
}

/**
 * Ids of accepted public runs with a player matching any of `matches`, newest first (ties by id), at most `limit` when given.
 */
export async function acceptedRunIdsForPlayers(database: PrismaClient, matches: readonly PlayerNameMatch[], limit?: number): Promise<string[]> {
  if (!matches.length) return [];
  const rows = await database.$queryRaw<{ id: string }[]>`
    SELECT r.id, r."endedAt"
    FROM "PublicRunPlayer" p
    JOIN "PublicRun" r ON r.id = p."runId"
    WHERE r.status = 'ACCEPTED' AND (${Prisma.join(matches.map(nameCondition), " OR ")})
    GROUP BY r.id, r."endedAt"
    ORDER BY r."endedAt" DESC, r.id ASC
    ${limit ? Prisma.sql`LIMIT ${limit}` : Prisma.empty}`;
  return rows.map((row) => row.id);
}
