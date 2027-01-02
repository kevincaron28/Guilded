import { calibrationSample, CALIBRATION_POLICY } from "./dungeon-calibration.js";
import { missedBosses } from "./dungeon-boss-scoring.js";
import type { BracketedRules } from "./dungeon-november-rules.js";
import { TIMED_LEVELS_UNDER } from "./dungeon-endgame-routes.js";
import { withIntegrityWindow } from "./dungeon-integrity.js";
import { measuredShare } from "./dungeon-score-times.js";
import { REVIEW_HOLD_REASON } from "./dungeon-rating.js";
import { characterId, fullClear, rateRun, type ScoreRun } from "./public-score.js";

// Observation only (owner request, 6 November 2026): real completion times per dungeon route and
// bracket. Nothing here changes a score, a target or a season; Season 1 keeps its frozen rules.
// The numbers feed the Season 2 proposal (dungeon-season2.ts) and `/guilded-season observations`.
// docs/DUNGEON_SEASON_2_PLAN.md explains what is counted and why.

/** Runs of one route that left the same bosses alive, timed like full clears are (one time per crew and day). */
export interface SkipObservation { missed: string[]; count: number; samples: number; crews: number; median: number | null; /** Runs the review hold keeps unranked. */ held?: number; /** As on a route: its 400 time as a part of its median, measured. */ topShare?: number | null }
export interface RouteObservation {
  key: string; name: string; bracket: string; targetSec: number;
  /** Ranked, unpenalised full clears on this route (every accepted public run counts once, whoever uploaded it). */
  count: number;
  median: number | null; p25: number | null; p75: number | null;
  /** One time per crew and UTC day (repeat farming and swapped-in crews add no weight): the number the formula trusts. */
  samples: number; crews: number; days: number;
  independentMedian: number | null; independentP25: number | null; independentP75: number | null;
  /** Its 400 time as a part of the median, from how far ahead the fastest tenth is (dungeon-score-times.ts); null with few clears. */
  topShare?: number | null;
  /** The crew/day policy of dungeon-calibration.ts is met (20 samples, 5 crews, 3 days). */
  ready: boolean;
  /** Runs whose recorded start was not a first combat or a peer-confirmed one (excluded from the independent sample). */
  otherStart: number;
  /** Runs without stored start provenance (counted as first combat; they predate the observed-start evidence). */
  unverifiedStart: number;
  /** Runs that would also be ranked under the stricter current-v2 evidence policy. */
  v2Count: number;
  /** Skips seen on this route, the most run first. Present only when there are some. */
  skips?: SkipObservation[];
}
export interface UnratedObservation { instanceId: number; name: string; count: number; median: number | null; levels: [number, number] | null }
export interface SeasonObservations {
  from: Date; to: Date | null; totalRuns: number; ratedRuns: number; penalisedRuns: number; v2Runs: number;
  /** Rated runs that skipped a required boss: not a time of the whole dungeon, so they never set a target. */
  skipRuns: number;
  routes: RouteObservation[]; unrated: UnratedObservation[];
}

const sorted = (values: number[]) => [...values].sort((a, b) => a - b);
/** The same median and quartile convention as dungeon-calibration.ts. */
export const medianOf = (values: number[]): number | null => {
  const a = sorted(values);
  return a.length ? Math.round((a[Math.floor((a.length - 1) / 2)]! + a[Math.floor(a.length / 2)]!) / 2) : null;
};
export const quantileOf = (values: number[], fraction: number): number | null => {
  const a = sorted(values);
  return a.length ? a[Math.floor((a.length - 1) * fraction)]! : null;
};

const startOf = (run: ScoreRun): { trigger: string; known: boolean } => {
  const trigger = (run.evidence?.integrity as { startTrigger?: string } | undefined)?.startTrigger;
  if (!trigger) return { trigger: "first combat", known: false };
  return { trigger: trigger === "peer" ? "first combat" : trigger, known: true };
};

const timed = (run: ScoreRun) => ({ id: run.runId, seconds: run.durationSec, endedAt: run.endedAt, crew: run.players.map(characterId), build: "season", startTrigger: startOf(run).trigger });

const farBelow = (run: ScoreRun, rules: BracketedRules, key: string): boolean => {
  const min = rules.levelBands[key]?.min;
  return min !== undefined && run.players.some(p => { const low = (p as { minLevel?: number | null }).minLevel ?? p.level; return typeof low === "number" && low < min - TIMED_LEVELS_UNDER; });
};

