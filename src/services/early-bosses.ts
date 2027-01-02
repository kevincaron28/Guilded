import { isBoss, routesOfInstance, type RouteBoss, type RouteBosses } from "./dungeon-bosses.js";
import { sameDifficulty } from "./dungeon-difficulty.js";

// A boss killed early counts for its own part (Kevin, 1 January 2027: a full Stratholme is two runs, each scored fairly).
//
// Four maps hold several dungeons (Scarlet Monastery, Blackrock Spire, Stratholme, Dire Maul), and a group can play them one after the other.
// Each part is its own run with its own clock. A boss of the next part that dies before the first part's last boss is on the first run's
// list, so the second run looked like it skipped that boss. Here the kill is read on the run it belongs to, when the same group finished that
// part next, in the same visit:
// - the second run counts the boss. Its clock never saw that fight, so the score adds the time it took (earlyBossTime) and the run holds no
//   speed record (fullClear): killing bosses early wins nothing;
// - the first run keeps its time. Its list no longer counts that boss, so one kill never stands in for two;
// - a run with no second part, and every run where nothing was killed early, reads exactly as before.
// Read-time only: nothing is rewritten in the database, so old runs are right at once and removing this undoes it.

/** One finished run as this needs it. Times are seconds since 1970. */
export interface PartRun { instanceId: number; difficultyId?: number | null | undefined; start: number | null; end: number | null; encounters: unknown; players: readonly string[] }
interface Kill { id?: unknown; name?: unknown; kind?: unknown; success?: unknown; at?: unknown; early?: unknown; otherPart?: unknown }
/** The mark on a kill read from the run before: `early` is how many seconds it took there (null when unknown). */
export interface EarlyKill { id?: unknown; name?: unknown; success: true; at?: unknown; source?: unknown; early: number | null }

/** A longer break than this between two parts is another visit. */
const MAX_BREAK_SEC = 30 * 60;
/** Two players' clocks, or two copies read as one run, may differ by this much. */
const CLOCK_SLACK_SEC = 60;
/** Share of the larger party that must be in both runs (as PUBLIC_LIMITS.agreePlayers). */
const SAME_GROUP = 0.6;
/** How far before (or after) a run its visit can reach: four parts in a row. */
export const VISIT_REACH_SEC = 4 * 3600;

const killsOf = (encounters: unknown): Kill[] => Array.isArray(encounters)
  ? (encounters as (Kill | null)[]).filter((e): e is Kill => !!e && typeof e === "object" && e.success === true && e.kind !== "npc" && e.early === undefined) : [];
const required = (route: RouteBosses): RouteBoss[] => route.bosses.filter((boss) => !boss.optional && !boss.final);
const person = (name: string) => name.trim().toLowerCase().split(/\s+/)[0]!;

interface Part extends PartRun { index: number; start: number; end: number; route: RouteBosses; kills: Kill[]; names: Set<string> }
function partOf(run: PartRun, index: number): Part | null {
  const routes = routesOfInstance(run.instanceId);
  if (routes.length < 2 || run.start === null || run.end === null) return null;
  const kills = killsOf(run.encounters);
  const done = routes.filter((route) => route.bosses.some((boss) => boss.final && kills.some((e) => isBoss(boss, e))));
  return done.length === 1 ? { ...run, index, start: run.start, end: run.end, route: done[0]!, kills, names: new Set(run.players.map(person).filter(Boolean)) } : null;
}
const sameGroup = (a: Part, b: Part): boolean => {
  const shared = [...a.names].filter((name) => b.names.has(name)).length;
  return shared >= 2 && shared / Math.max(a.names.size, b.names.size) >= SAME_GROUP;
};
/** The required bosses of other parts among a run's kills. */
const foreign = (part: Part): Kill[] => part.kills.filter((e) => !part.route.bosses.some((boss) => isBoss(boss, e))
  && routesOfInstance(part.instanceId).some((route) => route !== part.route && required(route).some((boss) => isBoss(boss, e))));
const missing = (part: Part): RouteBoss[] => required(part.route).filter((boss) => !part.kills.some((e) => isBoss(boss, e)));

/** Which way a run may need its neighbours: a boss missing looks back for it, a boss of another part looks ahead. */
export function looksAround(run: PartRun): { back: boolean; ahead: boolean } {
  const part = partOf(run, 0);
  return { back: !!part && missing(part).length > 0, ahead: !!part && foreign(part).length > 0 };
}

