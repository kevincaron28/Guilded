import { BOSS_SCORING_V3, type SkipPart } from "./dungeon-boss-scoring.js";
import { createBracketedDungeonRules, ONE_ROW_APPROVED, type BracketRoute, type BracketedRules } from "./dungeon-november-rules.js";
import { commonShare, proposeShare, TOP_POLICY, type TopScore } from "./dungeon-score-times.js";
import type { RouteObservation } from "./dungeon-season-observations.js";
import { zonedTime } from "./raid-time.js";
import { SEASON2_ENDGAME_ROUTES, SEASON2_WAITING, SEASON3_BANDS, SEASON3_MAX_UNDER, SEASON3_ROUTES, endgameRoutes, season2EndgameBrackets, season2EndgameRoutes } from "./dungeon-endgame-routes.js";

// Season 2 proposal (owner request, 6 November 2026). Season 1 keeps its frozen current-v1 rules;
// this module only PROPOSES the next season from what Season 1 observed. Nothing is scheduled or
// activated until the owner runs `/guilded-season season2-activate`. Formula and owner steps:
// docs/DUNGEON_SEASON_2_PLAN.md.

/** Forever's first raids open on 9 December 2026; 15:00 Pacific is the same 23:00 UTC as Season 1. */
export const SEASON2_DATE = { date: "2026-12-09", hour: 15, timeZone: "America/Los_Angeles" } as const;
/**
 * Season 3 is planned for 27 January 2027, 15:00 Pacific (23:00 UTC, a Wednesday like the other starts): owner decision of 30 November 2026,
 * a short Season 2 so the guessed level 45-60 targets are replaced by measured ones. Only one season can wait to start, so it is scheduled
 * after Season 2 has started (the owner reminder in season2-reminder.ts asks for it a week ahead); nothing schedules it by itself.
 */
export const SEASON3_DATE = { date: "2027-01-27", hour: 15, timeZone: "America/Los_Angeles" } as const;
/** The planned official season starts, in order (number, date). The owner reminder and the activation default read this list. */
export const PLANNED_SEASONS = [{ number: 2, ...SEASON2_DATE }, { number: 3, ...SEASON3_DATE }] as const;

/** A planned start as an instant. */
export const plannedStart = (p: { date: string; hour: number; timeZone: string }): Date => {
  const [year, month, day] = p.date.split("-").map(Number) as [number, number, number];
  return zonedTime(year, month, day, p.hour, 0, p.timeZone);
};
/** The next planned season that has not started at `now` (the season a review measures for), or the last one when every planned date has passed. */
export const nextPlannedStart = (now: Date): Date => { const starts = PLANNED_SEASONS.map(plannedStart); return starts.find(at => at > now) ?? starts.at(-1)!; };
/** "Season 3" for a start on or after its planned day, whatever the exact hour. */
export const seasonNameAt = (startsAt: Date): string => `Season ${[...PLANNED_SEASONS].reverse().find(p => startsAt.toISOString().slice(0, 10) >= p.date)?.number ?? 2}`;

export const TARGET_POLICY = {
  /** From this many full clears (one time per group and day) by this many groups, the target is their median (Season 3, 26 December 2026). */
  minSamples: 8, minCrews: 3,
  /** Enough times of one short route when the review hold keeps most of its runs: the estimate is plainly wrong there, and no score is worse than a rough one. */
  minHeldSamples: 4,
  /** Below that the old target stays an estimate, pulled toward the clears there are: it weighs as much as this many of them. */
  priorWeight: 8,
  /** A new target stays within this multiple of the old one (a thin or farmed sample cannot move it further). */
  floor: 0.5, ceiling: 2,
  /** A measured short route can be far under half of the whole dungeon (two bosses of six in Sunken Temple: a sixth of it). */
  skipFloor: 0.05,
  roundSec: 60, minSec: 300, maxSec: 7200
} as const;

