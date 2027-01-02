import type { SkipPart } from "./dungeon-boss-scoring.js";
import { sameDifficulty } from "./dungeon-difficulty.js";
import { z } from "zod";
import { GAME_EDITIONS } from "../../companion/game-edition.mjs";
import { wingBossName } from "./dungeon-bosses.js";

// Version 5 is opt-in. No default preset, database access or season activation.
export const novemberDungeonKey = (key: string): boolean => /^[1-9]\d{0,5}(?::[a-z][a-z0-9-]{0,39})?$/.test(key);
const identityBase = z.object({
  ids: z.array(z.number().int().positive().max(1000000)).max(20),
  npcIds: z.array(z.number().int().positive().max(1000000)).max(20).optional(),
  names: z.array(z.string().trim().min(1).max(100)).max(20)
});
const identitySchema = identityBase.refine(b => b.ids.length + b.names.length + (b.npcIds?.length ?? 0) > 0, "Encounter evidence is required");
const bandSchema = z.object({ min: z.number().int().min(1).max(100), max: z.number().int().min(1).max(100), difficultyId: z.number().int().min(0) })
  .refine(b => b.min <= b.max);
const routeSchema = z.object({
  dungeonKey: z.string().refine(novemberDungeonKey), instanceId: z.number().int().positive().max(999999),
  name: z.string().trim().min(1).max(100),
  completion: identitySchema, requiredEncounters: z.array(identitySchema).max(40),
  routeStandard: z.string().trim().min(1).max(500),
  participationBand: bandSchema,
  targetSec: z.number().int().min(1).max(14400).nullable(),
  timing: z.object({
    reviewId: z.string().min(1).max(80), reviewedAt: z.string().datetime(),
    basis: z.enum(["legacy-design-unverified", "guide-estimate", "native-timer", "measured"]),
    clock: z.string().min(1).max(200), note: z.string().min(1).max(500),
    sources: z.array(z.string().url()).max(12),
    rangeSec: z.object({ min: z.number().int().positive(), max: z.number().int().max(14400) }).refine(r => r.min <= r.max).optional()
  }).optional(),
  verification: z.object({ build: z.string().trim().min(1).max(100), runRef: z.string().trim().min(1).max(100),
    fullRoute: z.literal(true).optional(),
    method: z.literal("source-reviewed").optional(), sources: z.array(z.string().url()).max(40).optional() })
});
export type NovemberRoute = z.infer<typeof routeSchema>;
type EncounterIdentity = NovemberRoute["completion"];
const normalize = (name: string) => name.trim().normalize("NFC").toLowerCase();
const tokens = (b: EncounterIdentity) => [...b.ids.map(id => `id:${id}`), ...(b.npcIds ?? []).map(id => `npc:${id}`), ...b.names.map(n => `name:${normalize(n)}`)];

export function validatedNovemberRoutes(value: unknown): NovemberRoute[] {
  const routes = checkedRoutes(z.array(routeSchema).min(8).max(100).parse(value));
  if (routes.filter(r => r.targetSec !== null).length < 8) throw new Error("At least eight calibrated rated routes are required");
  return routes;
}

function checkedRoutes<T extends NovemberRoute>(routes: T[]): T[] {
  const keys = new Set<string>();
  const evidenceOwners = new Map<string, string>();
  for (const r of routes) {
    if (Number(r.dungeonKey.split(":")[0]) !== r.instanceId || keys.has(r.dungeonKey)) throw new Error("Duplicate or mismatched route key");
    keys.add(r.dungeonKey);
    // A shared map must use explicit wing keys for every registered route.
    if (routes.filter(other => other.instanceId === r.instanceId).length > 1 && !r.dungeonKey.includes(":")) throw new Error("Shared maps require wing keys");
    for (const token of [r.completion, ...r.requiredEncounters].flatMap(tokens)) {
      const key = `${r.instanceId}/${r.participationBand.difficultyId}/${token}`;
      const owner = evidenceOwners.get(key);
      if (owner && owner !== r.dungeonKey) throw new Error("Encounter evidence is shared by different wings");
      evidenceOwners.set(key, r.dungeonKey);
    }
  }
  return routes;
}

