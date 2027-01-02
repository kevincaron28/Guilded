import { dungeonRole } from "../../companion/dungeon-role.mjs";
import { integrityRole } from "./dungeon-integrity.js";
import { bracketForLevel, routeTargetAt, type BracketedRules } from "./dungeon-november-rules.js";
import { curveExponent, levelScenario, penalized, timeRating, type LevelBand } from "./dungeon-rating.js";
import { characterId, characterScores, rateRun, type ScorePlayer, type ScoreRow, type ScoreRun } from "./public-score.js";
import { ROLES, type Role } from "./recruitment.js";
import { MIN_DURATION_SEC, MAX_DURATION_SEC } from "./dungeon-rules.js";

// Player guidance on the public character page (docs/RAIDER_IO_SCORING_ANALYSIS_2026-10-22.md, item 2).
// - Best next improvement: for each route of the character's bracket, the slowest clear that would
//   raise the season score, and by exactly how much. Each scenario adds one hypothetical run and
//   recomputes best-N arithmetically after reading eligible real runs, using the same
//   timeRating, penalty and rounding as real runs, and a faster run on a route outside best N
//   honestly adds nothing. Times are scenarios under the season's rules, not predictions.
// - Role totals: tank, healer and DPS scores, each from the runs played in that role only. Never
//   added together; a run with no recorded role counts in the overall score only.

/** The smallest season gain a scenario suggests (less when only less is possible): one point is rounding. */
export const GAIN_STEP = 5;

export interface Scenario {
  /** The slowest whole-second clear that earns `gain`; null when any ranked clear does. */
  durationSec: number | null;
  /** What the scenario run itself scores, level penalty included. */
  routePoints: number;
  gain: number;
  /** The bracket's season score after the run. */
  total: number;
  /** Counted routes the run would push out of best N. */
  pushedOut: { key: string; points: number }[];
}
/** The character's level against a route's: rateable ("ok"), too low yet, too high (a carry), or unknown. */
export type LevelFit = "ok" | "below" | "carry" | "unknown";
export interface RoutePlan {
  key: string; name: string; band: LevelBand; targetSec: number;
  best: { points: number; durationSec: number; counted: boolean; evidence: "verified" | "legacy"; confirmations: number } | null;
  fit: LevelFit; penaltyPercent: number;
  /** Null when no run of this route can raise the season score (already 400, or a carry). */
  next: Scenario | null;
}
export interface ImprovementPlan {
  bracket: string; bestCount: number; level: number | null; total: number; counted: number;
  /** The lowest counted route once best N is full: what an uncounted route has to beat. */
  weakest: { key: string; points: number } | null;
  routes: RoutePlan[];
  /** The route needing the least speed for its next gain (null while best N has open places). */
  easiest: RoutePlan | null;
}

/** One season's runs for `me`, scored with `rules`; `level` is the character's level now (null when unknown). */
export interface PlanInput { runs: ScoreRun[]; rules: BracketedRules; me: ScorePlayer; level: number | null; now: Date }
export interface PlanBase { rules: BracketedRules; me: ScorePlayer; bracket: string; runs: ScoreRun[]; before: ScoreRow | undefined; now: Date }

function rowOf(runs: ScoreRun[], rules: BracketedRules, me: ScorePlayer, bracket: string): ScoreRow | undefined {
  const id = characterId(me);
  return characterScores(runs, rules, (player) => characterId(player) === id).find((row) => row.bracket === bracket);
}
const countedRoutes = (row: ScoreRow | undefined) => row?.routes.filter((r) => r.counted) ?? [];

/** The character's season row in `bracket`; scenarios start from its best run per route, which alone decide the selection. */
export function planBase(input: PlanInput, bracket: string): PlanBase {
  const before = rowOf(input.runs, input.rules, input.me, bracket);
  return { rules: input.rules, me: input.me, bracket, runs: before?.routes.map((r) => r.run) ?? [], before, now: input.now };
}

