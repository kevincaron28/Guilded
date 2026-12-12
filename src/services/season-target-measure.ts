import { routeTargetAt, type BracketedRules, type TargetRecalibration } from "./dungeon-november-rules.js";
import { rateRun, type ScoreRun } from "./public-score.js";

// Read-only: route targets measured from the season's real public runs (12 Dec 2026 scoring review, recommendation 5). A route's new
// target is the median time of its ranked full clears, so a typical clear scores about 200 and only the fastest groups reach 400.
// A provisional season applies it as a recalibration (dungeon-november-rules.ts): runs that end after `from` use it; a score already
// earned keeps the target it was earned under.

/** Enough evidence to move a target: this many ranked full clears by this many different parties. */
export const MEASURE_POLICY = { minRuns: 8, minCrews: 3, /** Smaller moves are noise. */ minChange: 0.1, /** Never more than this far in one step. */ maxFactor: 2 } as const;

export interface MeasuredTarget { key: string; name: string; bracket: string; currentSec: number; medianSec: number | null; runs: number; crews: number;
  /** The target to apply, or null when the sample is too thin, the move too small, or outside 0.5x-2x. */
  proposedSec: number | null; why: string }

const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.floor(sorted.length / 2)]!) / 2;
};

/**
 * Every rated route of `brackets` (all brackets when empty) with its measured median. Only runs that rank under `rules` count, with every
 * required boss killed (a skip run is not a clear), no level price on the target (the group sits in the route's own band) and not held.
 */
export function measureTargets(runs: ScoreRun[], rules: BracketedRules, now: Date, brackets: readonly string[] = []): MeasuredTarget[] {
  const byKey = new Map<string, { seconds: number[]; crews: Set<string> }>();
  for (const run of runs) {
    const score = rateRun(run, rules).score;
    if (!score || (score.bosses && score.bosses.killed < score.bosses.total)) continue;
    // A group above or below the band raced a different target (scoring model 2): it does not measure this one.
    const plain = routeTargetAt(rules, score.key, run.endedAt);
    if (!plain || score.penaltyPercent > 0 || levelPriced(run, rules, score.key)) continue;
    const row = byKey.get(score.key) ?? { seconds: [], crews: new Set<string>() };
    row.seconds.push(run.durationSec);
    row.crews.add(run.players.map((p) => `${p.character.toLowerCase()}-${p.realm.toLowerCase()}`).sort().join("|"));
    byKey.set(score.key, row);
  }
  return rules.routes.filter((r) => r.targetSec !== null && (!brackets.length || brackets.includes(rules.routeBracket[r.dungeonKey] ?? ""))).map((route) => {
    const key = route.dungeonKey;
    const currentSec = routeTargetAt(rules, key, now)!;
    const sample = byKey.get(key);
    const medianSec = median(sample?.seconds ?? []);
    const base = { key, name: route.name, bracket: rules.routeBracket[key]!, currentSec, medianSec, runs: sample?.seconds.length ?? 0, crews: sample?.crews.size ?? 0 };
    if (medianSec === null || base.runs < MEASURE_POLICY.minRuns || base.crews < MEASURE_POLICY.minCrews) return { ...base, proposedSec: null, why: `needs ${MEASURE_POLICY.minRuns} full clears by ${MEASURE_POLICY.minCrews} parties` };
    const proposed = Math.max(300, Math.round(medianSec / 60) * 60);
    if (proposed > currentSec * MEASURE_POLICY.maxFactor || proposed < currentSec / MEASURE_POLICY.maxFactor) return { ...base, proposedSec: null, why: "outside 0.5x-2x of the current target: review the route" };
    if (Math.abs(proposed - currentSec) < currentSec * MEASURE_POLICY.minChange) return { ...base, proposedSec: null, why: "within 10% of the current target" };
    return { ...base, proposedSec: proposed, why: "median of full clears" };
  });
}

/** Whether a run's party sits outside the route's band, so its target carried a level price. */
function levelPriced(run: ScoreRun, rules: BracketedRules, key: string): boolean {
  const band = rules.levelBands[key];
  if (!band || !rules.scoring) return false;
  return run.players.some((p) => (p.level !== null && p.level > band.max) || (typeof p.minLevel === "number" && p.minLevel < band.min));
}

/**
 * The recalibration list after applying the measured targets (appended to the rules' own list, in time order). `from`: the runs that use the
 * new target end at or after it. The 12 Dec 2026 review passes the season's start (Season 2 was three days old and its endgame targets were
 * provisional guesses), so every run of the season is rated against the measured target, and the review hold judges them by it too.
 */
export function withMeasuredTargets(rules: BracketedRules, measured: readonly MeasuredTarget[], from: Date): TargetRecalibration[] {
  const last = Math.max(0, ...(rules.recalibrations ?? []).map((c) => Date.parse(c.from)));
  const at = new Date(Math.max(from.getTime(), last)).toISOString();
  const added = measured.filter((m) => m.proposedSec !== null).map((m) => ({ dungeonKey: m.key, targetSec: m.proposedSec!, from: at, runs: Math.max(1, m.runs) }));
  return [...(rules.recalibrations ?? []), ...added];
}

export function measureLines(measured: readonly MeasuredTarget[]): string[] {
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  return measured.map((m) => `${m.bracket.padEnd(6)} ${m.name.padEnd(34)} target ${mmss(m.currentSec)}  median ${m.medianSec === null ? "-" : mmss(m.medianSec)}  ${m.runs} clears/${m.crews} parties  ${m.proposedSec !== null ? `-> ${mmss(m.proposedSec)}` : `kept (${m.why})`}`);
}
