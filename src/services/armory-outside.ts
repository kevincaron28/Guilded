import type { PrismaClient } from "../generated/prisma/client.js";
import { armoryNameKey, guildSlug, type ArmoryClient } from "./blizzard-armory.js";
import { clearLeaderboardCaches } from "./leaderboard-cache-hooks.js";

// WoW Forever guilds that are NOT on Guilded, from Blizzard's Armory (owner decision, 2 December 2026; docs/plans/BOARD_PROOF_RELAX_2026-12-02.md,
// section 3, decision 2). Few players run the addon, so the public Race to 60 board and the guild directory also show the in-game rosters of
// the other guilds Guilded has already seen, tagged "Armory".
//
//   * Discovery: only guild names already in Guilded's own data: the guild text of public dungeon run players, of duel sides, and of the
//     companions' in-game guilds. A name that is a Guilded server's own guild is left to the normal Armory sync (armory-sync.ts).
//   * Fetch: one roster call per guild (the same Profile API call as armory-sync.ts, profile-forever-us), a few dozen guilds per run, each guild
//     at most once a day; a guild Blizzard does not know is asked again after 1, 2, 4 and then 7 days. A guild nobody played with for 60 days is
//     forgotten. A response is kept only when the guild name it reports is the name we asked for (accents count).
//   * Storage: ArmoryOutsideGuild + ArmoryOutsideMember (first name, level, class, race, rank), replaced whole on each fetch.
//   * Display: public-levels.ts and guild-directory.ts. Hidden profiles and officer or owner name hides apply as on every board; the owner can
//     hide a whole guild (/guilded-boards hide-guild).
// Nothing here contacts a player or a guild, makes an account, or writes into a Guilded server's data.

type Db = Pick<PrismaClient, "armoryOutsideGuild" | "armoryOutsideMember" | "publicRunPlayer" | "dungeonRunPlayer" | "publicDuel" | "companionDevice" | "wowGuild" | "armoryGuild" | "$transaction">;

export const OUTSIDE_LIMITS = {
  /** Guilds fetched per run (one Blizzard call each). With the 6-hour schedule: at most ~4 x 60 calls a day, far under Blizzard's hourly quota. */
  perRun: 60,
  /** Guilds tracked at most (the most recently seen first). */
  maxGuilds: 1500,
  /** Days a synced guild waits before its next fetch. */
  refreshDays: 1,
  /** Days a guild may go unseen in Guilded's data before it is forgotten. */
  forgetDays: 60,
  /** Data looked at for discovery. */
  lookbackDays: 30,
  /** A WoW guild name is at most 24 characters. */
  nameMax: 24
} as const;
const DAY = 86_400_000;
const SPACING_MS = 1_500;

