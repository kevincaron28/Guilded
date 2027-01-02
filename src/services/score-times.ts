import type { BracketedRules } from "./dungeon-november-rules.js";
import { curveExponent, reviewHoldReason } from "./dungeon-rating.js";
import { pointsForTime, routeTimes, timeForPoints, topShareOf } from "./dungeon-score-times.js";
import type { ScoreBasis } from "./public-score.js";
import { SCORE_MAX, SCORE_ON_TARGET } from "./score-explain.js";

// "How do I get a higher score?" (Kevin, 1 January 2027: his friend asked how to score 400 and there was no answer to give): the times a
// dungeon's page lists and a run's next step. Every time comes from dungeon-score-times.ts, the one place that knows them; none is written here.

/** The scores a dungeon page gives a time for. */
export const SCORE_GOALS = [SCORE_ON_TARGET, 250, 300, 350, SCORE_MAX] as const;

export interface ScoreTime { points: number; seconds: number; /** A run this fast waits for somebody to confirm it before it counts. */ review: boolean }
export interface DungeonTimes { times: ScoreTime[]; /** The dungeon's own levels, and whether its times were measured on few clears. */ min: number; max: number; estimate: boolean }

/** The times of one dungeon or wing at its own levels with every required boss killed; null for a route without a target. */
export function dungeonTimes(rules: BracketedRules, key: string): DungeonTimes | null {
  const row = routeTimes(rules, key), band = rules.levelBands[key];
  if (!row || !band) return null;
  const share = topShareOf(rules.topScore, key), target = row.sec200;
  const seconds = [target, timeForPoints(250, target, curveExponent(rules), share), row.sec300, row.sec350, row.sec400];
  return { times: SCORE_GOALS.map((points, i) => ({ points, seconds: seconds[i]!, review: reviewHoldReason(rules, seconds[i]!, target, null, share) !== undefined })), min: band.min, max: band.max, estimate: row.estimate };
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
  const exponent = curveExponent(rules), share = basis.topSec === undefined ? undefined : basis.topSec / basis.targetSec;
  let counted = timeForPoints(points, basis.targetSec, exponent, share);
  // The time is rounded to the second: never promise one that falls a point short.
  while (counted > 1 && pointsForTime(counted, basis.targetSec, exponent, share) < points) counted--;
  // What skipped bosses add to the time stays added.
  const seconds = counted - (basis.countedSec - run.durationSec);
  if (seconds < 1 || seconds >= run.durationSec) return null;
  return { points, seconds, fasterBy: run.durationSec - seconds, review: reviewHoldReason(rules, seconds, basis.targetSec, null, share) !== undefined };
}