export type TargetBasis = "measured" | "blended" | "carried";
export interface TargetProposal { targetSec: number; basis: TargetBasis; samples: number; note: string }

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * One route's target for the next season (the time that earns 200 points).
 * - measured: the median full clear, one time per group and day, from 8 of them by 3 groups,
 * - blended: fewer clears; the old target and those clears averaged (the old target weighs 8 clears), still marked as an estimate,
 * - carried: no clear at all; the old target stays, still marked as an estimate.
 * Always within 0.5x-2x of the old target and rounded to a whole minute.
 */
export function proposeTarget(priorSec: number, obs: Pick<RouteObservation, "samples" | "independentMedian" | "crews"> | undefined): TargetProposal {
  const samples = obs?.samples ?? 0;
  const median = obs?.independentMedian ?? null;
  if (median === null || samples < 1) return { targetSec: priorSec, basis: "carried", samples, note: "no full clear yet; the old estimate is kept" };
  const measured = samples >= TARGET_POLICY.minSamples && obs!.crews >= TARGET_POLICY.minCrews;
  // Averaged on the ratio scale: half the time and twice the time are the same distance from the estimate.
  const raw = measured ? median : priorSec * Math.pow(median / priorSec, samples / (samples + TARGET_POLICY.priorWeight));
  const bounded = clamp(raw, priorSec * TARGET_POLICY.floor, priorSec * TARGET_POLICY.ceiling);
  const targetSec = clamp(Math.round(bounded / TARGET_POLICY.roundSec) * TARGET_POLICY.roundSec, TARGET_POLICY.minSec, TARGET_POLICY.maxSec);
  return { targetSec, basis: measured ? "measured" : "blended", samples,
    note: measured ? "median full clear" : `estimate moved toward ${samples} full clear(s)` };
}

/**
 * The skips of a route that get a target of their own: the same evidence as a measured full clear target (8 times by 3 groups that all left
 * the same bosses alive, those held for review too). Never longer than the whole target. With `common` (a season with 400 times) each also
 * gets its own 400 time, measured like a dungeon's.
 */
export function proposeSkips(key: string, targetSec: number, obs: Pick<RouteObservation, "skips"> | undefined, common?: number): SkipPart[] {
  return (obs?.skips ?? []).filter(s => s.median !== null && s.crews >= TARGET_POLICY.minCrews
      && s.samples >= ((s.held ?? 0) > s.count / 2 ? TARGET_POLICY.minHeldSamples : TARGET_POLICY.minSamples))
    .map(s => {
      const part = Math.round(clamp(s.median! / targetSec, TARGET_POLICY.skipFloor, 1) * 1000) / 1000;
      return { dungeonKey: key, missed: s.missed, part, runs: s.samples, ...(common === undefined ? {} : { top: proposeShare(s.topShare, s.samples, common, Math.round(part * targetSec)) }) };
    });
}

/** `added`: a route Season 1 never had (Season 2 endgame, dungeon-endgame-routes.ts): starts from its design target, moved by the clears Season 1 recorded on it. */
export interface Season2Row extends TargetProposal { key: string; name: string; bracket: string; previousSec: number; added?: true }
export interface Season2Proposal { rules: BracketedRules; rows: Season2Row[]; counts: Record<TargetBasis, number>; added: number; /** Skips with a measured target of their own. */ skips: SkipPart[]; waiting: readonly { id: string; reason: string }[] }

/**
 * The next season's rules: the running season's routes, level bands, brackets and over-level penalty unchanged and targets from
 * `proposeTarget`. The softer curve and the review hold of the running season come along, and skips count by boss rule 3 (26 December 2026: they
 * were dropped here, so Season 3 would have lost the 12 December fixes). Measured routes are recorded as recalibrations from the
 * season start; every other route stays flagged "provisional". Throws when the result is not a valid rule set.
 */
