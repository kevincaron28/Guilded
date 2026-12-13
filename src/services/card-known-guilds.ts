import type { PrismaClient } from "../generated/prisma/client.js";
import type { DungeonImportResult } from "./dungeon-import.js";

// (13 Dec 2026, Kevin: "why dont we see guilds anymore") A run carried for a party with no companion (Carry.lua) reached the bot without
// any player's guild text before the addon sent `gu`, so the run card showed "—" in the Guild column for every player outside the guild.
// Before the post, a player with no guild text gets the one other uploads saw most recently for that character on the public boards
// (PublicRunPlayer.guild, last 30 days). Display text only, same as the column itself; never used for membership. Best effort.

const WINDOW_MS = 30 * 86_400_000;
const key = (name: string) => name.trim().normalize("NFC").toLowerCase();
/** Only full names ("First Last") are matched: a first name alone can belong to several characters. */
const full = (name: string | null | undefined): name is string => !!name && name.trim().split(/\s+/).length >= 2;

type GuildDb = { publicRunPlayer: Pick<PrismaClient["publicRunPlayer"], "findMany"> };

/** Fills `guild` on the players of these runs that have none. Returns how many were filled. Never throws. */
export async function fillKnownGuilds(database: GuildDb, results: Pick<DungeonImportResult, "playerDetails" | "fullNames">[], now = new Date()): Promise<number> {
  const wanting = results.flatMap((result) => (result.playerDetails ?? []).filter((detail) => !detail.guild?.trim())
    .map((detail) => ({ detail, names: [...new Set([detail.character, result.fullNames?.[detail.character]].filter(full))] })));
  const missing = wanting.filter((entry) => entry.names.length);
  if (!missing.length) return 0;
  const names = [...new Set(missing.flatMap((entry) => entry.names))].slice(0, 200);
  let rows: { character: string; displayName: string | null; guild: string | null }[];
  try {
    rows = await database.publicRunPlayer.findMany({
      where: { guild: { not: null }, OR: [{ character: { in: names } }, { displayName: { in: names } }], run: { endedAt: { gte: new Date(now.getTime() - WINDOW_MS) } } },
      select: { character: true, displayName: true, guild: true }, orderBy: { run: { endedAt: "desc" } }, take: 500
    });
  } catch (error) {
    console.error("Known guilds for the run card failed", error);
    return 0;
  }
  // Most recent first: the first guild seen for a name wins.
  const latest = new Map<string, string>();
  for (const row of rows) {
    const guild = row.guild?.trim();
    if (!guild) continue;
    for (const name of [row.displayName, row.character]) if (full(name) && !latest.has(key(name))) latest.set(key(name), guild);
  }
  let filled = 0;
  for (const { detail, names: own } of missing) {
    const guild = own.map((name) => latest.get(key(name))).find(Boolean);
    if (guild) { detail.guild = guild; filled++; }
  }
  return filled;
}
