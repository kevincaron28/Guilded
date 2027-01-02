/**
 * The times a dungeon's points stand for (Season 3; Kevin, 1 January 2027: "make sure the time for 400 is perfectly optimal, achievable but
 * difficult to achieve, take example on Raider.IO scoring in retail"). docs/plans/SEASON3_400_TIMES_2027-01-01.md.
 *
 * Every dungeon has two times: the target, a typical full clear, worth 200, and its own 400 time, which about 1 group in 100 beats. A season
 * without `topScore` (Season 2 and every one before it) has one curve for every dungeon, where 400 takes 40% of the target everywhere.
 *
 * THE place to read them: `scoreTimes(rules)` and `routeTimes(rules, key)`. Pages, titles and goals use these, never a number of their own.
 */
export interface TopRoute { /** The 400 time as a part of the target. */ share: number; /** Full clears (one per group and day) it was measured on. */ runs: number }
export interface TopScore { version: 1; /** For a route with no share of its own. */ share: number; /** A run under this part of its 400 time waits for an officer's review. */ hold: number; routes: Record<string, TopRoute> }

export const TOP_POLICY = {
  /** The 400 time as a part of the target for a dungeon nobody has measured: what the well-run dungeons of Season 2 gave. */
  share: 0.6,
  /** How many clears that common share weighs against a dungeon's own. */
  priorWeight: 12,
  /** From this many clears a dungeon says something about its own share, and from this many its 400 time is not marked as an estimate. */
  minSamples: 5, firmSamples: 20,
  /** Nothing outside these, however the clears are spread. */
  lowest: 0.4, highest: 0.75,
  hold: 0.85, roundSec: 30
} as const;
/** From "1 in 10" to "1 in 100" on a normal spread (2.326 / 1.2816 standard deviations). */
const TENTH_TO_HUNDREDTH = 2.326 / 1.2816;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
/** A value `fraction` of the way up a list, between two entries when it falls there. */
function quantile(values: readonly number[], fraction: number): number {
  const a = [...values].sort((x, y) => x - y), at = (a.length - 1) * fraction, low = Math.floor(at);
  return a[low]! + (a[Math.min(low + 1, a.length - 1)]! - a[low]!) * (at - low);
}

/**
 * How far ahead of the typical group the best 1 in 100 would be, as a part of the typical time: the lead of the fastest tenth, carried on.
 * One very fast or doubtful run cannot move it. Null under `minSamples` clears.
 */
export function measuredShare(times: readonly number[]): number | null {
  if (times.length < TOP_POLICY.minSamples) return null;
  return Math.pow(quantile(times, 0.1) / quantile(times, 0.5), TENTH_TO_HUNDREDTH);
}
/** The common share of the routes with enough clears to trust, each weighing its clears; the policy's own without any. */
export function commonShare(routes: readonly { share: number | null | undefined; samples: number }[]): number {
  const firm = routes.filter((r) => r.share && r.samples >= TOP_POLICY.firmSamples);
  const weight = firm.reduce((sum, r) => sum + r.samples, 0);
  return weight ? Math.exp(firm.reduce((sum, r) => sum + r.samples * Math.log(r.share!), 0) / weight) : TOP_POLICY.share;
}
/** A route's share: its own, pulled toward the common one while it has few clears, within the policy's limits and on a round 400 time. */
export function proposeShare(own: number | null | undefined, samples: number, common: number, targetSec: number): number {
  const n = own ? samples : 0;
  const raw = Math.exp((n * Math.log(own || common) + TOP_POLICY.priorWeight * Math.log(common)) / (n + TOP_POLICY.priorWeight));
  const step = TOP_POLICY.roundSec, low = Math.ceil(TOP_POLICY.lowest * targetSec / step), high = Math.floor(TOP_POLICY.highest * targetSec / step);
  return Math.round(clamp(Math.round(raw * targetSec / step), low, high) * step / targetSec * 10_000) / 10_000;
}

/** The exponent that makes the 400 time worth exactly twice the target's points. */
const topExponent = (share: number) => Math.LN2 / -Math.log(share);
/**
 * Points for a time before any level penalty: 200 on the target. Slower runs follow the season's own curve. Faster ones too, unless the
 * route has a 400 time (`share` of the target): then the points climb to 400 there. Always 50 to 400.
 */
export function pointsForTime(seconds: number, target: number | null, exponent = 1, share?: number): number {
  if (!target || seconds <= 0) return 0;
  const ratio = target / seconds;
  const e = share && seconds < target ? topExponent(share) : exponent;
  return Math.max(50, Math.min(400, Math.round(200 * (e === 1 ? ratio : Math.pow(ratio, e)))));
}
/** The slowest time worth `points` (200 to 400) on this target. */
export function timeForPoints(points: number, target: number, exponent = 1, share?: number): number {
  return Math.round(target * Math.pow(points / 200, -1 / (share ? topExponent(share) : exponent)));
}

export const topShareOf = (top: TopScore | undefined, key: string): number | undefined => top && (top.routes[key]?.share ?? top.share);

interface TimedRules { targets: Record<string, number>; routes: readonly { dungeonKey: string; name: string }[]; routeBracket: Record<string, string>; curve?: { exponent: number } | undefined; topScore?: TopScore | undefined }
export interface ScoreTimes { key: string; name: string; bracket: string; /** Seconds for 200, 300, 350 and 400 points, at the dungeon's own levels and with every required boss killed. */ sec200: number; sec300: number; sec350: number; sec400: number;
  /** Measured on fewer than 20 full clears: it can still move before the season starts, and pages mark it. */ estimate: boolean; runs: number }
/** One dungeon's times under these rules, or null when it is not rated. */
export function routeTimes(rules: TimedRules, key: string): ScoreTimes | null {
  const target = rules.targets[key], route = rules.routes.find((r) => r.dungeonKey === key);
  if (!target || !route) return null;
  const exponent = rules.curve?.exponent ?? 1, share = topShareOf(rules.topScore, key), at = (points: number) => timeForPoints(points, target, exponent, share);
  const runs = rules.topScore?.routes[key]?.runs ?? 0;
  return { key, name: route.name, bracket: rules.routeBracket[key] ?? "", sec200: target, sec300: at(300), sec350: at(350), sec400: at(400), estimate: !!rules.topScore && runs < TOP_POLICY.firmSamples, runs };
}
/** Every rated dungeon's times, in the rules' own order. */
export const scoreTimes = (rules: TimedRules): ScoreTimes[] => rules.routes.flatMap((route) => routeTimes(rules, route.dungeonKey) ?? []);
