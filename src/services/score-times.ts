import { routeTargetAt, type BracketedRules } from "./dungeon-november-rules.js";
import { curveExponent, reviewHoldReason, timeRating } from "./dungeon-rating.js";
import { MAX_DURATION_SEC } from "./dungeon-rules.js";
import { SCORE_MAX, SCORE_ON_TARGET } from "./score-explain.js";
import type { ScoreBasis } from "./public-score.js";

// "How do I get a higher score?" (Kevin, 1 January 2027: his friend asked how to score 400 and there was no answer to give). The time each
// score needs on a dungeon, and how much faster a run has to be for its next step. Nothing is listed here: every time is found by asking
// the season's own scoring function (timeRating), so a season with another curve or a 400 time of its own needs no change in this file.

/** The scores a dungeon page gives a time for. */
export const SCORE_GOALS = [SCORE_ON_TARGET, 250, 300, 350, SCORE_MAX] as const;

/** What a time is worth against a target, under these rules: the one place this file scores a time. */
const pointsAt = (rules: BracketedRules, targetSec: number) => (seconds: number): number => timeRating(seconds, targetSec, curveExponent(rules));

/** The slowest whole second that still earns `points`, or null when no time does. A faster run never scores less, so halving finds it. */
export function slowestFor(points: number, score: (seconds: number) => number): number | null {
  if (score(1) < points) return null;
  let fast = 1, slow = MAX_DURATION_SEC;
  if (score(slow) >= points) return slow;
  while (slow - fast > 1) {
    const middle = Math.floor((fast + slow) / 2);
    if (score(middle) >= points) fast = middle; else slow = middle;
  }
  return fast;
}
/** The time to show for a score: the target itself for 200 (rounding would allow a few seconds more), else the slowest time that earns it. */
const goalSeconds = (rules: BracketedRules, targetSec: number, points: number): number | null =>
  points === SCORE_ON_TARGET ? targetSec : slowestFor(points, pointsAt(rules, targetSec));
/** Whether a run this fast waits for somebody to confirm it before it counts (the season's review hold). */
const waitsForReview = (rules: BracketedRules, targetSec: number, seconds: number): boolean => reviewHoldReason(rules, seconds, targetSec, null) !== undefined;

export interface ScoreTime { points: number; seconds: number; review: boolean }
export interface RouteTimes { times: ScoreTime[]; /** The route's levels, and whether its target is still an estimate. */ min: number; max: number; estimate: boolean }

/** The times of one dungeon or wing at its own levels with every required boss killed; null for a route without a target. */
export function routeTimes(rules: BracketedRules, key: string, at: Date): RouteTimes | null {
  const targetSec = routeTargetAt(rules, key, at), band = rules.levelBands[key];
  if (!targetSec || !band) return null;
  const times = SCORE_GOALS.flatMap((points) => { const seconds = goalSeconds(rules, targetSec, points); return seconds === null ? [] : [{ points, seconds, review: waitsForReview(rules, targetSec, seconds) }]; });
  return { times, min: band.min, max: band.max, estimate: !!rules.catalog.find((route) => route.dungeonKey === key)?.provisional };
}

export interface NextStep { points: number; seconds: number; fasterBy: number; review: boolean }
/**
 * The next score goal of a ranked run, with the same group, levels and bosses: what time it needs and how much faster that is. Null at 400,
 * and for a run scored with a level penalty (its points are not its time's alone).
 */
export function nextStep(rules: BracketedRules, run: { durationSec: number; points: number }, basis: ScoreBasis): NextStep | null {
  if (basis.penaltyPercent) return null;
  const points = SCORE_GOALS.find((goal) => goal > run.points);
  if (points === undefined) return null;
  const counted = goalSeconds(rules, basis.targetSec, points);
  // What skipped bosses add to the time stays added.
  const seconds = counted === null ? 0 : counted - (basis.countedSec - run.durationSec);
  if (seconds < 1 || seconds >= run.durationSec) return null;
  return { points, seconds, fasterBy: run.durationSec - seconds, review: waitsForReview(rules, basis.targetSec, seconds) };
}
