import { characterId } from "./public-score.js";
import { cleanCharacterName, displayCharacterName, fullNameBook } from "./character-display.js";
import { oneRowPerPlayer, saysNoRealm } from "./one-row.js";
import { dungeonDifficulty, sameDifficulty } from "./dungeon-difficulty.js";
import { PUBLIC_LIMITS } from "./public-runs.js";
import { integrityPresence, integrityStartReason, readPlayerIntegrity } from "./dungeon-integrity.js";
import type { LeaderPlayer, LeaderRun } from "./public-leaderboard.js";

// One run, one row; one player, one name (website leaderboards, 9.0.1).
// - Older uploads name a Forever character by its first name ("Hulke") while newer ones and the
//   other party members' copies use "Hulke Hogan". Every player is read as the canonical
//   character (displayCharacterName with a book of the full names the runs themselves show), so a
//   party never lists a person twice and the character board has one row per person.
// - Each party member's addon can report the same clear under its own run id (an observer copy).
//   Copies of the same dungeon whose time windows overlap, whose length and finish agree as the
//   upload check does (PUBLIC_LIMITS) and whose parties overlap are read as one run.
// - (26 December 2026) Copies whose clocks started at different moments (a member who zoned in later, or pulled something first)
//   differ by more than that check allows and were listed as two or three runs. One party cannot finish the same dungeon twice within
//   two minutes, so the finish and the party decide (sameFinish). Such a run keeps the fullest report, then the shortest time: the time
//   that already gave its players their score, so two equally full reports never lower anyone's score. A copy that missed bosses never wins.
// Nothing is rewritten in the database: this is a read-time view, so a wrong merge is undone by
// changing this file.

const SAME_RUN_LOOKBACK = 25;
/** Everyone sees the final boss die at the same moment; the rest is clock and sync slack (as RUN_TRUST.endToleranceSec). */
const SAME_FINISH_SEC = 120;
const forever = (run: LeaderRun) => (run.gameEdition ?? "forever") === "forever";

/** Richer of two reports of the same player: the first one's values, gaps filled from the second. */
function mergePlayer(a: LeaderPlayer, b: LeaderPlayer): LeaderPlayer {
  const aliases = [...new Set([...(a.aliases ?? []), ...(b.aliases ?? [])])];
  const presentSec = a.presentSec == null && b.presentSec == null ? null : Math.max(a.presentSec ?? 0, b.presentSec ?? 0);
  // guild, faction, displayName and spec fill from the other copy when this one lacks them; deaths take the higher count (never lose a report).
  const extra: Record<string, unknown> = {};
  const ra = a as unknown as Record<string, unknown>, rb = b as unknown as Record<string, unknown>;
  for (const key of ["guild", "faction", "spec", "displayName"]) if (!ra[key] && rb[key]) extra[key] = rb[key];
  if (typeof ra["deaths"] === "number" || typeof rb["deaths"] === "number") extra["deaths"] = Math.max(typeof ra["deaths"] === "number" ? ra["deaths"] : 0, typeof rb["deaths"] === "number" ? rb["deaths"] : 0);
  return { ...a, className: a.className ?? b.className, role: a.role ?? b.role, level: a.level ?? b.level, minLevel: a.minLevel ?? b.minLevel ?? null,
    presentSec, ...extra, ...(a.integrity === undefined && b.integrity !== undefined ? { integrity: b.integrity } : {}), ...(aliases.length ? { aliases } : {}) };
}

function dedupePlayers(players: LeaderPlayer[]): LeaderPlayer[] {
  const byId = new Map<string, LeaderPlayer>();
  for (const player of players) {
    const id = characterId(player);
    const old = byId.get(id);
    byId.set(id, old ? mergePlayer(old, player) : player);
  }
  return [...byId.values()];
}

/** Every run read with canonical player names and no repeated player. Other editions are left as stored. */
export function canonicalPlayers(runs: LeaderRun[]): LeaderRun[] {
  const names: { name: string }[] = [];
  for (const run of runs) {
    if (!forever(run)) continue;
    for (const player of run.players) for (const name of [player.character, player.displayName]) {
      const cleaned = name ? cleanCharacterName(name, player.realm) : "";
      if (cleaned.includes(" ")) names.push({ name: cleaned });
    }
  }
  const book = fullNameBook(names);
  return runs.map((run) => {
    if (!forever(run)) return { ...run, players: dedupePlayers(run.players) };
    // A first name the guild-wide book cannot resolve (two guildmates share it, e.g. "El Pirata" and
    // "El Veneking") still names one person when exactly one full name in this same party starts with
    // it and the class agrees: the party itself disambiguates (owner report, 7 Nov).
    const partyFull = run.players.map((p) => ({ name: displayCharacterName({ name: p.character, displayName: p.displayName ?? null, realm: p.realm }, book), className: p.className }))
      .filter((entry) => entry.name.includes(" "));
    const inParty = (first: string, className: string | null | undefined): string | null => {
      const key = first.toLowerCase();
      const hits = [...new Set(partyFull.filter((entry) => entry.name.split(" ")[0]!.toLowerCase() === key
        && (!className || !entry.className || entry.className === className)).map((entry) => entry.name))];
      return hits.length === 1 ? hits[0]! : null;
    };
    const players = run.players.map((player): LeaderPlayer => {
      const resolved = displayCharacterName({ name: player.character, displayName: player.displayName ?? null, realm: player.realm }, book);
      const full = resolved.includes(" ") ? resolved : inParty(resolved, player.className) ?? resolved;
      const aliases = [...new Set([...(player.aliases ?? []), ...(player.character.toLowerCase() === full.toLowerCase() ? [] : [player.character.toLowerCase()])])];
      return { ...player, character: full, displayName: full, ...(aliases.length ? { aliases } : {}) };
    });
    return { ...run, players: dedupePlayers(players) };
  });
}