export function createNovemberDungeonRules(input: unknown) {
  const routes = validatedNovemberRoutes(input);
  const rated = routes.filter(r => r.targetSec !== null);
  return {
    version: 5, model: "distinct-dungeons", pointsPerDungeon: 200, speedBonus: 0,
    minimumPresence: 0.8, automaticCompletionOnly: true, minimumScore: 50, maximumScore: 400,
    bestCount: 8, competitionLevel: 60, participationModel: "weekly-variety-v1",
    routeEvidenceVersion: 1, routes,
    targets: Object.fromEntries(rated.map(r => [r.dungeonKey, r.targetSec!])),
    levelBands: Object.fromEntries(rated.map(r => [r.dungeonKey, { min: 60, max: 60, difficultyId: r.participationBand.difficultyId }])),
    participationLevelBands: Object.fromEntries(routes.map(r => [r.dungeonKey, { ...r.participationBand }])),
    catalog: rated.map(r => ({ dungeonKey: r.dungeonKey, instanceId: r.instanceId, name: r.name, targetSec: r.targetSec!, minLevel: 60, maxLevel: 60 }))
  };
}
export type NovemberRules = ReturnType<typeof createNovemberDungeonRules>;

export function validNovemberRules(value: unknown): value is NovemberRules {
  if (!value || typeof value !== "object") return false;
  const r = value as NovemberRules;
  try {
    const expected = createNovemberDungeonRules(r.routes);
    for (const field of ["version", "model", "pointsPerDungeon", "speedBonus", "minimumPresence", "automaticCompletionOnly",
      "minimumScore", "maximumScore", "bestCount", "competitionLevel", "participationModel", "routeEvidenceVersion"] as const) {
      if (r[field] !== expected[field]) return false;
    }
    for (const field of ["targets", "levelBands", "participationLevelBands"] as const) {
      if (!r[field] || Array.isArray(r[field]) || Object.keys(r[field]).length !== Object.keys(expected[field]).length) return false;
      for (const [key, expectedValue] of Object.entries(expected[field])) {
        const actual = (r[field] as Record<string, unknown>)[key];
        if (typeof expectedValue === "number" ? actual !== expectedValue : !actual || typeof actual !== "object"
          || Object.entries(expectedValue).some(([k, v]) => (actual as Record<string, unknown>)[k] !== v)) return false;
      }
    }
    return true;
  } catch { return false; }
}

// Version 6: one season for every level. Brackets are owner settings; this
// module only freezes them. No default season, targets or activation.
// Owner's choice (18 October 2026): these limits, and fewer counted routes below
// 60, where each bracket has fewer dungeons (estimated from the usual level ranges).
export const DEFAULT_DUNGEON_BRACKETS = [
  { key: "15-29", min: 15, max: 29, bestCount: 5 }, { key: "30-44", min: 30, max: 44, bestCount: 5 },
  { key: "45-59", min: 45, max: 59, bestCount: 4 }, { key: "60", min: 60, max: 60, bestCount: 8 }
] as const;
const bracketSchema = z.object({ key: z.string().regex(/^[a-z0-9][a-z0-9-]{0,19}$/), min: z.number().int().min(1).max(100),
  max: z.number().int().min(1).max(100), bestCount: z.number().int().min(1).max(20) }).refine(b => b.min <= b.max);
export type DungeonBracket = z.infer<typeof bracketSchema>;
// A group a few levels above a route's band still scores, minus a share per level
// of the highest participant; beyond maxLevels it is a carry and scores 0.
export const DEFAULT_OVERLEVEL_PENALTY = { percentPerLevel: 10, maxLevels: 3 } as const;
const penaltySchema = z.object({ percentPerLevel: z.number().int().min(0).max(30), maxLevels: z.number().int().min(0).max(5) })
  .refine(p => p.percentPerLevel * p.maxLevels < 100, "The penalty must leave some points");
export type OverlevelPenalty = z.infer<typeof penaltySchema>;
// completionModel "addon-final-boss" (provisional seasons): the route is its whole map, completed
// when the addon detects the final boss from the Encounter Journal, as in the beta seasons. It has
// no encounter evidence and may not share its map with another route.
const bracketRouteSchema = routeSchema.extend({ competitionBand: bandSchema.nullable(), completion: identityBase,
  completionModel: z.literal("addon-final-boss").optional() })
  .refine(r => (r.targetSec === null) === (r.competitionBand === null), "Rated routes need a competition band; participation-only routes have none")
  .refine(r => r.completionModel === "addon-final-boss"
    ? r.completion.ids.length + r.completion.names.length + (r.completion.npcIds?.length ?? 0) === 0 && r.requiredEncounters.length === 0
    : r.completion.ids.length + r.completion.names.length + (r.completion.npcIds?.length ?? 0) > 0, "Encounter evidence is required (addon-final-boss routes have none)");
