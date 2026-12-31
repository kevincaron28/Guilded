import { editionLevelCap } from "./edition-facts.js";
import { guildEdition } from "./game-edition.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { PUBLIC_RAID_WHERE } from "./core-privacy.js";
import type { HighlightKind } from "./dungeon-records.js";
import { RECAP_HIGHLIGHTS, RECAP_HIGHLIGHT_SELECT, recapRecords } from "./recap-dungeons.js";
import { RAID_CATALOG, RAID_NAME_HINTS, RAID_SIZES } from "./raid-progress.js";
import { isBonusBoss } from "./raid-boards.js";

/**
 * The extra facts of the redesigned weekly recap card (23 Dec 2026, owner pick "One card"): raid progress from the members' addons
 * (boss kills and wipes, not only the bot's raid events), the next planned raid, new level 60s, the in-game guild log (joins and
 * promotions), duels and battlegrounds, and the week's dungeon records. Every part is read from data the bot already stores and is
 * left out when it has nothing in it; a table a test fake (or an older database) lacks is skipped, never an error.
 */

export interface RaidWeek {
  instanceId: number;
  /** English raid name (owner rule: English names for dungeons, bosses and raids, even in a French server). */
  name: string;
  size: number | null;
  /** Bosses of the raid, when the bot knows them all (else null and the bar is not drawn). */
  total: number | null;
  /** Distinct bosses killed this lockout week. */
  killed: number;
  kills: { boss: string; first: boolean; durationSec: number | null }[];
  /** Bosses pulled this week and still standing: wipes so far and the boss's lowest health (0..1). */
  tries: { boss: string; wipes: number; bestPct: number | null }[];
  /** The English name of the first boss killed this week, for its painting (raid/boss-<name>.jpg). */
  artBoss?: string | undefined;
}

export interface NextRaid { title: string; at: Date; signed: number; seats: number | null }
export interface WeeklyRecordItem { kind: HighlightKind; label?: string | undefined; valueSec?: number | undefined; previousSec?: number | undefined; dungeonName: string; instanceId?: number | undefined;
  /** The wing of a map with several ("329:main"), so its name says which. */
  routeKey?: string | undefined }

/** One guild bank donor of the week: gold as text ("125g 40s") and the items given, largest count first. */
export interface WeekDonor { name: string; gold: string | null; items: { name: string; count: number }[] }

export interface WeeklyRecapExtras {
  raids: RaidWeek[];
  previousRaidBosses: number;
  nextRaid: NextRaid | null;
  newSixties: { name: string; className: string }[];
  /** The level they reached: the cap of the guild's WoW version (60 when absent). */
  levelCap?: number;
  joined: string[];
  promoted: { name: string; rank: string | null }[];
  pvp: { duels: number; topDueler: { name: string; wins: number } | null; bgPlayed: number; bgWon: number } | null;
  /** Null when the server's own "records of the week" post is on: records then live in that post only, never twice. */
  records: WeeklyRecordItem[] | null;
  /** 24 Dec 2026: the week's guild bank donors, biggest givers first; hidden donors left out, empty when donor thanks are switched off. */
  donors?: WeekDonor[];
}

export type RecapExtrasDb = Partial<Pick<PrismaClient, "raidKill" | "raidPull" | "raid" | "raceHallEntry" | "guildEventEntry" | "duelResult" | "battlegroundReport" | "dungeonHighlight" | "guildSettings"
  | "guildBankTransaction" | "bankDonorHidden" | "bankDonationHidden" | "character" | "unclaimedCharacter" | "guildRosterEntry">>;

export const EMPTY_EXTRAS: WeeklyRecapExtras = { raids: [], previousRaidBosses: 0, nextRaid: null, newSixties: [], joined: [], promoted: [], pvp: null, records: null };

/** 28 Dec 2026: these rows are COUNTED on the card, so no small limit (the week's new level 60s stopped at 12, joins and promotions together at 200). */
const COUNTED = 10_000;

const quiet = async <T>(work: (() => Promise<T>) | null, fallback: T): Promise<T> => { if (!work) return fallback; try { return await work(); } catch { return fallback; } };