/** The finished parts of this visit before `part`, the newest first. A part done twice, or a boss killed twice, means the map was reset between them. */
function before(part: Part, parts: readonly Part[]): Part[] {
  const visit = [part];
  for (;;) {
    const last = visit[visit.length - 1]!;
    const previous = parts.filter((other) => !visit.includes(other) && other.instanceId === last.instanceId && sameDifficulty(other.difficultyId ?? 0, last.difficultyId ?? 0)
      && other.end <= last.start + CLOCK_SLACK_SEC && other.end < last.end && last.start - other.end <= MAX_BREAK_SEC && sameGroup(other, last)).sort((a, b) => b.end - a.end)[0];
    if (!previous || visit.some((seen) => seen.route === previous.route
      || seen.kills.some((e) => previous.kills.some((other) => typeof e.id === "number" ? e.id === other.id : !!e.name && e.name === other.name)))) return visit.slice(1);
    visit.push(previous);
  }
}
/** What a kill took out of its run: the time since the kill before it, the walk included. */
function secondsFor(part: Part, kill: Kill): number | null {
  if (typeof kill.at !== "number" || kill.at < part.start) return null;
  const at = kill.at;
  return Math.round(at - Math.max(part.start, ...part.kills.flatMap((e) => typeof e.at === "number" && e.at < at ? [e.at] : [])));
}

/** The encounters of each run with early bosses on the run they belong to, or null for a run that reads as stored. */
export function earlyBosses(runs: readonly PartRun[]): (unknown[] | null)[] {
  const out: (unknown[] | null)[] = runs.map(() => null);
  const parts = runs.flatMap((run, index) => partOf(run, index) ?? []);
  const givers = parts.filter((part) => foreign(part).length);
  if (!givers.length) return out;
  for (const part of parts) {
    const wanted = missing(part);
    if (!wanted.length || !givers.some((giver) => giver !== part && giver.instanceId === part.instanceId)) continue;
    const visit = before(part, parts);
    for (const boss of wanted) for (const giver of visit) {
      const kill = foreign(giver).find((e) => isBoss(boss, e));
      if (!kill) continue;
      const { id, name, at, source } = kill as Kill & { source?: unknown };
      const early: EarlyKill = { ...(id === undefined ? {} : { id }), ...(name === undefined ? {} : { name }), success: true, ...(at === undefined ? {} : { at }), ...(source === undefined ? {} : { source }), early: secondsFor(giver, kill) };
      out[part.index] = [...out[part.index] ?? part.encounters as unknown[], early];
      out[giver.index] = (out[giver.index] ?? giver.encounters as unknown[]).map((e) => isBoss(boss, (e ?? {}) as Kill) && (e as Kill | null)?.early === undefined ? { ...e as object, otherPart: part.route.key } : e);
      break;
    }
  }
  return out;
}

const seconds = (at: Date | null | undefined) => at ? at.getTime() / 1000 : null;
interface StoredRun { instanceId: number; difficultyId?: number | null | undefined; startedAt?: Date | null; endedAt?: Date | null; competitionData?: unknown; players: readonly { character: string }[] }
/** The same for a server's stored runs (`DungeonRun`). */
export function withEarlyBosses<R extends StoredRun>(runs: R[]): R[] {
  const read = earlyBosses(runs.map((run) => ({ instanceId: run.instanceId, difficultyId: run.difficultyId, start: seconds(run.startedAt), end: seconds(run.endedAt),
    encounters: (run.competitionData as { encounters?: unknown } | null | undefined)?.encounters, players: run.players.map((player) => player.character) })));
  return runs.map((run, index) => read[index] ? { ...run, competitionData: { ...run.competitionData as object, encounters: read[index] } } : run);
}
interface PublicRunLike { instanceId: number; difficultyId: number | null; endedAt: Date; evidence?: { startedAt: Date; encounters: unknown[] } | null | undefined; players: readonly { character: string }[] }
export const publicPart = (run: PublicRunLike): PartRun => ({ instanceId: run.instanceId, difficultyId: run.difficultyId, start: seconds(run.evidence?.startedAt), end: seconds(run.endedAt),
  encounters: run.evidence?.encounters, players: run.players.map((player) => player.character) });
/** The same for the public runs of the website. */
export function publicWithEarlyBosses<R extends PublicRunLike>(runs: R[]): R[] {
  const read = earlyBosses(runs.map(publicPart));
  return runs.map((run, index) => read[index] && run.evidence ? { ...run, evidence: { ...run.evidence, encounters: read[index] } } : run);
}