/**
 * Who a player of a party is, whatever realm their client wrote: "Forever", "WoW Forever" or nothing say the same (one-row.ts). Only for telling
 * whether two reports are of one party (scoring review, 1 January 2027: six clears were listed twice because of it). Board rows still go by
 * characterId, so a player with two rows keeps both, each with this run.
 */
const personOf = (player: LeaderPlayer) => characterId({ character: player.character, realm: saysNoRealm(player.realm) ? "" : player.realm });

/** A player the copies name under two realm spellings is one person of the party: the second spelling keeps its score and is left out of lists and counts. */
function markRepeats(players: LeaderPlayer[]): LeaderPlayer[] {
  const seen = new Set<string>();
  return players.map((player) => {
    if (player.hidden) return player;
    const person = personOf(player);
    if (seen.has(person)) return { ...player, repeat: true };
    seen.add(person);
    return player;
  });
}

const endGapSec = (a: LeaderRun, b: LeaderRun) => Math.abs(a.endedAt.getTime() - b.endedAt.getTime()) / 1000;

/** Same dungeon and difficulty, windows that truly overlap, one party. */
function sameClear(a: LeaderRun, b: LeaderRun): boolean {
  if ((a.gameEdition ?? "forever") !== (b.gameEdition ?? "forever") || a.instanceId !== b.instanceId || !sameDifficulty(a.difficultyId, b.difficultyId)) return false;
  if (a.routeKey && b.routeKey && a.routeKey !== b.routeKey) return false;
  if (!!a.challenge !== !!b.challenge) return false;
  const endA = a.endedAt.getTime(), endB = b.endedAt.getTime();
  const overlap = Math.min(endA, endB) - Math.max(endA - a.durationSec * 1000, endB - b.durationSec * 1000);
  // Two clears by one party cannot overlap in time, so a window that truly overlaps is one clear.
  if (overlap < 0.5 * Math.min(a.durationSec, b.durationSec) * 1000) return false;
  const mine = new Set(a.players.map(personOf)), theirs = new Set(b.players.map(personOf));
  const shared = [...theirs].filter((person) => mine.has(person)).length;
  return shared / Math.max(mine.size, theirs.size, 1) >= PUBLIC_LIMITS.agreePlayers;
}

/** Whether two canonical runs are copies of one clear by the upload check's own tolerances: about the same length and finish. */
export function sameRun(a: LeaderRun, b: LeaderRun): boolean {
  return Math.abs(a.durationSec - b.durationSec) <= PUBLIC_LIMITS.agreeDurationSec && endGapSec(a, b) <= PUBLIC_LIMITS.agreeEndSec && sameClear(a, b);
}

/** Whether two canonical runs are one clear timed from different moments: the same finish and party, whatever each clock says. Keystone runs carry the game's own timer and stay strict. */
export function sameFinish(a: LeaderRun, b: LeaderRun): boolean {
  return !a.challenge && !b.challenge && endGapSec(a, b) <= SAME_FINISH_SEC && sameClear(a, b);
}

const better = (a: LeaderRun, b: LeaderRun) =>
  Number(!!b.evidence) - Number(!!a.evidence) || b.confirmations - a.confirmations || b.players.length - a.players.length || a.runId.localeCompare(b.runId);

const bossesKilled = (run: LeaderRun) => new Set(((run.evidence?.encounters ?? []) as { id?: unknown; success?: unknown; kind?: unknown }[]).filter((e) => e.success && e.kind !== "npc").map((e) => e.id)).size;
/** The reporter's addon saw the start of the run (integrityStartReason: a season with current evidence scores no other report). */
const sawStart = (run: LeaderRun) => !integrityStartReason(run.evidence?.integrity, run.evidence?.startedAt, run.durationSec);
/** Copies timed from different moments: a finished, full report that saw the start first, then the shortest time. */
const fuller = (a: LeaderRun, b: LeaderRun) =>
  Number(!!b.evidence) - Number(!!a.evidence) || Number(b.evidence?.completedBy === "final boss") - Number(a.evidence?.completedBy === "final boss")
  || bossesKilled(b) - bossesKilled(a) || Number(sawStart(b)) - Number(sawStart(a)) || a.durationSec - b.durationSec || better(a, b);