/** Every run of one season window, summarised per rated route. Pure: pass the runs and the window's frozen rules. */
export function observeSeason(runs: ScoreRun[], rules: BracketedRules, from: Date, to: Date | null): SeasonObservations {
  const v2Rules = withIntegrityWindow({ ...rules, evidencePolicy: "current-v2" as const }, from, to);
  const byRoute = new Map<string, { run: ScoreRun; bracket: string; v2: boolean }[]>();
  const skipped = new Map<string, Map<string, { missed: string[]; runs: ScoreRun[]; held: number }>>();
  const addSkip = (run: ScoreRun, key: string, held: boolean) => {
    const missed = missedBosses(run.instanceId, run.evidence?.encounters);
    if (!missed?.length) return;
    const same = skipped.get(key) ?? new Map<string, { missed: string[]; runs: ScoreRun[]; held: number }>();
    const id = [...missed].sort().join("|"), row = same.get(id) ?? { missed, runs: [], held: 0 };
    row.runs.push(run); if (held) row.held++;
    same.set(id, row); skipped.set(key, same);
  };
  // The same rules without the review hold: a short route is far under the whole target, so the hold keeps most of its runs, and a skip nobody
  // ever timed would stay held for good (1 January 2027: 20 of 24 such Sunken Temple runs).
  const unheld: BracketedRules = { ...rules, ...(rules.topScore ? { topScore: { ...rules.topScore, hold: 0 } } : {}) };
  delete unheld.fastReview;
  const unrated = new Map<number, { name: string; times: number[]; levels: number[] }>();
  let ratedRuns = 0, penalisedRuns = 0, v2Runs = 0, totalRuns = 0, skipRuns = 0;
  for (const run of runs) {
    if (run.challenge || run.endedAt < from || (to && run.endedAt >= to)) continue;
    totalRuns++;
    const verdict = rateRun(run, rules);
    if (!verdict.score) {
      if (verdict.reason === REVIEW_HOLD_REASON && !fullClear(run)) {
        const score = rateRun(run, unheld).score;
        if (score && !score.penaltyPercent) addSkip(run, score.key, true);
      }
      // A completed clear of a map no route covers yet: what the next season could add.
      if (verdict.reason === "Route not rated yet" && run.evidence?.completedBy === "final boss") {
        const row = unrated.get(run.instanceId) ?? { name: run.dungeonName, times: [], levels: [] };
        row.times.push(run.durationSec);
        for (const p of run.players) if (typeof p.level === "number") row.levels.push(p.level);
        unrated.set(run.instanceId, row);
      }
      continue;
    }
    ratedRuns++;
    // A group above the route's levels finishes faster than the route's own audience: not a timing sample.
    if (verdict.score.penaltyPercent > 0) { penalisedRuns++; continue; }
    // Nor is a group far below them, which a season may still score (Season 3, `maxUnder`): it is slower, and would make the target easier.
    if (farBelow(run, rules, verdict.score.key)) continue;
    // A run that skipped bosses did not run the whole dungeon (Season 3, 26 December 2026): it would pull the target down.
    // Runs that skipped the same bosses are timed together: enough of them give that skip its own target (dungeon-season2.ts proposeSkips).
    if (!fullClear(run)) {
      skipRuns++;
      addSkip(run, verdict.score.key, false);
      continue;
    }
    const v2 = rateRun(run, v2Rules).score !== null;
    if (v2) v2Runs++;
    byRoute.set(verdict.score.key, [...byRoute.get(verdict.score.key) ?? [], { run, bracket: verdict.score.bracket, v2 }]);
  }
  const names = new Map(rules.routes.map(r => [r.dungeonKey, r.name]));
  const routes: RouteObservation[] = rules.routes.filter(r => r.targetSec !== null).map(route => {
    const rows = byRoute.get(route.dungeonKey) ?? [];
    const times = rows.map(r => r.run.durationSec);
    const starts = rows.map(r => startOf(r.run));
    const sample = calibrationSample(rows.map(r => timed(r.run)));
    const skips = [...skipped.get(route.dungeonKey)?.values() ?? []].map((row): SkipObservation => {
      const s = calibrationSample(row.runs.map(timed));
      return { missed: row.missed, count: row.runs.length, samples: s.times.length, crews: s.crews, median: s.median, ...(row.held ? { held: row.held } : {}), topShare: measuredShare(s.times) };
    }).sort((a, b) => b.count - a.count || a.missed.join().localeCompare(b.missed.join()));
    return {
      key: route.dungeonKey, name: names.get(route.dungeonKey) ?? route.dungeonKey, bracket: rules.routeBracket[route.dungeonKey] ?? "",
      targetSec: rules.targets[route.dungeonKey]!, count: rows.length,
      median: medianOf(times), p25: quantileOf(times, 0.25), p75: quantileOf(times, 0.75),
      samples: sample.times.length, crews: sample.crews, days: sample.days,
      independentMedian: sample.median, independentP25: sample.p25, independentP75: sample.p75, topShare: measuredShare(sample.times), ready: sample.ready,
      otherStart: starts.filter(s => s.known && s.trigger !== "first combat").length,
      unverifiedStart: starts.filter(s => !s.known).length,
      v2Count: rows.filter(r => r.v2).length, ...(skips.length ? { skips } : {})
    };
  });
  return {
    from, to, totalRuns, ratedRuns, penalisedRuns, v2Runs, skipRuns, routes,
    unrated: [...unrated.entries()].map(([instanceId, row]) => ({ instanceId, name: row.name, count: row.times.length, median: medianOf(row.times),
      levels: row.levels.length ? [Math.min(...row.levels), Math.max(...row.levels)] as [number, number] : null }))
      .sort((a, b) => b.count - a.count || a.instanceId - b.instanceId)
  };
}

export { CALIBRATION_POLICY };