/** What one more ranked run of `key`, in `durationSec` at `level`, would do to the season score. */
export function scenarioAt(base: PlanBase, key: string, durationSec: number, level: number): Scenario {
  const route = base.rules.routes.find((r) => r.dungeonKey === key)!;
  // Arithmetic only: never fabricate completion evidence or bypass official
  // eligibility by inserting a synthetic legacy run into the real scorer.
  // The same level window and level price as a real run (Season 2: the target moves 2% a level, no penalty).
  const level_ = levelScenario(base.rules, route.dungeonKey, level, base.now);
  const routePoints = level_.fit === "ok" ? penalized(timeRating(durationSec, level_.targetSec, curveExponent(base.rules), level_.topShare), level_.penaltyPercent) : 0;
  const bests = new Map((base.before?.routes ?? []).map(r => [r.key, r.points]));
  if (routePoints > (bests.get(key) ?? 0)) bests.set(key, routePoints);
  const n = base.rules.brackets.find(b => b.key === base.bracket)?.bestCount ?? 0;
  const after = [...bests].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
  const kept = new Set(after.map(([key]) => key));
  const total = after.reduce((sum, [, points]) => sum + points, 0);
  return { durationSec, routePoints, gain: total - (base.before?.points ?? 0), total,
    pushedOut: countedRoutes(base.before).filter((r) => !kept.has(r.key)).map((r) => ({ key: r.key, points: r.points })) };
}

/** The slowest clear that adds GAIN_STEP points (or all that is left); null when nothing can be added. */
export function nextGain(base: PlanBase, key: string, targetSec: number, level: number): Scenario | null {
  const most = scenarioAt(base, key, MIN_DURATION_SEC, level).gain;
  if (most <= 0) return null;
  const need = Math.min(GAIN_STEP, most);
  // From 4 x target on, every clear scores the 50-point floor.
  const slowest = MAX_DURATION_SEC;
  const floor = scenarioAt(base, key, slowest, level);
  if (floor.gain >= need) return { ...floor, durationSec: null };
  // The gain only grows as the time drops: the last second that still earns `need`.
  let fast = MIN_DURATION_SEC;
  let slow = slowest;
  while (slow - fast > 1) {
    const mid = Math.floor((fast + slow) / 2);
    if (scenarioAt(base, key, mid, level).gain >= need) fast = mid; else slow = mid;
  }
  return scenarioAt(base, key, fast, level);
}

function levelFit(level: number | null, key: string, band: LevelBand, rules: BracketedRules, now: Date): { fit: LevelFit; at: number; penaltyPercent: number; targetSec: number } {
  const plain = routeTargetAt(rules, key, now)!;
  if (level === null) return { fit: "unknown", at: band.max, penaltyPercent: 0, targetSec: plain };
  const scenario = levelScenario(rules, key, level, now);
  if (scenario.fit === "below") return { fit: "below", at: band.min, penaltyPercent: 0, targetSec: plain };
  if (scenario.fit === "carry") return { fit: "carry", at: level, penaltyPercent: 0, targetSec: plain };
  return { fit: "ok", at: level, penaltyPercent: scenario.penaltyPercent, targetSec: scenario.targetSec ?? plain };
}

/**
 * Best next improvement for `me` in `runs` (one season, scored with `rules`). The bracket is the
 * one for the character's level, else the bracket of their newest rated run; null when neither is rated.
 */