/** A season planned from here on can have the routes Season 2 could not gain any more (SEASON3_ROUTES). */
export const AFTER_SEASON2_START = Date.parse("2026-12-10T00:00:00Z");
export type Season2Policy = "current-v1" | "current-v2";
/**
 * Scoring model 2 defaults (docs/plans/DUNGEON_SCORING_V2.md): parties of 3 or more.
 * Owner decision, 30 November 2026: up to 2 levels under and only 3 over (`maxOver`), so carries stay unranked.
 * Owner decision, 4 December 2026: 2% of the time per level of difference (was 5%). Season 1's 335 fitted runs showed about 1% per
 * level: groups 3-6 levels over ran at the band's pace and 3+ under only 7% slower, so 5% punished over-level groups and rewarded
 * under-level ones.
 */
export const SCORING_V2 = { version: 2 as const, timePerLevel: 0.02, minParty: 3, maxOver: 3 };
/** Best-N per bracket that Season 2 sets whatever the base rules say (owner decision, 30 November 2026: 45-59 counts the best 3 of its 4 routes). */
export const SEASON2_BEST_COUNT: Readonly<Record<string, number>> = { "45-59": 3 };
export function season2Proposal(base: BracketedRules, observations: RouteObservation[], startsAt: Date, policy: Season2Policy = "current-v2", scoring: BracketedRules["scoring"] = undefined, bossScoring?: BracketedRules["bossScoring"] | null, oneRow = ONE_ROW_APPROVED): Season2Proposal {
  // `since` is the day a rule was switched on in a running season; a new season has it from its first run.
  // The next season scores skips against a target that matches the bosses killed (version 3; Kevin, 26 December 2026) unless told otherwise.
  const picked = bossScoring === null ? null : bossScoring ?? (base.bossScoring?.version === 3 ? base.bossScoring : BOSS_SCORING_V3);
  const byKey = new Map(observations.map(o => [o.key, o]));
  // Every Season 2 endgame route (levels 45-60, plus Drowned City) the base rules lack joins with zero observations: a current-v2
  // season cannot gain routes later. Their brackets join too, with best-N capped by the routes that exist.
  const known = new Set(base.routes.map(r => r.dungeonKey));
  const afterSeason2 = startsAt.getTime() >= AFTER_SEASON2_START;
  const later = afterSeason2 ? SEASON3_ROUTES : [];
  const moved = afterSeason2 ? SEASON3_BANDS : {};
  const banded = (route: BracketRoute): BracketRoute => {
    const to = moved[route.dungeonKey];
    if (!to || !route.competitionBand || !base.brackets.some(b => b.key === to.bracket)) return route;
    const band = { ...route.competitionBand, min: to.min, max: to.max };
    return { ...route, participationBand: { ...band }, competitionBand: band };
  };
  const extra = [...season2EndgameRoutes(), ...endgameRoutes(later)].filter(r => !known.has(r.dungeonKey)).map(banded);
  const running = base.routes.map(banded);
  const brackets = [...base.brackets, ...season2EndgameBrackets(extra).filter(b => !base.brackets.some(x => x.key === b.key))]
    .map(b => SEASON2_BEST_COUNT[b.key] ? { ...b, bestCount: Math.min(b.bestCount, SEASON2_BEST_COUNT[b.key]!) } : b);
  const rows: Season2Row[] = [...running, ...extra].filter(r => r.targetSec !== null).map(route => {
    const isNew = !known.has(route.dungeonKey);
    const previousSec = base.targets[route.dungeonKey] ?? route.targetSec!;
    const band = route.competitionBand!;
    const bracket = (moved[route.dungeonKey] ? undefined : base.routeBracket[route.dungeonKey]) ?? brackets.find(b => b.min <= band.min && band.max <= b.max)?.key ?? "";
    // A new route starts from its design target and moves with the clears Season 1 recorded on it (reviewSeason2 observes them under
    // the new routes; owner decision, 4 December 2026), by the same measured/blended rule and 0.5x-2x bound as every other route.
    const proposal = proposeTarget(previousSec, byKey.get(route.dungeonKey));
    return { key: route.dungeonKey, name: route.name, bracket, previousSec,
      ...(isNew && proposal.basis === "carried" ? { ...proposal, note: "new route: no full clear yet, provisional design target" } : proposal),
      ...(isNew ? { added: true as const } : {}) };
  });
  // Measured on the season that ends, so a skip target of an earlier season never carries over.
  // From the first season after Season 2, every dungeon has its own time for 400 points, measured with the targets and fixed for the season
  // (dungeon-score-times.ts; Kevin, 1 January 2027). Season 2 and every season before it never carry it.
  const common = afterSeason2 ? commonShare(rows.map(r => ({ share: byKey.get(r.key)?.topShare, samples: byKey.get(r.key)?.samples ?? 0 }))) : undefined;
  const topScore: TopScore | undefined = common === undefined ? undefined : { version: 1, share: Math.round(common * 100) / 100, hold: TOP_POLICY.hold,
    routes: Object.fromEntries(rows.map(r => { const o = byKey.get(r.key); return [r.key, { share: proposeShare(o?.topShare, o?.samples ?? 0, common, r.targetSec), runs: o?.samples ?? 0 }]; })) };
  const skips = rows.flatMap(r => proposeSkips(r.key, r.targetSec, byKey.get(r.key), common));
  const bossRule = picked && (picked.version === 3 ? { version: picked.version, share: picked.share, ...(picked.more === undefined ? {} : { more: picked.more }), ...(skips.length ? { skips } : {}) } : { version: picked.version });
  const planIds = new Set([...SEASON2_ENDGAME_ROUTES, ...later].map(r => r.planId));
  const still = SEASON2_WAITING.filter(w => !planIds.has(w.id));
  const waiting = [...(base.provisional?.waiting ?? []).filter(w => !planIds.has(w.id) && !still.some(x => x.id === w.id)), ...still];
  const target = new Map(rows.map(r => [r.key, r.targetSec]));
  const changed = rows.filter(r => r.basis === "measured");
  const rules = createBracketedDungeonRules({
    ...(base.gameEdition ? { gameEdition: base.gameEdition } : {}),
    // The route's own starting target is the Season 2 one; Season 1's recalibrations never carry over.
    routes: [...running, ...extra].map(r => r.targetSec === null ? r : { ...r, targetSec: target.get(r.dungeonKey)! }),
    brackets, overlevelPenalty: base.overlevelPenalty, evidencePolicy: policy, ...(scoring ? { scoring: afterSeason2 ? { ...scoring, maxUnder: scoring.maxUnder ?? SEASON3_MAX_UNDER } : scoring } : {}), ...(bossRule ? { bossScoring: bossRule } : {}),
    ...(base.curve ? { curve: { version: base.curve.version, exponent: base.curve.exponent } } : {}),
    // One row per player from the first season after Season 2, once approved (ROADMAP WS18), and in every season that follows one.
    ...(afterSeason2 && oneRow || base.onePlayer ? { onePlayer: 1 as const } : {}),
    ...(base.fastReview ? { fastReview: { version: base.fastReview.version, share: base.fastReview.share } } : {}),
    ...(topScore ? { topScore } : {}),
    // Season 1's leniency (50% presence, the wider level window) comes along on current-v1 (owner decision, 30 November 2026): "current-v1"
    // means Season 1's window. It never applies to current-v2 (leniencyOf).
    ...(policy === "current-v1" ? { leniency: 1 as const } : {}),
    provisional: { plan: "season-2-from-season-1", waiting },
    ...(changed.length ? { recalibrations: changed.map(r => ({ dungeonKey: r.key, targetSec: r.targetSec, from: startsAt.toISOString(), runs: Math.max(1, r.samples) })) } : {})
  });
  return { rules, rows, skips: picked?.version === 3 ? skips : [], added: rows.filter(r => r.added).length, waiting, counts: { measured: rows.filter(r => r.basis === "measured").length, blended: rows.filter(r => r.basis === "blended").length,
    carried: rows.filter(r => r.basis === "carried").length } };
}