export type BracketRoute = z.infer<typeof bracketRouteSchema>;

export function bracketForLevel(brackets: readonly DungeonBracket[], level: unknown): DungeonBracket | undefined {
  return Number.isInteger(level) ? brackets.find(b => b.min <= (level as number) && (level as number) <= b.max) : undefined;
}

// A provisional season (owner, 18 October 2026: "use provisional recommendations until real timed
// runs exist") names its plan and the planned routes it could not include yet. An officer may later
// replace a route's target from real runs: each change applies to runs that END at or after `from`,
// so a score already earned keeps the target it was earned under.
const provisionalSchema = z.object({ plan: z.string().trim().min(1).max(60),
  waiting: z.array(z.object({ id: z.string().min(1).max(60), reason: z.string().min(1).max(120) })).max(60) });
const recalibrationSchema = z.object({ dungeonKey: z.string().refine(novemberDungeonKey), targetSec: z.number().int().min(60).max(14400),
  from: z.string().datetime(), runs: z.number().int().min(1).max(10000) });
export type TargetRecalibration = z.infer<typeof recalibrationSchema>;

/**
 * The switch for one row per player (ROADMAP WS18, one-row.ts). Off until Kevin says yes: a season started while it is off keeps one row per
 * realm spelling, as today. Turned on before Season 3 starts (27 January 2027), the season's rules carry `onePlayer` and the boards join.
 */
export const ONE_ROW_APPROVED: boolean = false;

/**
 * Scoring model 2 (Season 2 proposal, docs/plans/DUNGEON_SCORING_V2.md): inactive unless a rule set carries it, and only the
 * owner's reviewed Season 2 path writes it. `timePerLevel` replaces the flat over-level percentage with a fairer target:
 * each level above the route's band shortens the target by that fraction of its time (such groups finish faster), each level
 * below lengthens it. `minParty` leaves a run with fewer observed players unranked.
 */
// `maxOver` (optional, Season 2 owner decision 30 Nov 2026): how many levels above the band still score; more is "Overlevel carry". Without it, 6.
// `maxUnder` (optional, Season 3): how many levels below the band still score. Without it, 2.
const scoringSchema = z.object({ version: z.literal(2), timePerLevel: z.number().min(0).max(0.15), minParty: z.number().int().min(1).max(5), maxOver: z.number().int().min(0).max(6).optional(), maxUnder: z.number().int().min(0).max(10).optional() });
// `since` (optional) is the date the rule took effect when it was switched on in a running season; it only labels the rules.
// Version 1 caps a skip run at the on-target score times the boss share; version 2 (12 Dec 2026 scoring review) adds time instead:
// each missed required boss counts as 2 x target / required bosses of extra time, with no cap (dungeon-boss-scoring.ts).
// Version 3 (Season 3, 26 Dec 2026) shortens the target instead: target x (1 - share x missed / required bosses); with `more`,
// every missed boss after the first takes `more` instead of `share` (without it, `share`). `skips` (optional): skips
// that enough groups made to have a measured target of their own, as a part of the route's whole target (dungeon-boss-scoring.ts SkipPart).
const skipPartSchema = z.object({ dungeonKey: z.string().refine(novemberDungeonKey), missed: z.array(z.string().trim().min(1).max(60)).min(1).max(30),
  part: z.number().min(0.05).max(1), runs: z.number().int().min(1).max(10000), top: z.number().min(0.3).max(0.8).optional() });
const bossScoringSchema = z.union([z.object({ version: z.union([z.literal(1), z.literal(2)]), since: z.string().datetime().optional() }),
  z.object({ version: z.literal(3), share: z.number().min(0).max(1), more: z.number().min(0).max(1).optional(), skips: z.array(skipPartSchema).max(200).optional(), since: z.string().datetime().optional() })]);