/** The raid's and boss's English names, by id when the bot knows them, else what the addon reported. */
export function raidNames(instanceId: number, encounterId: number, instanceName: string, bossName: string): { raid: string; boss: string; total: number | null } {
  const catalog = RAID_CATALOG[instanceId], hint = catalog ? undefined : RAID_NAME_HINTS[instanceId];
  return {
    raid: catalog?.name.en ?? hint?.name ?? instanceName,
    boss: catalog?.bosses[encounterId]?.en ?? hint?.bosses[encounterId] ?? bossName,
    total: catalog ? Object.keys(catalog.bosses).filter((id) => !isBonusBoss(instanceId, Number(id))).length : hint?.bossCount ?? null
  };
}

export async function weeklyRecapExtras(db: RecapExtrasDb, guildId: string, start: Date, end: Date, now: Date): Promise<WeeklyRecapExtras> {
  const edition = await guildEdition(db, guildId);
  const window = { gte: start, lt: end }, before = new Date(start.getTime() - 7 * 86_400_000);
  const [kills, earlier, lastWeek, pulls, next, sixties, events, duels, bgs, settings, highlights] = await Promise.all([
    quiet(db.raidKill ? () => db.raidKill!.findMany({ where: { guildId, valid: true, killedAt: window }, orderBy: { killedAt: "asc" }, take: COUNTED,
      select: { instanceId: true, instanceName: true, encounterId: true, difficultyId: true, bossName: true, durationSec: true } }) : null, []),
    quiet(db.raidKill ? () => db.raidKill!.findMany({ where: { guildId, valid: true, killedAt: { lt: start } }, distinct: ["instanceId", "encounterId", "difficultyId"], select: { instanceId: true, encounterId: true, difficultyId: true } }) : null, []),
    quiet(db.raidKill ? () => db.raidKill!.findMany({ where: { guildId, valid: true, killedAt: { gte: before, lt: start } }, distinct: ["instanceId", "encounterId", "difficultyId"], select: { instanceId: true, encounterId: true, difficultyId: true } }) : null, []),
    quiet(db.raidPull ? () => db.raidPull!.findMany({ where: { guildId, lastPullAt: window, wipes: { gt: 0 } }, take: 50,
      select: { instanceId: true, instanceName: true, encounterId: true, difficultyId: true, bossName: true, wipes: true, bestPct: true, lastPullAt: true } }) : null, []),
    quiet(db.raid ? () => db.raid!.findFirst({ where: { guildId, AND: [PUBLIC_RAID_WHERE], status: "PLANNED", isTest: false, scheduledAt: { gte: now } }, orderBy: { scheduledAt: "asc" },
      select: { title: true, scheduledAt: true, tankLimit: true, healerLimit: true, dpsLimit: true, _count: { select: { signups: { where: { status: "SIGNED_UP" } } } } } }) : null, null),
    quiet(db.raceHallEntry ? () => db.raceHallEntry!.findMany({ where: { guildId, reachedAt: window, removed: false, backfilled: false }, orderBy: { order: "asc" }, take: COUNTED, select: { name: true, className: true } }) : null, []),
    quiet(db.guildEventEntry ? () => db.guildEventEntry!.findMany({ where: { guildId, gameEdition: edition, at: window, kind: { in: ["join", "promote"] } }, orderBy: { at: "asc" }, take: COUNTED,
      select: { kind: true, actor: true, target: true, rank: true } }) : null, []),
    quiet(db.duelResult ? () => db.duelResult!.findMany({ where: { guildId, counted: true, archived: false, endedAt: window }, select: { winnerId: true, winnerCharacter: true }, take: COUNTED }) : null, []),
    quiet(db.battlegroundReport ? () => db.battlegroundReport!.findMany({ where: { guildId, endedAt: window, status: { notIn: ["WITHDRAWN", "CONFLICT"] }, member: { status: "ACTIVE", battlegroundConsent: { guildStats: true } } },
      select: { outcome: true }, take: COUNTED }) : null, []),
    quiet(db.guildSettings ? () => db.guildSettings!.findUnique({ where: { guildId }, select: { weeklyRecordsEnabled: true } }) : null, null),
    quiet(db.dungeonHighlight ? () => db.dungeonHighlight!.findMany({ where: { guildId, createdAt: window, kind: { in: ["clear", "quick", "boss", "first", "deathless"] } }, orderBy: { createdAt: "asc" }, take: RECAP_HIGHLIGHTS,
      select: RECAP_HIGHLIGHT_SELECT }) : null, [])
  ]);

  // Raid progress: one entry per raid the guild killed or pulled a boss in this week.
  const key = (row: { instanceId: number; encounterId: number; difficultyId: number }) => `${row.instanceId}:${row.encounterId}:${row.difficultyId}`;
  const had = new Set(earlier.map(key));
  const raids = new Map<number, RaidWeek & { seen: Set<number> }>();
  const entry = (instanceId: number, instanceName: string) => {
    let raid = raids.get(instanceId);
    if (!raid) {
      const names = raidNames(instanceId, -1, instanceName, "");
      raid = { instanceId, name: names.raid, size: RAID_SIZES[instanceId] ?? null, total: names.total, killed: 0, kills: [], tries: [], seen: new Set() };
      raids.set(instanceId, raid);
    }
    return raid;
  };
  for (const kill of kills) {
    const raid = entry(kill.instanceId, kill.instanceName);
    if (raid.seen.has(kill.encounterId)) continue;
    raid.seen.add(kill.encounterId);
    const names = raidNames(kill.instanceId, kill.encounterId, kill.instanceName, kill.bossName);
    raid.kills.push({ boss: names.boss, first: !had.has(key(kill)), durationSec: kill.durationSec ?? null });
    raid.artBoss ??= names.boss;
  }
  for (const pull of [...pulls].sort((a, b) => b.lastPullAt.getTime() - a.lastPullAt.getTime())) {
    const raid = entry(pull.instanceId, pull.instanceName);
    if (raid.seen.has(pull.encounterId) || raid.tries.some((row) => row.boss === raidNames(pull.instanceId, pull.encounterId, pull.instanceName, pull.bossName).boss)) continue;
    raid.tries.push({ boss: raidNames(pull.instanceId, pull.encounterId, pull.instanceName, pull.bossName).boss, wipes: pull.wipes, bestPct: pull.bestPct ?? null });
  }
  const raidWeeks: RaidWeek[] = [...raids.values()].map(({ seen, ...raid }) => ({ ...raid, killed: seen.size, total: raid.total === null ? null : Math.max(raid.total, seen.size), tries: raid.tries.slice(0, 2) }))
    .sort((a, b) => b.killed - a.killed || b.tries.length - a.tries.length || a.name.localeCompare(b.name));

  // The guild log: who joined and who was promoted this week (in-game names, at most a handful are drawn).
  const joined = [...new Set(events.filter((row) => row.kind === "join").map((row) => row.actor))];
  const promoted = events.filter((row) => row.kind === "promote" && row.target).map((row) => ({ name: row.target!, rank: row.rank ?? null }));

  let pvp: WeeklyRecapExtras["pvp"] = null;
  if (duels.length || bgs.length) {
    const wins = new Map<string, { name: string; wins: number }>();
    for (const duel of duels) { const row = wins.get(duel.winnerId) ?? { name: duel.winnerCharacter, wins: 0 }; row.wins++; wins.set(duel.winnerId, row); }
    const top = [...wins.values()].sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name))[0] ?? null;
    pvp = { duels: duels.length, topDueler: top && top.wins >= 2 ? top : null, bgPlayed: bgs.length, bgWon: bgs.filter((row) => row.outcome === "win").length };
  }

  const records = settings?.weeklyRecordsEnabled ? null : recapRecords(highlights);

  // Loaded on demand: the bank code pulls in the Discord job queue, which the card's preview script must run without.
  const donors = await quiet(db.guildBankTransaction && db.guildSettings && db.bankDonorHidden && db.bankDonationHidden && db.character
    ? async () => (await import("./weekly-bank-thanks.js")).loadWeekDonors(db as never, guildId, start, end) : null, []);

  const seats = next ? [next.tankLimit, next.healerLimit, next.dpsLimit].every((n) => typeof n === "number") ? (next.tankLimit ?? 0) + (next.healerLimit ?? 0) + (next.dpsLimit ?? 0) : null : null;
  return {
    raids: raidWeeks,
    previousRaidBosses: new Set(lastWeek.map(key)).size,
    nextRaid: next ? { title: next.title, at: next.scheduledAt, signed: next._count?.signups ?? 0, seats: seats && seats > 0 ? seats : null } : null,
    newSixties: sixties.map((row) => ({ name: row.name, className: row.className })),
    ...(edition === "forever" ? {} : { levelCap: editionLevelCap(edition) }),
    joined, promoted, pvp, records, donors
  };
}