/**
 * A player's presence on the kept report's own clock: seconds from a copy with a longer one would make someone who left look present.
 * A player the kept report did not see for long enough, but another member's addon did, keeps what that addon saw inside the kept time.
 */
function presenceOn(primary: LeaderRun, rest: LeaderRun[], player: LeaderPlayer): LeaderPlayer {
  const id = characterId(player), began = primary.endedAt.getTime() / 1000 - primary.durationSec, ended = primary.endedAt.getTime() / 1000;
  const mine = primary.players.find((other) => characterId(other) === id);
  const own = mine?.presentSec != null ? { ...player, presentSec: mine.presentSec } : player;
  if (integrityPresence(own.integrity, primary.durationSec, began)) return own;
  for (const copy of rest) {
    const seen = readPlayerIntegrity(copy.players.find((other) => characterId(other) === id)?.integrity);
    if (!seen?.knownIntervals) continue;
    const knownIntervals = seen.knownIntervals.map(([from, to]): [number, number] => [Math.max(from, Math.ceil(began)), Math.min(to, Math.floor(ended))]).filter(([from, to]) => to > from);
    const knownSec = knownIntervals.reduce((sum, [from, to]) => sum + to - from, 0);
    const integrity = { ...seen, knownIntervals, knownSec, unknownSec: 0 };
    if (integrityPresence(integrity, primary.durationSec, began)) return { ...own, integrity, presentSec: Math.max(own.presentSec ?? 0, knownSec) };
  }
  return own;
}

function mergeGroup(group: LeaderRun[], order: typeof better, ownPresence: boolean): LeaderRun {
  if (group.length === 1) return group[0]!;
  const [primary, ...rest] = [...group].sort(order) as [LeaderRun, ...LeaderRun[]];
  let players = dedupePlayers([...primary.players, ...rest.flatMap((run) => run.players)]);
  if (ownPresence) players = players.map((player) => presenceOn(primary, rest, player));
  // Each copy is another party member's own report of the clear.
  return { ...primary, players: markRepeats(players), confirmations: group.reduce((sum, run) => sum + run.confirmations, 0), mergedIds: group.flatMap((run) => run.mergedIds ?? [run.runId]).sort() };
}

/** Runs that are copies of one clear become one run (the best report, every player once). Order follows the first copy. */
export function mergeCopies(runs: LeaderRun[]): LeaderRun[] {
  // Close copies first, exactly as before; then what is left of a clear timed from different moments.
  return mergeBy(mergeBy(runs, sameRun, better, false), sameFinish, fuller, true);
}

function mergeBy(runs: LeaderRun[], same: typeof sameRun, order: typeof better, ownPresence: boolean): LeaderRun[] {
  const buckets = new Map<string, { run: LeaderRun; index: number }[]>();
  runs.forEach((run, index) => {
    const bucket = `${run.gameEdition ?? "forever"}:${run.instanceId}:${dungeonDifficulty(run.difficultyId)}`;
    buckets.set(bucket, [...(buckets.get(bucket) ?? []), { run, index }]);
  });
  const merged: { run: LeaderRun; index: number }[] = [];
  for (const bucket of buckets.values()) {
    bucket.sort((a, b) => a.run.endedAt.getTime() - b.run.endedAt.getTime() || a.run.runId.localeCompare(b.run.runId));
    const groups: { runs: LeaderRun[]; index: number }[] = [];
    for (const { run, index } of bucket) {
      const target = groups.slice(-SAME_RUN_LOOKBACK).reverse().find((group) => group.runs.some((other) => same(other, run)));
      if (target) { target.runs.push(run); target.index = Math.min(target.index, index); } else groups.push({ runs: [run], index });
    }
    for (const group of groups) merged.push({ run: mergeGroup(group.runs, order, ownPresence), index: group.index });
  }
  return merged.sort((a, b) => a.index - b.index).map((entry) => entry.run);
}

/**
 * The read-time view of the public runs: canonical names, no repeated player, one row per clear. From `oneRowFrom` on (one-row.ts: the
 * start of Season 3), a player stored under several realm spellings is also one player.
 */
export function normalizeLeaderRuns(runs: LeaderRun[], oneRowFrom: Date | null = null): LeaderRun[] {
  const named = canonicalPlayers(runs);
  const joined = oneRowPerPlayer(named, oneRowFrom);
  return mergeCopies(joined === named ? named : joined.map((run) => ({ ...run, players: dedupePlayers(run.players) })));
}