export function planImprovements(input: PlanInput): ImprovementPlan | null {
  const { rules, me, level, now } = input;
  const id = characterId(me);
  const rows = characterScores(input.runs, rules, (player) => characterId(player) === id);
  const newest = (row: ScoreRow) => Math.max(...row.routes.map((r) => r.run.endedAt.getTime()));
  const bracket = level !== null ? bracketForLevel(rules.brackets, level) : rules.brackets.find((b) => b.key === [...rows].sort((a, b) => newest(b) - newest(a))[0]?.bracket);
  if (!bracket) return null;
  const base = planBase(input, bracket.key);
  const before = base.before;
  const counted = countedRoutes(before);
  const ordered = [...counted].sort((a, b) => b.points - a.points || a.key.localeCompare(b.key));
  const weakest = counted.length >= bracket.bestCount ? ordered[ordered.length - 1]! : null;
  const routes = rules.routes.filter((r) => rules.routeBracket[r.dungeonKey] === bracket.key).map((route): RoutePlan => {
    const key = route.dungeonKey;
    const band = rules.levelBands[key]!;
    const own = before?.routes.find((r) => r.key === key);
    const fit = levelFit(level, key, band, rules, now);
    // At the character's level: under Season 2's rules the target already carries the level price.
    const targetSec = fit.targetSec;
    return { key, name: route.name, band, targetSec, best: own ? { points: own.points, durationSec: own.run.durationSec, counted: own.counted,
      evidence: own.run.evidence ? "verified" : "legacy", confirmations: own.run.confirmations } : null,
      fit: fit.fit, penaltyPercent: fit.penaltyPercent, next: fit.fit === "carry" ? null : nextGain(base, key, targetSec, fit.at) };
  }).sort((a, b) => a.band.min - b.band.min || a.band.max - b.band.max || a.name.localeCompare(b.name));
  // Easiest: the clear allowed to be slowest against its target.
  const ease = (r: RoutePlan) => r.next!.durationSec === null ? Number.MAX_VALUE : r.next!.durationSec / r.targetSec;
  const easiest = counted.length < bracket.bestCount ? null
    : routes.filter((r) => r.next && (r.fit === "ok" || r.fit === "unknown")).sort((a, b) => ease(b) - ease(a) || b.next!.gain - a.next!.gain || a.name.localeCompare(b.name))[0] ?? null;
  return { bracket: bracket.key, bestCount: bracket.bestCount, level, total: before?.points ?? 0, counted: counted.length,
    weakest: weakest ? { key: weakest.key, points: weakest.points } : null, routes, easiest };
}

/** A role's score is shown only after this many ranked runs in that role (fewer is too little to mean anything). */
export const MIN_ROLE_RUNS = 3;
export interface RoleScores { role: Role; rows: ScoreRow[]; runs: number }
/** Each role's season scores from the runs `me` played in that role only; runs with no known role are only counted. */
export function roleScores(runs: ScoreRun[], rules: BracketedRules, me: ScorePlayer): { roles: RoleScores[]; unknownRuns: number } {
  const id = characterId(me);
  const roleOf = (player: ScorePlayer) => rules.evidencePolicy === "current-v2" ? integrityRole(player.integrity) : dungeonRole(player.role);
  const roles = ROLES.map((role) => ({ role, rows: characterScores(runs, rules, (player) => characterId(player) === id && roleOf(player) === role),
    runs: runs.filter((run) => { const player = run.players.find((p) => characterId(p) === id); return !!player && roleOf(player) === role && !!rateRun(run, rules, player).score; }).length }));
  const unknownRuns = runs.filter((run) => {
    const player = run.players.find((p) => characterId(p) === id);
    return player && !roleOf(player) && rateRun(run, rules, player).score;
  }).length;
  return { roles, unknownRuns };
}

export interface RoleSummaryRole { role: Role; /** Season score in the bracket from this role's runs only; null below MIN_ROLE_RUNS ranked runs or with no score. */ points: number | null; runs: number;
  /** The routes counted in that score, best first (at most three). */ best: { key: string; points: number; run: ScoreRun }[] }
/**
 * Raider.IO-style role tiles for one bracket: each role's score (separate, never added together), its ranked runs and best routes, and
 * the main role: the role with the most ranked runs (ties: the higher score, then tank, healer, DPS). null when no role has a run.
 */
export function roleSummary(scores: { roles: RoleScores[] }, bracket: string | null): { roles: RoleSummaryRole[]; main: Role | null } {
  const roles = scores.roles.map(({ role, rows, runs }): RoleSummaryRole => {
    const row = bracket && runs >= MIN_ROLE_RUNS ? rows.find((r) => r.bracket === bracket) : undefined;
    const best = row ? row.routes.filter((r) => r.counted).sort((a, b) => b.points - a.points || a.key.localeCompare(b.key)).slice(0, 3).map(({ key, points, run }) => ({ key, points, run })) : [];
    return { role, points: row?.points ?? null, runs, best };
  });
  const main = roles.filter((r) => r.runs > 0).sort((a, b) => b.runs - a.runs || (b.points ?? -1) - (a.points ?? -1) || ROLES.indexOf(a.role) - ROLES.indexOf(b.role))[0]?.role ?? null;
  return { roles, main };
}