/** A guild name as a player could have it: 2 to 24 letters, digits, spaces, apostrophes or hyphens, never only digits. */
export function plausibleGuildName(text: string | null | undefined): string | null {
  const name = (text ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > OUTSIDE_LIMITS.nameMax) return null;
  if (!/^[\p{L}\p{N}' -]+$/u.test(name) || !/\p{L}/u.test(name)) return null;
  return guildSlug(name) ? name : null;
}

/** The names (armoryNameKey) of the guilds that are on Guilded: their own Armory sync reads them. */
async function guildedNames(db: Pick<Db, "wowGuild" | "companionDevice" | "armoryGuild">): Promise<Set<string>> {
  const [registered, devices, armory] = await Promise.all([
    db.wowGuild.findMany({ select: { name: true }, take: 10_000 }),
    db.companionDevice.findMany({ where: { guildId: { not: null }, revokedAt: null, wowGuildName: { not: null } }, distinct: ["wowGuildName"], select: { wowGuildName: true }, take: 10_000 }),
    db.armoryGuild.findMany({ select: { wowGuildName: true }, take: 10_000 })
  ]);
  return new Set([...registered.map((row) => row.name), ...devices.map((row) => row.wowGuildName ?? ""), ...armory.map((row) => row.wowGuildName)].filter(Boolean).map(armoryNameKey));
}

/** Guild names seen in Guilded's data lately, with how often (the most seen spelling of each name wins). */
export async function seenGuildNames(db: Pick<Db, "publicRunPlayer" | "dungeonRunPlayer" | "publicDuel" | "companionDevice">, now: Date): Promise<Map<string, { name: string; count: number }>> {
  const since = new Date(now.getTime() - OUTSIDE_LIMITS.lookbackDays * DAY);
  const [publicRuns, runs, winners, losers, devices] = await Promise.all([
    db.publicRunPlayer.groupBy({ by: ["guild"], where: { guild: { not: null }, run: { endedAt: { gte: since } } }, _count: { _all: true }, take: 5_000, orderBy: { guild: "asc" } }),
    db.dungeonRunPlayer.groupBy({ by: ["guild"], where: { guild: { not: null }, run: { endedAt: { gte: since } } }, _count: { _all: true }, take: 5_000, orderBy: { guild: "asc" } }),
    db.publicDuel.groupBy({ by: ["winnerGuild"], where: { winnerGuild: { not: null }, endedAt: { gte: since } }, _count: { _all: true }, take: 5_000, orderBy: { winnerGuild: "asc" } }),
    db.publicDuel.groupBy({ by: ["loserGuild"], where: { loserGuild: { not: null }, endedAt: { gte: since } }, _count: { _all: true }, take: 5_000, orderBy: { loserGuild: "asc" } }),
    db.companionDevice.groupBy({ by: ["wowGuildName"], where: { wowGuildName: { not: null }, revokedAt: null }, _count: { _all: true }, take: 5_000, orderBy: { wowGuildName: "asc" } })
  ]);
  const out = new Map<string, { name: string; count: number; best: number }>();
  const add = (raw: string | null, count: number) => {
    const name = plausibleGuildName(raw);
    if (!name) return;
    const key = armoryNameKey(name);
    const entry = out.get(key) ?? { name, count: 0, best: 0 };
    entry.count += count;
    if (count > entry.best) { entry.name = name; entry.best = count; }
    out.set(key, entry);
  };
  for (const row of publicRuns) add(row.guild, row._count._all);
  for (const row of runs) add(row.guild, row._count._all);
  for (const row of winners) add(row.winnerGuild, row._count._all);
  for (const row of losers) add(row.loserGuild, row._count._all);
  for (const row of devices) add(row.wowGuildName, row._count._all);
  return new Map([...out].map(([key, value]) => [key, { name: value.name, count: value.count }]));
}

/** Records the guilds seen lately that are not on Guilded; forgets those unseen for long and those that joined Guilded. */
export async function discoverOutsideGuilds(db: Db, now: Date = new Date()): Promise<{ added: number; forgotten: number }> {
  const [seen, onGuilded] = await Promise.all([seenGuildNames(db, now), guildedNames(db)]);
  const known = await db.armoryOutsideGuild.findMany({ select: { slug: true, name: true }, take: 20_000 });
  const knownBySlug = new Map(known.map((row) => [row.slug, row]));
  let added = 0;
  const candidates = [...seen.entries()].filter(([key]) => !onGuilded.has(key)).sort((a, b) => b[1].count - a[1].count).slice(0, OUTSIDE_LIMITS.maxGuilds);
  for (const [, { name, count }] of candidates) {
    const slug = guildSlug(name);
    if (knownBySlug.has(slug)) {
      await db.armoryOutsideGuild.update({ where: { slug }, data: { lastSeenAt: now, seenCount: count } });
      continue;
    }
    if (known.length + added >= OUTSIDE_LIMITS.maxGuilds) continue;
    await db.armoryOutsideGuild.create({ data: { slug, name, seenCount: count, firstSeenAt: now, lastSeenAt: now, nextFetchAt: now } });
    added++;
  }
  // A guild that joined Guilded is read by its server's own sync from now on; one nobody met for 60 days is forgotten (its roster with it),
  // except one the owner hid, so it never comes back by itself.
  const gone = known.filter((row) => onGuilded.has(armoryNameKey(row.name))).map((row) => row.slug);
  const forgotten = await db.armoryOutsideGuild.deleteMany({ where: { OR: [{ slug: { in: gone } }, { hiddenAt: null, lastSeenAt: { lt: new Date(now.getTime() - OUTSIDE_LIMITS.forgetDays * DAY) } }] } });
  return { added, forgotten: forgotten.count };
}

export type OutsideOutcome = "synced" | "not-found" | "wrong-guild" | "empty";

/** Fetches one guild's roster and stores it (or the reason it is not stored). Never throws for an Armory problem. */
export async function syncOutsideGuild(db: Pick<Db, "armoryOutsideGuild" | "armoryOutsideMember" | "$transaction">, client: ArmoryClient, guild: { slug: string; name: string; misses: number },
  now: Date = new Date(), log: (message: string) => void = () => {}): Promise<OutsideOutcome> {
  const roster = await client.fetchForeverGuildRoster(guild.slug).catch(() => null);
  const miss = async (status: OutsideOutcome) => {
    const misses = guild.misses + 1;
    // 1, 2, 4, then 7 days: a Blizzard hiccup costs a day, a name Blizzard never knew costs a call a week. A slug that answers as another
    // guild will keep doing so: a week at once.
    const waitDays = status === "wrong-guild" ? 7 : Math.min(7, 2 ** (misses - 1));
    await db.$transaction([
      db.armoryOutsideMember.deleteMany({ where: { guildSlug: guild.slug } }),
      db.armoryOutsideGuild.update({ where: { slug: guild.slug }, data: { status, misses, fetchedAt: now, nextFetchAt: new Date(now.getTime() + waitDays * DAY), memberCount: null } })
    ]);
    return status;
  };
  if (!roster) return miss("not-found");
  // The slug is not the name: "quebec-gold" is another guild than "québec-gold". Only a guild answering to the very name is stored.
  if (!roster.guild.name || armoryNameKey(roster.guild.name) !== armoryNameKey(guild.name)) {
    log(`Armory (outside): ${guild.slug} answered as "${roster.guild.name ?? "?"}", not "${guild.name}"; skipped.`);
    return miss("wrong-guild");
  }
  if (!roster.members.length) return miss("empty");
  await db.$transaction([
    db.armoryOutsideMember.deleteMany({ where: { guildSlug: guild.slug } }),
    db.armoryOutsideMember.createMany({ data: roster.members.map((member) => ({ guildSlug: guild.slug, wowId: member.id, name: member.name, level: member.level, classId: member.classId, raceId: member.raceId, rank: member.rank, seenAt: now })) }),
    db.armoryOutsideGuild.update({ where: { slug: guild.slug }, data: { status: "synced", misses: 0, faction: roster.guild.faction, memberCount: roster.members.length, fetchedAt: now,
      nextFetchAt: new Date(now.getTime() + OUTSIDE_LIMITS.refreshDays * DAY) } })
  ]);
  return "synced";
}

/** One pass: discovery, then the guilds whose turn it is (most recently seen first), one at a time. */
export async function syncOutsideArmory(db: Db, client: ArmoryClient | null, options: { now?: () => Date; sleep?: (ms: number) => Promise<void>; log?: (message: string) => void; perRun?: number } = {}): Promise<{ added: number; forgotten: number; synced: number; missed: number }> {
  const result = { added: 0, forgotten: 0, synced: 0, missed: 0 };
  if (!client) return result;
  const now = options.now ?? (() => new Date());
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  Object.assign(result, await discoverOutsideGuilds(db, now()));
  const due = await db.armoryOutsideGuild.findMany({ where: { hiddenAt: null, nextFetchAt: { lte: now() } }, orderBy: [{ lastSeenAt: "desc" }, { seenCount: "desc" }],
    select: { slug: true, name: true, misses: true }, take: options.perRun ?? OUTSIDE_LIMITS.perRun });
  for (const guild of due) {
    const outcome = await syncOutsideGuild(db, client, guild, now(), options.log).catch(() => null);
    if (outcome === "synced") result.synced++; else result.missed++;
    await sleep(SPACING_MS);
  }
  if (result.synced || result.forgotten) clearLeaderboardCaches();
  return result;
}

/** The owner hides (or shows again) a guild that is not on Guilded, by its name or slug. Null when no such guild is tracked. */
export async function setOutsideGuildHidden(db: Pick<Db, "armoryOutsideGuild" | "armoryOutsideMember">, input: { name: string; hide: boolean; actorId: string }): Promise<{ name: string; changed: boolean } | null> {
  const name = input.name.normalize("NFC").trim();
  const slug = guildSlug(name);
  const row = await db.armoryOutsideGuild.findUnique({ where: { slug }, select: { slug: true, name: true, hiddenAt: true } })
    ?? await db.armoryOutsideGuild.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { slug: true, name: true, hiddenAt: true } });
  if (!row) return null;
  if (!!row.hiddenAt === input.hide) return { name: row.name, changed: false };
  // Hidden: its roster is dropped and no longer read. Shown again: read at the next run.
  if (input.hide) await db.armoryOutsideMember.deleteMany({ where: { guildSlug: row.slug } });
  await db.armoryOutsideGuild.update({ where: { slug: row.slug }, data: input.hide ? { hiddenAt: new Date(), hiddenBy: input.actorId, status: "pending", memberCount: null } : { hiddenAt: null, hiddenBy: null, nextFetchAt: new Date() } });
  clearLeaderboardCaches();
  return { name: row.name, changed: true };
}

export interface OutsideGuildView { slug: string; name: string; faction: string | null; memberCount: number | null; fetchedAt: Date | null }
/** The guilds shown on the public pages: read from Blizzard, not hidden, and still not on Guilded. */
export async function visibleOutsideGuilds(db: Pick<PrismaClient, "armoryOutsideGuild">): Promise<OutsideGuildView[]> {
  if (typeof db.armoryOutsideGuild?.findMany !== "function") return [];
  return db.armoryOutsideGuild.findMany({ where: { status: "synced", hiddenAt: null }, orderBy: { name: "asc" }, select: { slug: true, name: true, faction: true, memberCount: true, fetchedAt: true }, take: OUTSIDE_LIMITS.maxGuilds })
    .catch(() => []);
}
/** The id an outside guild has on the level board (never a Guilded server id: those are cuids). */
export const outsideGuildId = (slug: string) => `armory:${slug}`;