// Softer score curve (12 Dec 2026 scoring review): points = 200 x (target / time) ^ exponent, still 50-400. Without it the exponent is 1.
const curveSchema = z.object({ version: z.literal(1), exponent: z.number().min(0.5).max(1), since: z.string().datetime().optional() });
// Review hold (12 Dec 2026 scoring review): a run faster than `share` of its target stays unranked ("Held for review") until an officer or
// the owner approves it (DungeonRun/PublicRun.reviewedAt).
const fastReviewSchema = z.object({ version: z.literal(1), share: z.number().min(0.1).max(0.9), since: z.string().datetime().optional() });
// (Season 3) The time for 400 points, per dungeon (dungeon-score-times.ts): each route's 400 time as a part of its target, and the review hold on it.
// Part of the season's rules from its first run: it is not one of the blocks a running season can revise (PATCH_KEYS).
const topScoreSchema = z.object({ version: z.literal(1), share: z.number().min(0.3).max(0.8), hold: z.number().min(0.5).max(1),
  routes: z.record(z.string().refine(novemberDungeonKey), z.object({ share: z.number().min(0.3).max(0.8), runs: z.number().int().min(0).max(100000) })) });
export function createBracketedDungeonRules(input: unknown) {
  const parsed = z.object({ gameEdition: z.enum(GAME_EDITIONS).optional(), routes: z.array(bracketRouteSchema).max(100), brackets: z.array(bracketSchema).max(10),
    overlevelPenalty: penaltySchema.default({ ...DEFAULT_OVERLEVEL_PENALTY }),
    evidencePolicy: z.enum(["current-v1", "current-v2"]).optional(),
    leniency: z.literal(1).optional(),
    scoring: scoringSchema.optional(),
    bossScoring: bossScoringSchema.optional(),
    curve: curveSchema.optional(),
    fastReview: fastReviewSchema.optional(),
    topScore: topScoreSchema.optional(),
    // (Season 3, ROADMAP WS18) A player is one row whatever spelling of a realm that says nothing their runs were stored with (one-row.ts).
    onePlayer: z.literal(1).optional(),
    seasonWindow: z.object({ from: z.string().datetime(), to: z.string().datetime().nullable() }).optional(),
    provisional: provisionalSchema.optional(),
    // Retail Mythic+ rating rules from before WoW Forever only: kept opaque so stored rule sets still validate.
    keystoneRating: z.unknown().optional(), recalibrations: z.array(recalibrationSchema).max(200).optional() }).refine(value => value.routes.length > 0 && value.brackets.length > 0
      || !!value.gameEdition && value.gameEdition !== "forever" && value.routes.length === 0 && value.brackets.length === 0, "A rated season needs routes and brackets").parse(input);
  const routes = checkedRoutes(parsed.routes);
  if (!parsed.provisional && routes.some(r => r.verification.method === "source-reviewed")) throw new Error("Source-reviewed routes require provisional benchmarks");
  for (const r of routes) if (r.completionModel && routes.some(o => o !== r && o.instanceId === r.instanceId)) throw new Error("A shared map needs encounter evidence for each route");
  const brackets = [...parsed.brackets].sort((a, b) => a.min - b.min);
  if (new Set(brackets.map(b => b.key)).size !== brackets.length || brackets.some((b, i) => i > 0 && b.min <= brackets[i - 1]!.max)) {
    throw new Error("Brackets must have distinct keys and must not overlap");
  }
  const rated = routes.filter(r => r.targetSec !== null);
  const routeBracket: Record<string, string> = {};
  for (const r of rated) {
    const band = r.competitionBand!;
    const bracket = brackets.find(b => b.min <= band.min && band.max <= b.max);
    if (!bracket) throw new Error(`Route ${r.dungeonKey}'s competition band is not inside one bracket`);
    routeBracket[r.dungeonKey] = bracket.key;
  }
  for (const b of brackets) {
    if (rated.filter(r => routeBracket[r.dungeonKey] === b.key).length < b.bestCount) throw new Error(`Bracket ${b.key} needs at least ${b.bestCount} rated routes`);
  }
  const recalibrations = parsed.recalibrations;
  if (recalibrations && !parsed.provisional) throw new Error("Only a provisional season can recalibrate targets");
  for (const [i, c] of (recalibrations ?? []).entries()) {
    if (!rated.some(r => r.dungeonKey === c.dungeonKey)) throw new Error(`Route ${c.dungeonKey} is not rated`);
    if (i > 0 && Date.parse(c.from) < Date.parse(recalibrations![i - 1]!.from)) throw new Error("Recalibrations must be in time order");
  }
  // Current target: the latest recalibration, else the route's starting target.
  const current = (r: typeof rated[number]) => [...(recalibrations ?? [])].reverse().find(c => c.dungeonKey === r.dungeonKey)?.targetSec ?? r.targetSec!;
  const provisionalRoute = (key: string) => !!parsed.provisional && !(recalibrations ?? []).some(c => c.dungeonKey === key);
  return {
    version: 6, model: "distinct-dungeons", pointsPerDungeon: 200, speedBonus: 0,
    ...(parsed.gameEdition ? { gameEdition: parsed.gameEdition } : {}),
    ...(parsed.keystoneRating ? { keystoneRating: parsed.keystoneRating } : {}),
    ...(parsed.evidencePolicy ? { evidencePolicy: parsed.evidencePolicy } : {}),
    ...(parsed.leniency ? { leniency: parsed.leniency } : {}),
    ...(parsed.scoring ? { scoring: parsed.scoring } : {}),
    ...(parsed.bossScoring ? { bossScoring: parsed.bossScoring } : {}),
    ...(parsed.curve ? { curve: parsed.curve } : {}),
    ...(parsed.fastReview ? { fastReview: parsed.fastReview } : {}),
    ...(parsed.topScore ? { topScore: parsed.topScore } : {}),
    ...(parsed.onePlayer ? { onePlayer: parsed.onePlayer } : {}),
    ...(parsed.seasonWindow ? { seasonWindow: parsed.seasonWindow } : {}),
    minimumPresence: 0.8, automaticCompletionOnly: true, minimumScore: 50, maximumScore: 400,
    participationModel: "weekly-variety-v1", routeEvidenceVersion: 1, routes, brackets, routeBracket, overlevelPenalty: { ...parsed.overlevelPenalty },
    ...(parsed.provisional ? { provisional: parsed.provisional, provisionalTargets: rated.some(r => provisionalRoute(r.dungeonKey)) } : {}),
    ...(recalibrations ? { recalibrations } : {}),
    targets: Object.fromEntries(rated.map(r => [r.dungeonKey, current(r)])),
    levelBands: Object.fromEntries(rated.map(r => [r.dungeonKey, { ...r.competitionBand! }])),
    participationLevelBands: Object.fromEntries(routes.map(r => [r.dungeonKey, { ...r.participationBand }])),
    catalog: rated.map(r => ({ dungeonKey: r.dungeonKey, instanceId: r.instanceId, name: r.name, targetSec: current(r),
      minLevel: r.competitionBand!.min, maxLevel: r.competitionBand!.max, bracket: routeBracket[r.dungeonKey]!,
      ...(parsed.provisional ? { provisional: provisionalRoute(r.dungeonKey) } : {}) }))
  };
}
export type BracketedRules = ReturnType<typeof createBracketedDungeonRules>;

