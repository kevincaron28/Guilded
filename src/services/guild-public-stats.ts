// Stats for one guild's public page (/leaderboards/guild/<slug>), computed from the same public runs and the same
// scores as every other leaderboard (characterScores): no second scoring. Dungeons are grouped by instance id, never
// by name: a French client uploads "Profondeurs de Brassenoire" and an English one "Blackfathom Deeps" for instance 48.

import { characterScores, fullClear, recordRun } from "./public-score.js";
import { localDungeonName } from "./dungeon-names.js";
import { rosterKeysOf, type LeaderPlayer, type LeaderRun, type PublicGuild } from "./public-leaderboard.js";
import type { BracketedRules } from "./dungeon-november-rules.js";
import { dungeonRole } from "../../companion/dungeon-role.mjs";
import { majorityFaction } from "../../companion/race-faction.mjs";
import type { GlobalDuel } from "./duel-global.js";
import type { PublicDuel } from "./public-duels.js";

const SLUG_MAX = 36;

/** Slug candidate from a guild name: Latin letters and digits only. A name with none (Cyrillic, Chinese...) gets a deterministic slug from the guild id. */
export function slugBase(name: string, id: string): string {
  const slug = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, SLUG_MAX).replace(/-+$/, "");
  return slug.length >= 2 ? slug : `g-${id.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 10) || "guild"}`;
}
/** The first free slug for a guild: its base, then "-2", "-3"... Used once per guild, when its slug is stored (never reassigned). */
export function freeSlug(name: string, id: string, taken: ReadonlySet<string>): string {
  const base = slugBase(name, id);
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

/**
 * Address of every guild: its stored publicSlug (assigned once, stable). Guilds with none yet (in-memory stores, a failed
 * save) get a provisional free slug from the same rule; nothing here is persisted.
 */
export function guildSlugs(guilds: (PublicGuild & { publicSlug?: string | null })[]): Map<string, string> {
  const out = new Map<string, string>();
  const taken = new Set<string>();
  for (const guild of guilds) if (guild.publicSlug) { out.set(guild.id, guild.publicSlug); taken.add(guild.publicSlug); }
  for (const guild of [...guilds].sort((a, b) => a.id.localeCompare(b.id))) {
    if (out.has(guild.id)) continue;
    const slug = freeSlug(guild.name, guild.id, taken);
    taken.add(slug);
    out.set(guild.id, slug);
  }
  return out;
}

const rosterHas = (roster: ReadonlySet<string>, player: LeaderPlayer, edition: string) =>
  [player.character, ...(player.aliases ?? [])].some((name) => rosterKeysOf(name, player.realm, edition).some((key) => roster.has(key)));

/** One dungeon in one difficulty / route: records and best times never mix them. */
export const routeKeyOf = (run: Pick<LeaderRun, "instanceId" | "difficultyId" | "routeKey" | "dungeonName" | "evidence">) => `${run.instanceId}:${(run.difficultyId ?? 0) > 1 ? run.difficultyId : ""}:${localDungeonName(run, "en")}`;
export interface GuildDungeonRow { key: string; instanceId: number; difficultyId: number | null; routeKey: string | null; name: string; runs: number; bestSec: number; bestRunId: string; bestAt: Date; record: boolean;
  /** Uploads that agreed on the best run (1: it rests on a single report; pages mark such a record). */
  bestConfirmations?: number }
export interface GuildTopPlayer { player: LeaderPlayer; bracket: string; points: number }
export interface GuildPageStats {
  /** Members of the guild with a ranked score in the period. */
  ranked: number;
  /** Public runs of the period with at least one member. */
  runs: number;
  dungeons: GuildDungeonRow[];
  /** Best ranked member per role. */
  topByRole: { role: string; row: GuildTopPlayer }[];
  /** Runs per week (week starting Monday, UTC, ISO date), oldest first. */
  activity: { week: string; runs: number }[];
  records: number;
  /** Ranked members by their recorded role (the newest run names it); unknown when no run recorded one. */
  roleMix: { TANK: number; HEALER: number; DPS: number; unknown: number };
}

/** Why a guild has no rank in a period, or null when it has one. */
export type UnrankedReason = "no-runs" | "no-member-in-runs" | "no-ranked-member";

export const weekStart = (date: Date): string => {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
};

export function guildPageStats(runs: LeaderRun[], roster: string[], rules: BracketedRules, allRuns: LeaderRun[], edition = "forever"): GuildPageStats {
  const members = new Set(roster.map((name) => name.toLowerCase()));
  const own = runs.filter((run) => !run.challenge && run.players.some((p) => rosterHas(members, p, edition)));
  const scores = characterScores(own, rules).filter((row) => rosterHas(members, row.player as LeaderPlayer, edition));

  // Records and best times come from scoring full clears only (audit 3 December 2026): a boss-skip run is listed as a clear, never as the time.
  const recordOk = (run: LeaderRun) => recordRun(run, rules);
  const fastest = new Map<string, LeaderRun>();
  for (const run of allRuns) {
    if (!recordOk(run)) continue;
    const best = fastest.get(routeKeyOf(run));
    if (!best || run.durationSec < best.durationSec || (run.durationSec === best.durationSec && run.endedAt < best.endedAt)) fastest.set(routeKeyOf(run), run);
  }
  const byInstance = new Map<string, LeaderRun[]>();
  for (const run of own) byInstance.set(routeKeyOf(run), [...(byInstance.get(routeKeyOf(run)) ?? []), run]);
  const dungeons: GuildDungeonRow[] = [...byInstance.entries()].map(([key, list]) => {
    // No run may hold a record (a dungeon with no target yet): the best full clear, and a boss-skip run only when there is nothing else.
    const eligible = list.filter(recordOk), full = eligible.length ? eligible : list.filter(fullClear);
    const best = (full.length ? full : list).reduce((a, b) => b.durationSec < a.durationSec || (b.durationSec === a.durationSec && b.endedAt < a.endedAt) ? b : a);
    // The canonical English name from the instance and route ids, never the uploader's client language or the raw route key.
    const name = localDungeonName(best, "en");
    const top = fastest.get(key);
    return { key, instanceId: best.instanceId, difficultyId: best.difficultyId ?? null, routeKey: best.routeKey ?? null, name, runs: list.length, bestSec: best.durationSec, bestRunId: best.runId, bestAt: best.endedAt, bestConfirmations: best.confirmations, record: !!top && top.players.some((p) => rosterHas(members, p, edition)) };
  }).sort((a, b) => a.instanceId - b.instanceId || a.key.localeCompare(b.key));

  const topByRole: GuildPageStats["topByRole"] = [];
  for (const role of ["TANK", "HEALER", "DPS"]) {
    const row = scores.filter((r) => r.player.role === role).sort((a, b) => b.points - a.points || a.player.character.localeCompare(b.player.character))[0];
    if (row) topByRole.push({ role, row: { player: row.player as LeaderPlayer, bracket: row.bracket, points: row.points } });
  }

  const weeks = new Map<string, number>();
  for (const run of own) { const key = weekStart(run.endedAt); weeks.set(key, (weeks.get(key) ?? 0) + 1); }
  // Fill empty weeks inside the observed span so a gap shows as a gap.
  const keys = [...weeks.keys()].sort();
  const activity: GuildPageStats["activity"] = [];
  if (keys.length) {
    for (let at = new Date(`${keys[0]}T00:00:00Z`); at <= new Date(`${keys[keys.length - 1]}T00:00:00Z`); at = new Date(at.getTime() + 7 * 86_400_000)) {
      const key = at.toISOString().slice(0, 10);
      activity.push({ week: key, runs: weeks.get(key) ?? 0 });
    }
  }
  const mix = { TANK: 0, HEALER: 0, DPS: 0, unknown: 0 };
  const counted = new Set<string>();
  for (const row of scores) {
    const id = (row.player.character + "|" + row.player.realm).toLowerCase();
    if (counted.has(id)) continue;
    counted.add(id);
    const role = dungeonRole(row.player.role);
    mix[role ?? "unknown"]++;
  }
  return { roleMix: mix, ranked: new Set(scores.map((row) => (row.player.character + "|" + row.player.realm).toLowerCase())).size, runs: own.length, dungeons, topByRole, activity, records: dungeons.filter((d) => d.record).length };
}

export function unrankedReason(runs: LeaderRun[], stats: GuildPageStats): UnrankedReason | null {
  if (stats.ranked) return null;
  if (!runs.filter((run) => !run.challenge).length) return "no-runs";
  return stats.runs ? "no-ranked-member" : "no-member-in-runs";
}

/** Id prefix of a guild that never installed Guilded and is listed only from public runs ("ig:<slug>"). */
export const OBSERVED_PREFIX = "ig:";
/** A guild seen in public runs: the name as clients spelled it, its realm and the characters (name to realm) seen in it. */
export interface ObservedGuild { key: string; name: string; realm: string; /** Stable address: from the folded name, the realm and a short hash of both; never depends on other guilds. */ slug: string; /** Older addresses that still lead here (the first version's name-realm slug, and the one from before the realm was known). */ aliases: string[]; spellings: string[]; characters: Map<string, string>; /** The faction each character's uploader reported (lower-case name), newest sighting first. */ reported: Map<string, string>; /** Derived faction: the clear majority of its players' known factions (reported or from their race); null when unknown or mixed. */ faction: string | null }
/** A guild needs this many different characters before it gets a page: one client typing a name is not a guild. */
export const MIN_OBSERVED_MEMBERS = 2;
const foldGuild = (name: string) => name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
/** A short stable hash (FNV-1a, 6 hex digits) so two guilds whose names slug alike never share an address. */
const shortHash = (text: string) => { let h = 0x811c9dc5; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0").slice(0, 6); };

/**
 * Group public run players by the in-game guild their uploader's client showed (the name text, case and accents folded, and the realm).
 * A row without a realm takes the realm another row of the same character has, else the only realm the same guild name was seen on;
 * what is still unknown stays in its own bucket (never merged into a realm). Guilds that already have a Guilded page (their slug base is
 * in `listedBases`) and guilds with fewer than MIN_OBSERVED_MEMBERS characters are left out. The most used spelling is the display name.
 * Sorted by key. The slug is derived from the key alone, so it never moves when another guild appears.
 */
export function groupObservedGuilds(rows: { guild: string | null; realm: string; character: string; faction?: string | null }[], listedBases: ReadonlySet<string>): ObservedGuild[] {
  const realmOfCharacter = new Map<string, string>();
  const realmsOfGuild = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!row.realm) continue;
    realmOfCharacter.set(row.character.toLowerCase(), row.realm);
    const name = foldGuild(row.guild ?? "");
    if (name) realmsOfGuild.set(name, (realmsOfGuild.get(name) ?? new Set()).add(row.realm));
  }
  const groups = new Map<string, { realm: string; spellings: Map<string, number>; characters: Map<string, string>; reported: Map<string, string> }>();
  for (const row of rows) {
    const name = row.guild?.trim();
    if (!name) continue;
    const only = realmsOfGuild.get(foldGuild(name));
    const realm = row.realm || realmOfCharacter.get(row.character.toLowerCase()) || (only?.size === 1 ? [...only][0]! : "");
    const key = `${foldGuild(name)}|${realm.toLowerCase()}`;
    const group = groups.get(key) ?? { realm, spellings: new Map(), characters: new Map(), reported: new Map() };
    group.spellings.set(name, (group.spellings.get(name) ?? 0) + 1);
    group.characters.set(row.character, realm);
    if (row.faction && !group.reported.has(row.character.toLowerCase())) group.reported.set(row.character.toLowerCase(), row.faction);
    groups.set(key, group);
  }
  return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0])).flatMap(([key, group]) => {
    const name = [...group.spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
    if (group.characters.size < MIN_OBSERVED_MEMBERS || listedBases.has(slugBase(name, key))) return [];
    const [folded = "", realm = ""] = key.split("|");
    const stable = (guildKey: string, guildRealm: string) => `${slugBase(`${folded} ${guildRealm}`.trim(), guildKey).slice(0, 30).replace(/-+$/, "")}-${shortHash(guildKey)}`;
    const slug = stable(key, realm);
    // The address from before the realm was known keeps leading here once it is, and so does the first version's plain name-realm slug.
    const aliases = [...new Set([realm ? stable(`${folded}|`, "") : "", slugBase(`${name} ${group.realm}`.trim(), key)].filter((alias) => alias && alias !== slug))];
    return [{ key, name, realm: group.realm, slug, aliases, spellings: [...group.spellings.keys()], characters: group.characters, reported: group.reported, faction: majorityFaction(group.reported.values()) }];
  });
}

