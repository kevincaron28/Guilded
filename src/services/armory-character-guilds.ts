import type { PrismaClient } from "../generated/prisma/client.js";
import { characterSlug, type ArmoryClient } from "./blizzard-armory.js";

// (13 Dec 2026, Kevin: "the guilds are only for online, should we use blizzard api") A player's guild from Blizzard's Armory, for the
// players no addon saw a guild for (the addon reads GetGuildInfo(unit) only for players it can see). The addon's text always wins: it
// is live and covers characters under level 10, which the Armory does not list. One Profile API call per character
// (profile/wow/character//<slug>), kept in ArmoryCharacterGuild:
//   * fresh for 7 days, then asked again; deleted after 30 days (Blizzard's API terms: refresh or delete within 30 days);
//   * the run card asks for at most a few characters and waits at most a few seconds (fillKnownGuilds);
//   * a 6-hourly job fills PublicRunPlayer.guild of the last 30 days' public runs (the website reads that column), marks those rows with
//     armoryGuildAt, and clears marked rows older than 30 days so they are refilled or left empty.
// Only full names ("First Last") are asked: a first name alone is not a character on the Armory. Never throws.

export const ARMORY_GUILD_LIMITS = {
  freshDays: 7,
  keepDays: 30,
  /** Characters the scheduled fill asks Blizzard about per run (36,000 calls an hour are allowed; the client spaces calls). */
  perRun: 300,
  /** Public run rows looked at per run. */
  rowsPerRun: 5000
} as const;
const DAY = 86_400_000;

type CacheDb = Pick<PrismaClient, "armoryCharacterGuild">;
type FillDb = CacheDb & Pick<PrismaClient, "publicRunPlayer">;

export const armoryCharacterKey = (name: string) => name.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
const fullName = (name: string) => name.trim().split(/\s+/).length >= 2;

/**
 * The Armory guild of each of these characters (by armoryCharacterKey): from the cache when fresh, else asked (at most `maxFetch`
 * characters, and no new call once `deadline` has passed). A character the Armory has no guild for maps to null; one not looked up is absent.
 */
export async function armoryGuildsOf(database: CacheDb, client: ArmoryClient | null, names: string[], options: { now?: Date; maxFetch?: number; deadline?: number } = {}): Promise<Map<string, string | null>> {
  const now = options.now ?? new Date();
  const out = new Map<string, string | null>();
  const wanted = new Map<string, string>();
  for (const name of names) if (fullName(name)) wanted.set(armoryCharacterKey(name), name.normalize("NFC").replace(/\s+/g, " ").trim());
  if (!wanted.size) return out;
  try {
    const cached = await database.armoryCharacterGuild.findMany({ where: { nameKey: { in: [...wanted.keys()] }, fetchedAt: { gte: new Date(now.getTime() - ARMORY_GUILD_LIMITS.freshDays * DAY) } }, select: { nameKey: true, guild: true } });
    for (const row of cached) out.set(row.nameKey, row.guild);
  } catch (error) {
    console.error("Armory guild cache read failed", error);
    return out;
  }
  if (!client?.fetchForeverCharacterBasics) return out;
  let asked = 0;
  for (const [key, name] of wanted) {
    if (out.has(key)) continue;
    if (asked >= (options.maxFetch ?? Infinity) || (options.deadline !== undefined && Date.now() >= options.deadline)) break;
    asked++;
    const profile = await client.fetchForeverCharacterBasics(characterSlug(name)).catch(() => null);
    // The Armory answers by slug and may name the character by its first name only: a profile whose name does not start like ours is not it.
    const first = (text: string) => armoryCharacterKey(text).split(" ")[0];
    const guild = profile && first(profile.name) === first(key) ? profile.guild?.trim() || null : null;
    out.set(key, guild);
    await database.armoryCharacterGuild.upsert({ where: { nameKey: key }, create: { nameKey: key, name: name.slice(0, 60), guild, fetchedAt: now }, update: { name: name.slice(0, 60), guild, fetchedAt: now } })
      .catch((error: unknown) => console.error("Armory guild cache write failed", error));
  }
  return out;
}

export interface ArmoryGuildFillResult { forgotten: number; cleared: number; asked: number; filled: number }

/** The scheduled pass: forget old cache rows, clear stale Armory-filled run rows, then fill the last 30 days' public run rows with no guild. */
export async function fillArmoryGuilds(database: FillDb, client: ArmoryClient | null, now = new Date()): Promise<ArmoryGuildFillResult> {
  const result: ArmoryGuildFillResult = { forgotten: 0, cleared: 0, asked: 0, filled: 0 };
  const cutoff = new Date(now.getTime() - ARMORY_GUILD_LIMITS.keepDays * DAY);
  result.forgotten = (await database.armoryCharacterGuild.deleteMany({ where: { fetchedAt: { lt: cutoff } } })).count;
  result.cleared = (await database.publicRunPlayer.updateMany({ where: { armoryGuildAt: { lt: cutoff } }, data: { guild: null, armoryGuildAt: null } })).count;
  if (!client) return result;
  const rows = await database.publicRunPlayer.findMany({
    where: { guild: null, run: { endedAt: { gte: cutoff } } },
    select: { id: true, character: true, displayName: true }, orderBy: { id: "desc" }, take: ARMORY_GUILD_LIMITS.rowsPerRun
  });
  const nameOf = (row: { character: string; displayName: string | null }) => [row.displayName, row.character].find((name): name is string => !!name && fullName(name));
  const names = [...new Set(rows.flatMap((row) => { const name = nameOf(row); return name ? [name] : []; }))];
  const before = await database.armoryCharacterGuild.count({ where: { nameKey: { in: names.map(armoryCharacterKey) }, fetchedAt: { gte: new Date(now.getTime() - ARMORY_GUILD_LIMITS.freshDays * DAY) } } }).catch(() => 0);
  const guilds = await armoryGuildsOf(database, client, names, { now, maxFetch: ARMORY_GUILD_LIMITS.perRun });
  result.asked = Math.max(0, guilds.size - before);
  const byGuild = new Map<string, string[]>();
  for (const row of rows) {
    const name = nameOf(row);
    const guild = name ? guilds.get(armoryCharacterKey(name)) : undefined;
    if (guild) (byGuild.get(guild) ?? byGuild.set(guild, []).get(guild)!).push(row.id);
  }
  for (const [guild, ids] of byGuild) {
    result.filled += (await database.publicRunPlayer.updateMany({ where: { id: { in: ids }, guild: null }, data: { guild, armoryGuildAt: now } })).count;
  }
  return result;
}