/**
 * Season 1 "leniency 1" (9.0.1, owner decision 6 November 2026): fewer valid runs are hidden. It applies from the moment
 * a season's stored rules carry it (see addedRules); targets, brackets, best-N and the over-level percentage never change.
 * Kept anti-cheat: the detected final boss, the season window, no SIM runs and the evidence policy. Never applies to current-v2.
 */
export function leniencyOf(rules: { leniency?: number; evidencePolicy?: string; scoring?: { version: 2; maxOver?: number | undefined; maxUnder?: number | undefined }; overlevelPenalty: { maxLevels: number } }) {
  const on = rules.leniency === 1 && rules.evidencePolicy !== "current-v2";
  // Scoring model 2 prices level differences into the target, so it can accept a wider band (6 over, 2 under) fairly.
  // A rule set may keep the over-level limit lower (`maxOver`, Season 2: 3), so carries stay unranked until the level price is measured.
  if (rules.scoring?.version === 2) return { on, presence: on ? 0.5 : 0.8, overLevels: rules.scoring.maxOver ?? Math.max(rules.overlevelPenalty.maxLevels, 6), belowLevels: rules.scoring.maxUnder ?? 2 };
  return { on, presence: on ? 0.5 : 0.8, overLevels: on ? Math.max(rules.overlevelPenalty.maxLevels, 6) : rules.overlevelPenalty.maxLevels, belowLevels: on ? 3 : 0 };
}