/** The realm's address: its slug base, plus a short hash of the exact name when the base was cut or altered (two long names could share it). */
export function realmSlugOf(realm: string): string {
  const base = slugBase(realm, "realm");
  const full = realm.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return full === base ? base : `${base.slice(0, 29).replace(/-+$/, "")}-${shortHash(realm.trim().toLowerCase())}`;
}

/**
 * Counted public duels where either side carries this observed guild's in-game guild text on its realm (a side with no realm stored counts):
 * against anyone, the common case being another guild. `winnerShown`/`loserShown` say which side is a member, so the ladder lists the
 * guild's own players while the other side's result still counts for them.
 */
export function observedGuildDuels(seen: ObservedGuild, all: readonly GlobalDuel[]): PublicDuel[] {
  const names = new Set(seen.spellings.map((name) => name.toLowerCase()));
  const inGuild = (guild: string | null, realm: string) => !!guild && names.has(guild.toLowerCase()) && (!realm || realm.toLowerCase() === seen.realm.toLowerCase());
  return all.flatMap((d): PublicDuel[] => {
    const winnerShown = inGuild(d.winnerGuild, d.winnerRealm), loserShown = inGuild(d.loserGuild, d.loserRealm);
    return winnerShown || loserShown ? [{ winnerKey: d.winnerKey, loserKey: d.loserKey, winner: d.winner, loser: d.loser, winnerLevel: d.winnerLevel, loserLevel: d.loserLevel, winnerClass: d.winnerClass, loserClass: d.loserClass, winnerShown: winnerShown && !d.winnerHidden, loserShown: loserShown && !d.loserHidden, endedAt: d.endedAt, reason: d.reason, ...(d.winnerHidden ? { winnerHidden: true } : {}), ...(d.loserHidden ? { loserHidden: true } : {}) }] : [];
  });
}
/** The guild's record against anyone: wins and losses of its players in those duels (a duel between two members counts once each way). */
export const observedRecord = (rows: readonly PublicDuel[]) => ({ wins: rows.filter((d) => d.winnerShown).length, losses: rows.filter((d) => d.loserShown).length });