/** The target a run is rated against: the one in force when it ended (the starting target when unknown). */
export function routeTargetAt(rules: BracketedRules, key: string, endedAt: Date | null | undefined): number | undefined {
  const route = rules.routes.find(r => r.dungeonKey === key);
  if (!route || route.targetSec === null) return undefined;
  const at = endedAt?.getTime();
  const change = at === undefined ? undefined : [...(rules.recalibrations ?? [])].reverse().find(c => c.dungeonKey === key && Date.parse(c.from) <= at);
  return change?.targetSec ?? route.targetSec;
}

/**
 * A stored version 6 rule set must equal what its own routes and brackets produce.
 * The answer is remembered per rules object, and per content for a few recent rule sets (21 Nov 2026, profiled in production:
 * the standings dungeon board called this once per run and rebuilt the whole rule set each time, 11.6 s of a 12 s build).
 * Rule sets are stored JSON that nothing edits in place: a change is a new object (reviseRules, a new season row).
 */
const bracketedValidity = new WeakMap<object, boolean>();
const bracketedValidityByContent = new Map<string, boolean>();
const CONTENT_MEMORY = 16;
export function validBracketedRules(value: unknown): value is BracketedRules {
  if (!value || typeof value !== "object" || (value as { version?: unknown }).version !== 6) return false;
  const known = bracketedValidity.get(value);
  if (known !== undefined) return known;
  let content: string | undefined;
  try { content = JSON.stringify(value); } catch { content = undefined; }
  const byContent = content === undefined ? undefined : bracketedValidityByContent.get(content);
  if (byContent !== undefined) { bracketedValidity.set(value, byContent); return byContent; }
  const r = value as BracketedRules;
  let valid: boolean;
  try {
    valid = sameJson(r, createBracketedDungeonRules(bracketedInput(r)));
  } catch { valid = false; }
  bracketedValidity.set(value, valid);
  if (content !== undefined) {
    if (bracketedValidityByContent.size >= CONTENT_MEMORY) bracketedValidityByContent.delete(bracketedValidityByContent.keys().next().value as string);
    bracketedValidityByContent.set(content, valid);
  }
  return valid;
}
/** The inputs a stored rule set is built from (what createBracketedDungeonRules takes). */
function bracketedInput(r: BracketedRules): Record<string, unknown> {
  return { ...(r.gameEdition ? { gameEdition: r.gameEdition } : {}), routes: r.routes, brackets: r.brackets, overlevelPenalty: r.overlevelPenalty ?? null,
    ...(r.keystoneRating !== undefined ? { keystoneRating: r.keystoneRating } : {}),
    ...(r.evidencePolicy !== undefined ? { evidencePolicy: r.evidencePolicy } : {}),
    ...(r.leniency !== undefined ? { leniency: r.leniency } : {}),
    ...(r.scoring !== undefined ? { scoring: r.scoring } : {}),
    ...(r.bossScoring !== undefined ? { bossScoring: r.bossScoring } : {}),
    ...(r.curve !== undefined ? { curve: r.curve } : {}),
    ...(r.fastReview !== undefined ? { fastReview: r.fastReview } : {}),
    ...(r.topScore !== undefined ? { topScore: r.topScore } : {}),
    ...(r.onePlayer !== undefined ? { onePlayer: r.onePlayer } : {}),
    ...(r.seasonWindow !== undefined ? { seasonWindow: r.seasonWindow } : {}),
    ...(r.provisional !== undefined ? { provisional: r.provisional } : {}), ...(r.recalibrations !== undefined ? { recalibrations: r.recalibrations } : {}) };
}
/** A scoring block to switch on (an object) or off (null). Only blocks that change how a run is scored can be revised. */
export interface ScoringPatch {
  bossScoring?: { version: 1 | 2; since?: string | undefined } | { version: 3; share: number; more?: number | undefined; skips?: SkipPart[] | undefined; since?: string | undefined } | null;
  curve?: { version: 1; exponent: number; since?: string | undefined } | null;
  fastReview?: { version: 1; share: number; since?: string | undefined } | null;
  /** The whole recalibration list (a change appends to the current one; its inverse is the previous list). Null removes it. */
  recalibrations?: TargetRecalibration[] | null;
}
export const PATCH_KEYS = ["bossScoring", "curve", "fastReview", "recalibrations"] as const;
/**
 * The same rules with `patch` applied, rebuilt and validated. Brackets, routes and best-N are never touched; targets change only through
 * recalibrations, which apply to runs that end after their `from` date (a provisional season only).
 */
export function reviseRules(rules: BracketedRules, patch: ScoringPatch): BracketedRules {
  const input = bracketedInput(rules);
  for (const key of PATCH_KEYS) {
    if (patch[key] === null) delete input[key];
    else if (patch[key] !== undefined) input[key] = patch[key];
  }
  return createBracketedDungeonRules(input);
}
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter(k => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter(k => (b as Record<string, unknown>)[k] !== undefined);
  return ka.length === kb.length && kb.every(k => sameJson((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
/** Either route-evidence model (version 5 level 60, version 6 brackets). */
export function validRouteRules(value: unknown): value is NovemberRules | BracketedRules {
  return validNovemberRules(value) || validBracketedRules(value);
}

interface EvidenceRun { instanceId: number; difficultyId?: number; startedAt?: Date | null; endedAt?: Date | null; competitionData?: unknown; completedBy?: string | null }
type Encounter = { id?: number; kind?: "npc"; name?: string; at?: number; success?: boolean; source?: string };
function matches(b: EncounterIdentity, e: Encounter): boolean {
  if (e.kind === "npc") return typeof e.id === "number" && !!b.npcIds?.includes(e.id);
  return (typeof e.id === "number" && b.ids.includes(e.id)) || (typeof e.name === "string" && b.names.some(n => normalize(n) === normalize(e.name!)));
}
/** Only timestamped successful encounters inside this run can establish a route. */
export function resolveNovemberRoute(run: EvidenceRun, rules: { routes: NovemberRoute[]; leniency?: number; evidencePolicy?: string }): { key: string; route?: NovemberRoute; reason?: string } {
  const unknown = { key: String(run.instanceId), reason: "Dungeon route unknown" };
  const all = (run.competitionData as { encounters?: Encounter[] } | null)?.encounters;
  if (!run.startedAt || !run.endedAt || !Array.isArray(all)) return unknown;
  const encounters = all.filter(e => e && e.success === true && Number.isInteger(e.at)
    && e.at! >= run.startedAt!.getTime() / 1000 && e.at! <= run.endedAt!.getTime() / 1000)
    .map((e): Encounter => { const name = wingBossName(run.instanceId, e); return name === undefined || name === e.name ? e : { ...e, name }; });
  // Leniency: the addon's detected final boss is enough proof when the map has only one route.
  const lenientBoss = rules.leniency === 1 && rules.evidencePolicy !== "current-v2" && run.completedBy === "final boss"
    && rules.routes.filter(r => r.instanceId === run.instanceId && (run.difficultyId === undefined || sameDifficulty(r.participationBand.difficultyId, run.difficultyId))).length === 1;
  const finalBoss = (r: NovemberRoute) => lenientBoss || (r as { completionModel?: string }).completionModel === "addon-final-boss";
  const candidates = rules.routes.filter(r => r.instanceId === run.instanceId
    && (run.difficultyId === undefined || sameDifficulty(r.participationBand.difficultyId, run.difficultyId))
    && (finalBoss(r) || [r.completion, ...r.requiredEncounters].some(b => encounters.some(e => matches(b, e)))));
  if (candidates.length !== 1) return unknown;
  const route = candidates[0]!;
  if (finalBoss(route)) return run.completedBy === "final boss" ? { key: route.dungeonKey, route } : { key: route.dungeonKey, route, reason: "Required encounter evidence missing" };
  if (!encounters.some(e => matches(route.completion, e)) || route.requiredEncounters.some(b => !encounters.some(e => matches(b, e)))) {
    return { key: route.dungeonKey, route, reason: "Required encounter evidence missing" };
  }
  return { key: route.dungeonKey, route };
}

/** Native checkpoints support an observed clear, not proof of an untouched instance. */
export function nativeCompletionReason(run: EvidenceRun, rules: {routes:NovemberRoute[]}): string | undefined {
  const data = run.competitionData as {encounters?:Encounter[]} | null;
  const native = Array.isArray(data?.encounters) ? data.encounters.filter(e=>e?.source==="native") : [];
  const route = resolveNovemberRoute({...run,competitionData:{encounters:native}},rules);
  return route.reason || !native.some(e=>e.success && Number.isInteger(e.at) && run.endedAt && Math.abs(e.at!-run.endedAt.getTime()/1000)<=5)
    ? "Native completion checkpoints required" : undefined;
}
