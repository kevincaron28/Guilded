import { EmbedBuilder, escapeMarkdown } from "discord.js";
import { seasonLabel } from "./season-label.js";
import { dungeonRole } from "../../companion/dungeon-role.mjs";
import { integrityStartReason, integrityPresence, integrityRole, integrityRuleWindowReason, withIntegrityWindow } from "./dungeon-integrity.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { foreverNameMatches, foreverSameName } from "../../companion/character-identity.mjs";
import { displayCharacterName, loadFullNameBook } from "./character-display.js";
import { currentEdition } from "./edition-context.js";
import type { Lang } from "../i18n.js";
import { bossAdjusted, bossTally, clockTally, skipAdjustedSeconds, matchedTarget, missedBosses, ownSkip, validTally, type BossTally } from "./dungeon-boss-scoring.js";
import { bracketForLevel, leniencyOf, nativeCompletionReason, novemberDungeonKey, resolveNovemberRoute, routeTargetAt, validBracketedRules, validNovemberRules,
  type BracketedRules, type DungeonBracket, type NovemberRules } from "./dungeon-november-rules.js";
import { BRAND } from "../brand.js";
import { sameDifficulty } from "./dungeon-difficulty.js";
import { pointsForTime, topShareOf } from "./dungeon-score-times.js";
import { wingBossName } from "./dungeon-bosses.js";
import { withEarlyBosses } from "./early-bosses.js";

// Version 1 remains readable forever. New seasons use a frozen version 3 copy.
export const DUNGEON_RATING_RULES = { version: 1, model: "distinct-dungeons", pointsPerDungeon: 100,
  speedBonus: 0, minimumPresence: 0.8, automaticCompletionOnly: true } as const;
export interface LevelBand { min: number; max: number; difficultyId: number }
export function validLevelBand(value: unknown): value is LevelBand {
  if (!value || typeof value !== "object") return false;
  const b = value as LevelBand;
  return Number.isInteger(b.min) && Number.isInteger(b.max) && b.min >= 1 && b.max <= 100 && b.min <= b.max
    && Number.isInteger(b.difficultyId) && b.difficultyId >= 0;
}
export function validDungeonKey(key: string): boolean {
  if (/^[1-9]\d*$/.test(key)) return true;
  const [map, wing] = key.split(":");
  return !!wing && (ROUTE_WINGS[Number(map)] ?? []).some(([w]) => w === wing);
}
// Match successful boss evidence, never a player's freely entered dungeon label.
// Unsupported locales/ambiguous mixed-wing runs remain unranked.
export function ratingDungeonKey(run: RatingRun): string {
  return wingRouteKey(run.instanceId, (run.competitionData as { encounters?: unknown } | null)?.encounters) ?? String(run.instanceId);
}
/** The wing a run's kills tell on a map that holds several ("229:lower"); null on any other map, and when no wing or more than one was finished. */
export function wingRouteKey(instanceId: number, encounters: unknown): string | null {
  const wings = ROUTE_WINGS[instanceId];
  if (!wings) return null;
  const kills = (Array.isArray(encounters) ? encounters : []) as { id?: number; kind?: string; name?: string; success?: boolean }[];
  const names = new Set(kills.filter(e => e?.success === true).map(e => wingBossName(instanceId, e)?.trim().normalize("NFC").toLowerCase()));
  const matches = wings.filter(([, bosses]) => bosses.some(name => names.has(name)));
  return matches.length === 1 ? `${instanceId}:${matches[0]![0]}` : null;
}
// Scarlet Monastery shares map 189; each wing is told apart by its last boss (English, French).
export const SCARLET_WINGS = [
  ["graveyard", ["bloodmage thalnos", "mage de sang thalnos"]],
  ["library", ["arcanist doan", "arcaniste doan"]],
  ["armory", ["herod", "hérode"]],
  ["cathedral", ["high inquisitor whitemane", "grande inquisitrice blanchetête"]]
] as const;
// Other maps that hold several routes (Season 2 endgame, dungeon-endgame-routes.ts). Like the Scarlet wings, each route is told apart
// by its last boss (English, French). Blackrock Spire: Lower ends at Overlord Wyrmthalak, Upper at General Drakkisath. Dire Maul: East
// Alzzin the Wildshaper, West Prince Tortheldrin, North King Gordok. Stratholme: the Main Gate (Living) side ends at Balnazzar, the
// Service Gate (Undead) side at Baron Rivendare.
// French names from the Wowhead FR NPC pages (classic/fr/npc=9568, 10363, 11492, 11486, 11501, 10813, 10440): Balnazzar, Baron Rivendare and Prince Tortheldrin are the same in French.
export const ENDGAME_WINGS = {
  229: [["lower", ["overlord wyrmthalak", "seigneur wyrmthalak"]], ["upper", ["general drakkisath", "général drakkisath"]]],
  429: [["east", ["alzzin the wildshaper", "alzzin le modeleur"]], ["west", ["prince tortheldrin"]], ["north", ["king gordok", "roi gordok"]]],
  329: [["main", ["balnazzar"]], ["service", ["baron rivendare"]]]
} as const;
/** Every map that holds several routes, with each route's wing key and last-boss names. */
export const ROUTE_WINGS: Record<number, readonly (readonly [string, readonly string[]])[]> = { 189: SCARLET_WINGS, ...ENDGAME_WINGS };
export function createDungeonRatingRules(targets: Record<string, number> = {}, version: 2 | 3 = 3, bands: Record<string, LevelBand> = {}) {
  const frozen: Record<string, number> = {};
  for (const [id, seconds] of Object.entries(targets)) {
    if (validDungeonKey(id) && Number.isFinite(seconds) && seconds >= 1 && seconds <= 14400) frozen[id] = Math.round(seconds);
  }
  const levelBands = Object.fromEntries(Object.entries(bands).filter(([id, band]) => validDungeonKey(id) && validLevelBand(band)).map(([id, b]) => [id, { ...b }]));
  return version === 2
    ? { ...DUNGEON_RATING_RULES, version: 2, speedBonus: 20, fullBonusFasterFraction: 0.3, targets: frozen }
    : { ...DUNGEON_RATING_RULES, version: 3, pointsPerDungeon: 200, speedBonus: 0, minimumScore: 50, maximumScore: 400, targets: frozen, levelBands };
}
export function hasDungeonRating(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const rule = value as Record<string, unknown>;
  if (rule["version"] === 5) return validNovemberRules(value);
  if (rule["version"] === 6) return validBracketedRules(value);
  const validTargets = !!rule["targets"] && typeof rule["targets"] === "object" && !Array.isArray(rule["targets"])
    && Object.entries(rule["targets"]).every(([id, seconds]) => validDungeonKey(id)
      && typeof seconds === "number" && Number.isInteger(seconds) && seconds >= 1 && seconds <= 14400);
  const bestEight = rule["version"] === 4 && rule["bestCount"] === 8 && rule["competitionLevel"] === 30
    && rule["participationModel"] === "weekly-variety-v1"
    && !!rule["participationLevelBands"] && typeof rule["participationLevelBands"] === "object" && !Array.isArray(rule["participationLevelBands"])
    && Object.entries(rule["participationLevelBands"]).every(([id, b]) => validDungeonKey(id) && validLevelBand(b))
    && !!rule["levelBands"] && typeof rule["levelBands"] === "object"
    && Object.values(rule["levelBands"]).every(b => validLevelBand(b) && b.min === 30 && b.max === 30);
  const version = rule["version"] === 1 && rule["speedBonus"] === 0 && rule["pointsPerDungeon"] === 100
    || rule["version"] === 2 && rule["pointsPerDungeon"] === 100 && rule["speedBonus"] === 20 && rule["fullBonusFasterFraction"] === 0.3 && validTargets
    || (rule["version"] === 3 || bestEight) && rule["pointsPerDungeon"] === 200 && rule["speedBonus"] === 0
      && !!rule["levelBands"] && typeof rule["levelBands"] === "object" && !Array.isArray(rule["levelBands"])
      && Object.entries(rule["levelBands"]).every(([id, b]) => validDungeonKey(id) && validLevelBand(b))
      && rule["minimumScore"] === 50 && rule["maximumScore"] === 400 && validTargets;
  return version && rule["model"] === "distinct-dungeons"
    && rule["minimumPresence"] === 0.8 && rule["automaticCompletionOnly"] === true;
}
export interface DungeonRatingDetail {
  instanceId: number; name: string; points: number; speedBonus: number; durationSec: number;
  targetSec: number | null; runRef: string; dungeonKey?: string; ratingVersion?: 3 | 4 | 5 | 6; counted?: boolean; penaltyPercent?: number; unrankedReason?: string; bosses?: BossRecord[];
  /** Boss-skip scoring: bosses of the dungeon this run killed, and how many it has. Present only when the season's rules carry it. */
  bossesKilled?: number; bossesTotal?: number;
  /** Present when the season scores skips by time (boss rule 2) or by a matching target (3: `targetSec` is already that target), or uses a softer curve, so a stored row can be checked. */
  bossRule?: 2 | 3; curveExponent?: number;
  /** Bosses among `bossesKilled` that died in the run just before this one, in seconds each (BossTally.early). */
  bossesEarly?: (number | null)[];
  /** Present when the season gives each dungeon its own time for 400 points: that time as a part of `targetSec` (dungeon-score-times.ts). */
  topShare?: number;
}
// Version 6 rows are per character AND bracket; each row freezes its bracket's best-N.
export interface RatingRow { memberId: string; character?: string; name: string; points: number; dungeons: number; details?: DungeonRatingDetail[]; bracket?: string; bestCount?: number;
  level?: number; roles?: { role: string; points: number; details: DungeonRatingDetail[] }[] }
// Runs retain the actual character name. Keep the owner for membership and
// permissions, but never use their account alone as the competitive identity.
// Scoped to one guild by dungeonRating; Forever realm labels are not stable.
export function ratingCharacterKey(memberId: string, character: string): string {
  return JSON.stringify([memberId, character.trim().toLowerCase()]);
}
export interface BossRecord { id: number; name: string; durationSec: number; runRef: string }
export interface RatingRun {
  competitionData?: unknown; difficultyId?: number; startedAt?: Date | null; endedAt?: Date | null; createdAt?: Date | null; completedBy?: string | null;
  instanceId: number; durationSec: number | null; dungeonName?: string; runRef?: string;
  /** Set when an officer or the owner approved a run the season's review hold (rules.fastReview) kept unranked. */
  reviewedAt?: Date | null;
  /** Levels read from the guild roster for players whose run record has none (lowercase character name). */
  rosterLevels?: Record<string, number>;
  players: { character?: string; memberId: string | null; role?: string | null; presentSec: number; member: { displayName: string } | null; inGuild?: boolean; /** Everyone mode only: false keeps this player out (a role pass for another role). */ rated?: boolean }[];
}
/** Rating rows of a guildmate with no linked member are keyed by character under this prefix. */
export const UNLINKED_RATING_PREFIX = "char:";
export const isUnlinkedRating = (memberId: string) => memberId.startsWith(UNLINKED_RATING_PREFIX);
export function speedPoints(seconds: number, target: number | null): number {
  return target ? Math.round(20 * Math.max(0, Math.min(1, (target - seconds) / (0.3 * target)))) : 0;
}
// A target is a benchmark, not a completion reward. Uncalibrated runs stay visible at zero.
// `exponent` < 1 is the softer curve a season may carry (rules.curve): 200 x (target / time) ^ exponent.
// `topShare` (Season 3, rules.topScore): the route's own time for 400 points, as a part of the target.
export function timeRating(seconds: number, target: number | null, exponent = 1, topShare?: number): number {
  return pointsForTime(seconds, target, exponent, topShare);
}
/** The curve exponent of a rule set (1 without a curve block). */
export function curveExponent(rules: { curve?: { exponent: number } | undefined } | null | undefined): number {
  return rules?.curve?.exponent ?? 1;
}
// Version 6 lets a participant be up to `allowance` levels above the band, for a penalty.
export function competitionReason(run: RatingRun, band: LevelBand | undefined, allowance = 0, belowAllowance = 0): string | undefined {
  if (!band) return "Level range not configured";
  if (run.difficultyId === undefined || !sameDifficulty(run.difficultyId, band.difficultyId)) return "Different difficulty";
  // A player whose level is not recorded no longer sinks the run: they are left out of the level
  // check (and out of the rating, see calculateDungeonRating); only a run with NO known level fails.
  const known = knownLevels(run);
  if (!known.length) return "Party levels unknown";
  if (known.some(p => p.level > band.max + allowance)) return "Overlevel carry";
  if (known.some(p => p.minLevel < band.min - belowAllowance)) return "Below level range";
  return undefined;
}
interface KnownLevel { name: string; level: number; minLevel: number }
/** Party members of this run with a valid recorded level; anyone else is "unknown". */
function knownLevels(run: RatingRun): KnownLevel[] {
  const data = run.competitionData as { players?: { name: string; level: number | null; minLevel: number | null }[] } | null;
  if (!Array.isArray(data?.players)) return [];
  const seen = new Set<string>();
  const out: KnownLevel[] = [];
  for (const p of data.players) {
    if (!p || typeof p.name !== "string" || seen.has(p.name) || !run.players.some(r => r.character === p.name)) continue;
    seen.add(p.name);
    if (!Number.isInteger(p.level) || !Number.isInteger(p.minLevel) || p.minLevel! < 1 || p.level! > 100 || p.minLevel! > p.level!) continue;
    out.push({ name: p.name, level: p.level!, minLevel: p.minLevel! });
  }
  return out;
}
/** Whether this character's own level is recorded in the run. */
export function levelRecorded(run: RatingRun, character: string): boolean {
  return knownLevels(run).some(p => p.name === character);
}
/** Levels the highest participant is above the band (0 when none is); call after competitionReason. */
export function overlevelBy(run: RatingRun, band: LevelBand): number {
  const players = (run.competitionData as { players?: { level: number | null }[] } | null)?.players ?? [];
  return Math.max(0, ...players.map(p => (p.level ?? 0) - band.max));
}
/** A rating reduced by a whole-number percentage, rounded once. */
export function penalized(points: number, percent: number): number {
  return Math.round(points * (100 - percent) / 100);
}
// One eligibility check for guild seasons and the public leaderboards (public-score.ts), so the
// same run with the same evidence ranks the same way in both.
/** Ranked runs end on the addon's automatic final-boss detection, never a manual stop. */
export function completionReason(completedBy: string | null | undefined): string | undefined {
  return completedBy === "final boss" ? undefined : "Automatic final-boss completion required";
}
/** A participant earns a ranked run only when inside it for 80% of its time. */
export function presentEnough(presentSec: number, durationSec: number, minimum: number = DUNGEON_RATING_RULES.minimumPresence): boolean {
  return Number.isFinite(presentSec) && presentSec >= durationSec * minimum;
}
/** Version 6: the run's route from boss evidence, why it is unranked (if it is), its over-level penalty and target. */
export function playerIntegrityOf(run: RatingRun, character?: string): unknown {
  const players = (run.competitionData as { players?: { name?: string; integrity?: unknown }[] } | null)?.players;
  return Array.isArray(players) ? players.find(p => p.name === character)?.integrity : undefined;
}
/** The run's time points under the verdict: target, boss-skip rule (when the season has it), curve and over-level penalty. */
export function verdictPoints(durationSec: number, verdict: { targetSec: number | null; penaltyPercent: number; bosses?: BossTally | undefined; bossVersion?: number | undefined; exponent?: number | undefined; topShare?: number | undefined }): number {
  const exponent = verdict.exponent ?? 1;
  // Boss rule 3 already gave the run the target that matches its bosses (baseVerdict), so its own time is all that counts.
  const rate = (seconds: number) => timeRating(seconds, verdict.targetSec, exponent, verdict.topShare);
  const time = verdict.bossVersion === 3 ? rate(durationSec) : verdict.bossVersion === 2 && verdict.targetSec
    ? rate(skipAdjustedSeconds(durationSec, verdict.targetSec, verdict.bosses))
    : bossAdjusted(rate(durationSec), verdict.bosses);
  return penalized(time, verdict.targetSec ? verdict.penaltyPercent : 0);
}
/**
 * How one character of `level` would be rated on route `key` today, by the same level rules as bracketedVerdict: the
 * season's level window (leniencyOf) and, under scoring model 2, the level price folded into the target instead of a penalty.
 * Improvement hints use this so they never disagree with the score a real run gets (12 Dec 2026 scoring review).
 */
export function levelScenario(rules: BracketedRules, key: string, level: number, now: Date): { fit: "ok" | "below" | "carry"; targetSec: number | null; penaltyPercent: number; /** The route's 400 time as a part of that target, in a season that has one. */ topShare?: number } {
  const topShare = topShareOf(rules.topScore, key);
  return { ...levelFit(rules, key, level, now), ...(topShare === undefined ? {} : { topShare }) };
}
function levelFit(rules: BracketedRules, key: string, level: number, now: Date): { fit: "ok" | "below" | "carry"; targetSec: number | null; penaltyPercent: number } {
  const band = rules.levelBands[key]!;
  const target = routeTargetAt(rules, key, now) ?? null;
  const { overLevels, belowLevels } = leniencyOf(rules);
  const over = Math.max(0, level - band.max);
  const below = Math.max(0, band.min - level);
  if (below > belowLevels) return { fit: "below", targetSec: target, penaltyPercent: 0 };
  if (over > overLevels) return { fit: "carry", targetSec: target, penaltyPercent: 0 };
  const scoring = rules.scoring;
  if (scoring && target) return { fit: "ok", targetSec: Math.round(target * Math.max(0.5, 1 - scoring.timePerLevel * over + scoring.timePerLevel * below)), penaltyPercent: 0 };
  return { fit: "ok", targetSec: target, penaltyPercent: over * rules.overlevelPenalty.percentPerLevel };
}
/**
 * Why a run waits for review under the season's review hold (rules.fastReview), or undefined. A season with 400 times holds a run well under
 * its own 400 time (`topShare`) instead: an honest 400 counts at once.
 */
export const REVIEW_HOLD_REASON = "Held for review (much faster than the target)";
export function reviewHoldReason(rules: Pick<BracketedRules, "fastReview" | "topScore">, durationSec: number | null, targetSec: number | null, reviewedAt: Date | null | undefined, topShare?: number): string | undefined {
  const share = rules.topScore ? rules.topScore.hold * (topShare ?? rules.topScore.share) : rules.fastReview?.share;
  return share && !reviewedAt && targetSec && durationSec !== null && durationSec > 0 && durationSec < share * targetSec ? REVIEW_HOLD_REASON : undefined;
}
type Verdict = ReturnType<typeof resolveNovemberRoute> & { penaltyPercent: number; targetSec: number | null; bosses?: BossTally; bossVersion?: number; exponent?: number; topShare?: number };
export function bracketedVerdict(run: RatingRun, rules: BracketedRules): Verdict {
  const verdict = baseVerdict(run, rules);
  const extra = { ...(rules.bossScoring && rules.bossScoring.version !== 1 ? { bossVersion: rules.bossScoring.version } : {}), ...(rules.curve ? { exponent: rules.curve.exponent } : {}) };
  const held = verdict.reason ? undefined : reviewHoldReason(rules, run.durationSec, verdict.targetSec, run.reviewedAt, verdict.topShare);
  return held ? { ...verdict, ...extra, reason: held, penaltyPercent: 0 } : { ...verdict, ...extra };
}
function baseVerdict(run: RatingRun, rules: BracketedRules): Verdict {
  const route = resolveNovemberRoute(run, rules);
  const band = rules.levelBands[route.key];
  const data = run.competitionData as { integrity?: unknown; players?: unknown; encounters?: unknown } | null;
  const strictReason = rules.evidencePolicy === "current-v2"
    ? integrityRuleWindowReason(run.startedAt, run.endedAt, run.createdAt, rules)
      ?? integrityStartReason(data?.integrity, run.startedAt, run.durationSec ?? 0)
      ?? nativeCompletionReason(run, rules)
    : undefined;
  const currentEvidenceReason = rules.evidencePolicy
    ? !run.startedAt || !run.endedAt || !Array.isArray(data?.players) || !Array.isArray(data?.encounters)
      ? "Current evidence required by this season" : completionReason(run.completedBy)
    : undefined;
  const base = strictReason ?? currentEvidenceReason ?? route.reason ?? (!rules.targets[route.key] ? "Participation-only route" : competitionReason(run, band, leniencyOf(rules).overLevels, leniencyOf(rules).belowLevels));
  // Scoring model 2 (inactive unless the season's rules carry it): a minimum party, and level differences priced into the target.
  const scoring = rules.scoring;
  const partySize = Array.isArray(data?.players) ? (data.players as unknown[]).length : run.players.length;
  const reason = base ?? (scoring && partySize < scoring.minParty ? "Party too small" : undefined);
  const target = routeTargetAt(rules, route.key, run.endedAt) ?? null;
  // Boss-skip scoring (only when the season's rules carry it): the bosses of this dungeon the run killed.
  // Early bosses count as killed from boss rule 2 on; the time rules below still go by the run's own clock.
  const all = rules.bossScoring && !reason && target ? bossTally(run.instanceId, data?.encounters) : null;
  const tally = all && clockTally(all);
  const bossPart = all ? { bosses: rules.bossScoring?.version === 1 ? tally! : all } : {};
  const missed = tally && tally.killed < tally.total ? missedBosses(run.instanceId, data?.encounters) : null;
  // The run's 400 time (only when the season has them): that of the bosses it killed when they were measured, else the dungeon's own.
  const topShare = rules.topScore && !reason && target ? ownSkip({ key: route.key, missed }, rules.bossScoring?.version === 3 ? rules.bossScoring.skips : undefined)?.top ?? topShareOf(rules.topScore, route.key) : undefined;
  const top = topShare === undefined ? {} : { topShare };
  const matched = (seconds: number) => rules.bossScoring?.version === 3 ? matchedTarget(seconds, { key: route.key, tally, missed }, rules.bossScoring) : seconds;
  if (scoring && !reason && band && target) {
    const below = Math.max(0, ...knownLevels(run).map(p => band.min - p.minLevel));
    const factor = Math.max(0.5, 1 - scoring.timePerLevel * overlevelBy(run, band) + scoring.timePerLevel * below);
    return { ...route, penaltyPercent: 0, targetSec: matched(Math.round(target * factor)), ...bossPart, ...top };
  }
  return { ...route, ...(reason ? { reason } : {}), penaltyPercent: !reason && band ? overlevelBy(run, band) * rules.overlevelPenalty.percentPerLevel : 0, targetSec: target && matched(target), ...bossPart, ...top };
}
function bossRecords(run: RatingRun): BossRecord[] {
  const data = run.competitionData as { encounters?: unknown[] } | null;
  if (!Array.isArray(data?.encounters) || !run.startedAt || !run.endedAt) return [];
  return data.encounters.flatMap(raw => {
    const e = raw as { id?: number; name?: string; success?: boolean; at?: number; startedAt?: number } | null;
    if (!e || e.success !== true || !Number.isInteger(e.id) || e.id! <= 0 || !Number.isInteger(e.at) || !Number.isInteger(e.startedAt)
      || e.startedAt! < run.startedAt!.getTime() / 1000 || e.at! > run.endedAt!.getTime() / 1000 || e.at! <= e.startedAt!) return [];
    return [{ id: e.id!, name: typeof e.name === "string" ? e.name.slice(0, 100) : `#${e.id}`, durationSec: e.at! - e.startedAt!, runRef: run.runRef ?? "" }];
  });
}
/** `everyone` also rates players with no linked member who are outside the guild (keyed by full name), for run cards only: boards and frozen seasons never pass it. */
export function calculateDungeonRating(runs: RatingRun[], rules?: unknown, everyone = false): RatingRow[] {
  if (rules !== undefined && !hasDungeonRating(rules)) return [];
  const version = (rules as { version?: number } | undefined)?.version;
  const timed = version === 3 || version === 4 || version === 5 || version === 6;
  const bestEight = version === 4 || version === 5 || version === 6;
  const brackets = version === 6 ? rules as BracketedRules : undefined;
  const targets = version === 2 || timed
    ? (rules as ReturnType<typeof createDungeonRatingRules>).targets : {};
  const members = new Map<string, { memberId: string; name: string; bracket?: DungeonBracket; bests: Map<string, DungeonRatingDetail> }>();
  for (const run of runs) {
    if ((run.competitionData as { challengeMode?: boolean; challenge?: unknown } | null)?.challengeMode
      || (run.competitionData as { challenge?: unknown } | null)?.challenge || run.difficultyId === 8) continue;
    if (!run.durationSec || !Number.isFinite(run.durationSec) || run.durationSec <= 0) continue;
    const verdict = brackets ? bracketedVerdict(run, brackets) : undefined;
    const route = verdict ?? (version === 5 ? resolveNovemberRoute(run, rules as NovemberRules) : undefined);
    const key = route?.key ?? (timed ? ratingDungeonKey(run) : String(run.instanceId));
    const reason = verdict ? verdict.reason : route?.reason ?? (route && !targets[key] ? "Participation-only route" : !route && timed && ROUTE_WINGS[Number(key)] ? "Dungeon route unknown"
      : timed ? competitionReason(run, (rules as { levelBands?: Record<string, LevelBand> } | undefined)?.levelBands?.[key]) : undefined);
    const penaltyPercent = verdict?.penaltyPercent ?? 0;
    const bosses = timed && !reason && targets[key] ? bossRecords(run) : [];
    for (const player of run.players) {
      if (!player.character?.trim() || !presentEnough(player.presentSec, run.durationSec, brackets ? leniencyOf(brackets).presence : undefined)) continue;
      // A guildmate the addon flagged but nobody has linked yet (or one without the addon) is rated by
      // character, full Forever name included; linking later re-keys the same stored row to the member.
      const unlinked = !player.memberId && timed && (player.inGuild === true || everyone && player.rated !== false);
      if (!unlinked && (!player.memberId || !player.member)) continue;
      const memberId = unlinked ? UNLINKED_RATING_PREFIX + player.character.trim().toLowerCase() : player.memberId!;
      // A player with no recorded level is left out of the rating, not the run. A level read later
      // from the guild roster only qualifies them while it still sits inside the route's band.
      let ownOver = 0;
      if (timed && !reason && !levelRecorded(run, player.character)) {
        const rosterLevel = run.rosterLevels?.[player.character.trim().toLowerCase()];
        const band = brackets?.levelBands[key];
        if (!brackets || !band || !rosterLevel || rosterLevel < band.min || rosterLevel > band.max + brackets.overlevelPenalty.maxLevels) continue;
        ownOver = Math.max(0, rosterLevel - band.max) * brackets.overlevelPenalty.percentPerLevel;
      }
      const playerPenalty = Math.max(penaltyPercent, ownOver);
      if (brackets?.evidencePolicy === "current-v2" && (reason || !integrityPresence(playerIntegrityOf(run, player.character), run.durationSec, run.startedAt ? run.startedAt.getTime()/1000 : undefined))) continue;
      // Version 6: the character's level during this run picks the bracket. A ranked
      // run already kept every participant inside the route's band, so it agrees with the route.
      // A ranked run (penalised or not) belongs to its route's bracket; anything else to the player's level.
      const bracket = brackets ? reason ? runBracket(run, player.character, brackets, brackets.routeBracket[key]) : brackets.brackets.find(b => b.key === brackets.routeBracket[key]) : undefined;
      if (brackets && !bracket) continue;
      const identity = ratingCharacterKey(memberId, player.character) + (bracket ? `/${bracket.key}` : "");
      const member = members.get(identity) ?? { memberId, name: player.character.trim(), ...(bracket ? { bracket } : {}), bests: new Map<string, DungeonRatingDetail>() };
      const targetSec = verdict ? verdict.targetSec : targets[key] ?? null;
      const speedBonus = timed ? 0 : speedPoints(run.durationSec, targetSec);
      const detail: DungeonRatingDetail = { ...(timed ? { ratingVersion: version as 3 | 4 | 5 | 6, dungeonKey: key, ...(reason || !targetSec ? { unrankedReason: reason ?? "Target not calibrated" } : {}), bosses: [] } : {}), instanceId: run.instanceId, name: route?.route?.name ?? (key.startsWith("189:") ? `Scarlet Monastery: ${key.split(":")[1]}` : run.dungeonName ?? `#${run.instanceId}`), points: timed ? reason ? 0 : verdict ? verdictPoints(run.durationSec, { targetSec, penaltyPercent: playerPenalty, bosses: verdict.bosses, bossVersion: verdict.bossVersion, exponent: verdict.exponent, topShare: verdict.topShare }) : penalized(timeRating(run.durationSec, targetSec), targetSec ? playerPenalty : 0) : 100 + speedBonus,
        ...(verdict?.bosses && !reason ? { bossesKilled: verdict.bosses.killed, bossesTotal: verdict.bosses.total, ...(verdict.bosses.early ? { bossesEarly: [...verdict.bosses.early] } : {}) } : {}),
        ...((verdict?.bossVersion === 2 || verdict?.bossVersion === 3) && !reason ? { bossRule: verdict.bossVersion } : {}), ...(verdict?.exponent !== undefined && !reason ? { curveExponent: verdict.exponent } : {}), ...(verdict?.topShare !== undefined && !reason ? { topShare: verdict.topShare } : {}),
        ...(playerPenalty && targetSec ? { penaltyPercent: playerPenalty } : {}),
        speedBonus, durationSec: run.durationSec, targetSec, runRef: run.runRef ?? "" };
      const previous = member.bests.get(key);
      const bossBests = new Map((previous?.bosses ?? []).map(b => [b.id, b]));
      for (const boss of bosses) if (!bossBests.has(boss.id) || boss.durationSec < bossBests.get(boss.id)!.durationSec) bossBests.set(boss.id, boss);
      if (timed) detail.bosses = [...bossBests.values()].sort((a, b) => a.id - b.id);
      if (previous && timed) previous.bosses = detail.bosses ?? [];
      if (!previous || detail.points > previous.points || detail.points === previous.points
        && (detail.durationSec < previous.durationSec || detail.durationSec === previous.durationSec && detail.runRef < previous.runRef)) {
        member.bests.set(key, detail);
      }
      members.set(identity, member);
    }
  }
  return mergeFirstNameMembers([...members.values()]).map(member => {
    const details = [...member.bests.values()].sort((a, b) => a.instanceId - b.instanceId || (a.dungeonKey ?? "").localeCompare(b.dungeonKey ?? ""));
    const counted = bestEightKeys(details, member.bracket?.bestCount);
    if (bestEight) for (const detail of details) detail.counted = counted.has(detail.dungeonKey!);
    return { memberId: member.memberId, character: member.name, name: member.name,
      points: details.reduce((sum, best) => sum + (bestEight && !best.counted ? 0 : best.points), 0), dungeons: details.length,
      ...(rules !== undefined ? { details } : {}), ...(member.bracket ? { bracket: member.bracket.key, bestCount: member.bracket.bestCount } : {}) };
  }).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name) || a.memberId.localeCompare(b.memberId)
    || (a.bracket ?? "").localeCompare(b.bracket ?? ""));
}
interface RatingMember { memberId: string; name: string; bracket?: DungeonBracket; bests: Map<string, DungeonRatingDetail> }
/**
 * One row per character even when a first-name copy ("El", from an older addon or a pre-8.5 row) and a full-name copy
 * ("El Pirata") both exist, as on the race board (race-board.ts mergeFirstNames). A bare row joins the single full-name row
 * of its bracket that it extends, only when that is unambiguous and both belong to the same member (or one is unlinked);
 * the best result per route is kept, so the merged row never scores less than either part.
 */
export function mergeFirstNameMembers<T extends RatingMember>(list: T[]): T[] {
  const full = list.filter(m => m.name.includes(" "));
  const absorbed = new Set<T>();
  for (const bare of list) {
    if (bare.name.includes(" ")) continue;
    const same = full.filter(f => f.bracket?.key === bare.bracket?.key && foreverSameName(f.name, bare.name));
    const target = same[0];
    if (same.length !== 1 || !target) continue;
    const bareUnlinked = isUnlinkedRating(bare.memberId), targetUnlinked = isUnlinkedRating(target.memberId);
    if (bare.memberId !== target.memberId && !bareUnlinked && !targetUnlinked) continue;
    if (targetUnlinked && !bareUnlinked) target.memberId = bare.memberId;
    for (const [key, detail] of bare.bests) {
      const have = target.bests.get(key);
      const better = !have || detail.points > have.points || detail.points === have.points
        && (detail.durationSec < have.durationSec || detail.durationSec === have.durationSec && detail.runRef < have.runRef);
      const bosses = new Map([...(have?.bosses ?? []), ...(detail.bosses ?? [])].map(b => [b.id, b] as const));
      for (const b of [...(have?.bosses ?? []), ...(detail.bosses ?? [])]) if (b.durationSec < bosses.get(b.id)!.durationSec) bosses.set(b.id, b);
      target.bests.set(key, { ...(better ? detail : have!), bosses: [...bosses.values()].sort((a, b) => a.id - b.id) });
    }
    absorbed.add(bare);
  }
  return list.filter(m => !absorbed.has(m));
}
// The bracket of the character's own level in this run. Without a recorded
// level, the run is placed in its route's bracket (where it is unranked anyway).
function runBracket(run: RatingRun, character: string, rules: BracketedRules, routeBracket: string | undefined): DungeonBracket | undefined {
  const players = (run.competitionData as { players?: { name?: string; level?: unknown }[] } | null)?.players;
  const level = Array.isArray(players) ? players.find(p => p?.name === character)?.level : undefined;
  return Number.isInteger(level) ? bracketForLevel(rules.brackets, level) : rules.brackets.find(b => b.key === routeBracket);
}
/** The bracket a viewer sees by default: their own best-rated character's. */
export function defaultBracket(rows: RatingRow[], memberId: string | null | undefined): string | undefined {
  return memberId ? rows.find(row => row.memberId === memberId && row.bracket)?.bracket : undefined;
}
// Equal contributions use a stable route key, not duration across unlike dungeons.
function bestEightKeys(details: DungeonRatingDetail[], count = 8): Set<string> {
  return new Set([...details].filter(d => d.points > 0).sort((a, b) => b.points - a.points
    || (a.dungeonKey! < b.dungeonKey! ? -1 : a.dungeonKey! > b.dungeonKey! ? 1 : 0)).slice(0, count).map(d => d.dungeonKey!));
}

function validDetails(row: RatingRow): boolean {
  if (!Array.isArray(row.details) || row.details.length !== row.dungeons) return false;
  const bestEightVersion = row.details.find(d => d?.ratingVersion === 4 || d?.ratingVersion === 5 || d?.ratingVersion === 6)?.ratingVersion;
  const bestEight = bestEightVersion !== undefined;
  if (bestEight && row.details.some(d => d?.ratingVersion !== bestEightVersion || typeof d.dungeonKey !== "string" || !Number.isInteger(d.points))) return false;
  // A bracket row carries its own key and best-N; other versions carry neither.
  if (bestEightVersion === 6 ? typeof row.bracket !== "string" || !/^[a-z0-9][a-z0-9-]{0,19}$/.test(row.bracket)
    || !Number.isInteger(row.bestCount) || row.bestCount! < 1 || row.bestCount! > 20 : row.bracket !== undefined || row.bestCount !== undefined) return false;
  const counted = bestEight ? bestEightKeys(row.details, bestEightVersion === 6 ? row.bestCount : 8) : new Set<string>();
  const ids = new Set<string>();
  let total = 0;
  for (const detail of row.details) {
    const key = detail?.dungeonKey ?? String(detail?.instanceId);
    if (!detail || !Number.isInteger(detail.instanceId) || detail.instanceId <= 0 || ids.has(key) || !(detail.ratingVersion === 5 || detail.ratingVersion === 6 ? novemberDungeonKey(key) : validDungeonKey(key)) || Number(key.split(":")[0]) !== detail.instanceId
      || typeof detail.name !== "string" || typeof detail.runRef !== "string" || !Number.isFinite(detail.durationSec) || detail.durationSec <= 0
      || !Number.isInteger(detail.speedBonus) || detail.speedBonus < 0 || detail.speedBonus > 20
      || detail.targetSec !== null && (!Number.isInteger(detail.targetSec) || detail.targetSec < 1 || detail.targetSec > 14400)) return false;
    if (detail.ratingVersion === 3 || detail.ratingVersion === 4 || detail.ratingVersion === 5 || detail.ratingVersion === 6) {
      // Only version 6 has the over-level penalty; it never applies to an unranked run.
      const penalty = detail.penaltyPercent;
      if (penalty !== undefined && (detail.ratingVersion !== 6 || !Number.isInteger(penalty) || penalty < 1 || penalty > 99 || detail.unrankedReason)) return false;
      const tally = detail.bossesTotal === undefined && detail.bossesKilled === undefined ? null : { killed: detail.bossesKilled as number, total: detail.bossesTotal as number, ...(detail.bossesEarly ? { early: detail.bossesEarly } : {}) };
      if (detail.bossesEarly !== undefined && (!tally || !Array.isArray(detail.bossesEarly) || !detail.bossesEarly.length || detail.bossesEarly.length >= tally.killed
        || detail.bossesEarly.some(sec => sec !== null && (!Number.isInteger(sec) || sec < 0 || sec > 14400)))) return false;
      if (tally && (detail.ratingVersion !== 6 || detail.unrankedReason || !validTally(tally.killed, tally.total))) return false;
      if ((detail.bossRule !== undefined && detail.bossRule !== 2 && detail.bossRule !== 3) || (detail.curveExponent !== undefined && !(detail.curveExponent >= 0.5 && detail.curveExponent <= 1))) return false;
      if (detail.topShare !== undefined && (detail.ratingVersion !== 6 || detail.unrankedReason || !(detail.topShare >= 0.3 && detail.topShare <= 0.8))) return false;
      if (detail.speedBonus !== 0 || detail.points !== (detail.unrankedReason ? 0 : verdictPoints(detail.durationSec, { targetSec: detail.targetSec, penaltyPercent: penalty ?? 0, bosses: tally ?? undefined, bossVersion: detail.bossRule, exponent: detail.curveExponent, topShare: detail.topShare }))) return false;
      if (detail.unrankedReason !== undefined && !["Level range not configured", REVIEW_HOLD_REASON, "Party too small", "Different difficulty", "Party levels unknown", "Overlevel carry", "Below level range", "Target not calibrated", "Dungeon route unknown", ...(detail.ratingVersion === 5 || detail.ratingVersion === 6 ? ["Required encounter evidence missing", "Participation-only route"] : [])].includes(detail.unrankedReason)) return false;
      if (detail.bosses !== undefined && (!Array.isArray(detail.bosses) || detail.bosses.length > 100
        || new Set(detail.bosses.map(b => b.id)).size !== detail.bosses.length
        || detail.bosses.some(b => !Number.isInteger(b.id) || b.id <= 0 || !Number.isInteger(b.durationSec) || b.durationSec <= 0
          || b.durationSec > 14400 || typeof b.name !== "string" || typeof b.runRef !== "string"))) return false;
    } else if (detail.ratingVersion !== undefined || detail.points !== 100 + detail.speedBonus
      || detail.speedBonus !== speedPoints(detail.durationSec, detail.targetSec)) return false;
    if (bestEight ? detail.counted !== counted.has(key) : detail.counted !== undefined) return false;
    ids.add(key); total += bestEight && !detail.counted ? 0 : detail.points;
  }
  return total === row.points;
}
export function frozenRating(value: unknown): RatingRow[] | null {
  if (!Array.isArray(value) || value.some(row => !row || typeof row.memberId !== "string" || typeof row.name !== "string"
    || (row.character !== undefined && (typeof row.character !== "string" || !row.character.trim() || row.name !== row.character))
    || !Number.isInteger(row.points) || row.points < 0 || !Number.isInteger(row.dungeons) || row.dungeons < 0
    || !validFrozenRoles(row)
    || (row.details === undefined ? row.points !== row.dungeons * 100 || row.bracket !== undefined : !validDetails(row)))) return null;
  return value as RatingRow[];
}
function validFrozenRoles(row: RatingRow): boolean {
  if (row.level !== undefined && (!Number.isInteger(row.level) || row.level < 1 || row.level > 100)) return false;
  if (row.roles === undefined) return true;
  return Array.isArray(row.roles) && row.roles.length <= 3 && new Set(row.roles.map(r => r?.role)).size === row.roles.length
    && new Set(row.roles.map(r => dungeonRole(r?.role))).size === row.roles.length
    && row.roles.every(r => r && dungeonRole(r.role) && Number.isInteger(r.points) && r.points >= 0 && r.points <= row.points
      && Array.isArray(r.details) && (r.details.length === 0 ? r.points === 0 : validDetails({ ...row, ...r, dungeons: r.details.length })));
}
export async function dungeonRating(database: Pick<PrismaClient, "dungeonRun"> & Partial<Pick<PrismaClient, "character" | "guildRosterEntry">>, guildId: string,
  season: { id: string; startsAt: Date; endsAt?: Date | null; status: string; ratingRules?: unknown; finalRating?: unknown }, instanceId: number | null = null, includeRoles = false, everyone = false): Promise<RatingRow[]> {
  if (!hasDungeonRating(season.ratingRules)) return [];
  if (season.status === "ENDED") {
    const rows = frozenRating(season.finalRating) ?? [];
    if (instanceId === null) return rows;
    if (rows.some(row => row.details === undefined)) throw new Error("Archived per-dungeon details were not recorded for this season.");
    return rows.flatMap(row => {
      const details = row.details?.filter(item => item.instanceId === instanceId) ?? [];
      return details.length ? [{ ...row, points: details.reduce((sum, d) => sum + d.points, 0), dungeons: details.length, details }] : [];
    }).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  }
  const timed = (season.ratingRules as { version: number }).version >= 3;
  const runs = withEarlyBosses(await database.dungeonRun.findMany({ where: {
    guildId, seasonId: season.id, valid: true, state: "COMPLETED", completedBy: "final boss",
    durationSec: { gt: 0 }, NOT: { runRef: { startsWith: "SIM-" } },
    startedAt: { gte: season.startsAt }, ...(season.endsAt ? { endedAt: { lt: season.endsAt } } : {}),
    ...(instanceId !== null ? { instanceId } : {})
  }, select: { reviewedAt: true, competitionData: true, difficultyId: true, startedAt: true, endedAt: true, createdAt: true, completedBy: true, instanceId: true, dungeonName: true, runRef: true, durationSec: true, players: {
    ...(!timed ? { where: { member: { guildId } } } : {}),
    select: { character: true, memberId: true, role: true, presentSec: true, inGuild: true, member: { select: { displayName: true, guildId: true } } }
  } } }));
  // The guild roster (any paired member's upload) gives levels the run record lacks and the full
  // "First Last" names; both are optional, so callers without those tables keep working.
  const roster = timed && database.guildRosterEntry
    ? await database.guildRosterEntry.findMany({ where: { guildId, gameEdition: currentEdition(), inGuild: true }, select: { name: true, level: true, wowId: true } }) : [];
  const eligible = timed ? runs.map(run => {
    const rosterLevels: Record<string, number> = {};
    for (const p of run.players) {
      // (levelRecorded only reads the run's party names, so no per-player copy of the run is needed.)
      const found = p.character && !levelRecorded(run, p.character)
        ? foreverNameMatches(roster, p.character, (r: { name: string }) => r.name)[0] as { level: number | null } | undefined : undefined;
      if (found?.level) rosterLevels[p.character.trim().toLowerCase()] = found.level;
    }
    return { ...run, rosterLevels, players: run.players.map(p => ({ ...p, member: p.member?.guildId === guildId ? p.member : null })) };
  }) : runs;
  const rules = validBracketedRules(season.ratingRules) ? withIntegrityWindow(season.ratingRules, season.startsAt, season.endsAt) : season.ratingRules;
  const rows = includeRoles && validBracketedRules(rules) ? ratingWithRoles(eligible, rules, everyone) : calculateDungeonRating(eligible, rules, everyone);
  return timed ? mergeSameNameRows(await withFullNames(database, guildId, rows, roster.map(r => r.name), runs.flatMap(run => run.players.map(p => p.character)))) : rows;
}

/**
 * One row per character after names are resolved. Rows are keyed by member + stored name, so a first-name copy and a full-name
 * copy of the same player, or a linked and an unlinked copy ("El Pirata" twice at 148 and 147), come out as two rows with the same
 * shown name. Rows with the same name and bracket join: always for a full "First Last" name (one character), and for a bare name
 * only for the same member or an unlinked copy. The best result per route is kept and the counted routes are chosen again, so the
 * merged row never scores less than either part (same rule as mergeFirstNameMembers).
 */
export function mergeSameNameRows<T extends RatingRow>(rows: T[]): T[] {
  const out: T[] = [];
  const changed = new Set<T>();
  for (const row of rows) {
    const name = (row.character ?? row.name).trim().toLowerCase();
    const target = out.find(other => (other.character ?? other.name).trim().toLowerCase() === name && other.bracket === row.bracket
      && (name.includes(" ") || other.memberId === row.memberId || isUnlinkedRating(other.memberId) || isUnlinkedRating(row.memberId))
      && other.details && row.details && [...other.details, ...row.details].every(d => typeof d.dungeonKey === "string"));
    if (!target) { out.push(row); continue; }
    const best = new Map<string, DungeonRatingDetail>();
    for (const detail of [...target.details!, ...row.details!]) {
      const have = best.get(detail.dungeonKey!);
      if (!have || detail.points > have.points || detail.points === have.points
        && (detail.durationSec < have.durationSec || detail.durationSec === have.durationSec && detail.runRef < have.runRef)) best.set(detail.dungeonKey!, detail);
    }
    const details = [...best.values()].sort((a, b) => a.instanceId - b.instanceId || (a.dungeonKey ?? "").localeCompare(b.dungeonKey ?? ""));
    const version = details.find(d => d.ratingVersion === 4 || d.ratingVersion === 5 || d.ratingVersion === 6)?.ratingVersion;
    const counted = version !== undefined ? bestEightKeys(details, target.bestCount ?? row.bestCount ?? 8) : null;
    if (counted) for (const detail of details) detail.counted = counted.has(detail.dungeonKey!);
    if (isUnlinkedRating(target.memberId) && !isUnlinkedRating(row.memberId)) target.memberId = row.memberId;
    target.details = details;
    target.dungeons = details.length;
    target.points = details.reduce((sum, d) => sum + (counted && !d.counted ? 0 : d.points), 0);
    changed.add(target);
  }
  return changed.size ? out.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name) || a.memberId.localeCompare(b.memberId) || (a.bracket ?? "").localeCompare(b.bracket ?? "")) : out;
}

/** Shows each rated character by its full Forever name (linked Character first, then the roster, then the runs' own names). */
export async function withFullNames<T extends { name: string; character?: string }>(database: Partial<Pick<PrismaClient, "character">>, guildId: string,
  rows: T[], rosterNames: readonly string[] = [], runNames: readonly (string | undefined)[] = []): Promise<T[]> {
  if (!rows.length) return rows;
  const linked = database.character ? await database.character.findMany({ where: { member: { guildId } }, select: { name: true, displayName: true } }) : [];
  const tiers = [linked.flatMap(c => [c.displayName, c.name]), rosterNames, runNames];
  // Last: the guild's name book, which also knows the full names the public runs carry.
  const book = await loadFullNameBook(database as never, guildId);
  return rows.map(row => {
    const name = displayCharacterName(row.character ?? row.name, ...tiers, book);
    return { ...row, name, ...(row.character !== undefined ? { character: name } : {}) };
  });
}

/** Keep the whole party for eligibility; only award the selected character's recorded role. */
export function ratingWithRoles(runs: RatingRun[], rules: BracketedRules, everyone = false): RatingRow[] {
  const roles = ["TANK", "HEALER", "DAMAGER"].map(role => ({ role, rows: calculateDungeonRating(runs.map(run => ({ ...run,
    players: run.players.map(p => { const match = (rules.evidencePolicy === "current-v2" ? integrityRole(playerIntegrityOf(run, p.character)) : dungeonRole(p.role)) === dungeonRole(role);
      return { ...p, member: match ? p.member : null, inGuild: match && p.inGuild === true, rated: match }; }) })), rules, everyone) }));
  // The runs each row's levels are read from: foreverSameName only ever matches names that share their first word, so the runs are
  // indexed by it instead of every row scanning every run (rows x runs x players, the 10 s standings rebuild of 20 Nov 2026).
  const firstWord = (value: string | undefined) => (String(value ?? "").split("-")[0]!.trim().replace(/\s+/g, " ").normalize("NFC").toLowerCase().split(" ")[0]) ?? "";
  const byFirstWord = new Map<string, RatingRun[]>();
  for (const run of runs) for (const key of new Set(run.players.map(p => firstWord(p.character)))) {
    if (!key) continue;
    const list = byFirstWord.get(key);
    if (list) list.push(run); else byFirstWord.set(key, [run]);
  }
  return calculateDungeonRating(runs, rules, everyone).map(row => {
    const levels = (byFirstWord.get(firstWord(row.character)) ?? []).flatMap(run => {
      if (!run.players.some(p => (p.memberId ?? (isUnlinkedRating(row.memberId) ? UNLINKED_RATING_PREFIX + (p.character ?? "").trim().toLowerCase() : null)) === row.memberId && foreverSameName(p.character ?? "", row.character ?? ""))) return [];
      const metadata = run.competitionData as { players?: { name: string; level?: number }[] } | null;
      return metadata?.players?.filter(p => p.name === row.character && Number.isInteger(p.level)).map(p => p.level!) ?? [];
    });
    return { ...row, ...(levels.length ? { level: Math.max(...levels) } : {}), roles: roles.map(({ role, rows }) => {
      const match = rows.find(r => r.memberId === row.memberId && r.character === row.character && r.bracket === row.bracket);
      return { role, points: match?.points ?? 0, details: match?.details ?? [] };
    }) };
  });
}
/** `cardDrawn`: the board picture lists the ranked rows, so the text keeps only the rules, never the same rows twice. */
export function ratingEmbed(rows: RatingRow[], seasonName: string, lang: Lang, rules: unknown = DUNGEON_RATING_RULES, bracket?: string, cardDrawn = false): EmbedBuilder {
  seasonName = seasonLabel(seasonName, lang);
  if (validBracketedRules(rules)) return bracketRatingEmbed(rows, seasonName, lang, rules, bracket, cardDrawn);
  const fr = lang === "fr";
  const speed = hasDungeonRating(rules) && (rules as { version: number }).version === 2;
  const timed = hasDungeonRating(rules) && (rules as { version: number }).version >= 3;
  const bestEight = timed && (rules as { version: number }).version === 4;
  const lines = [timed ? (fr ? "**Score de vitesse · meilleure tentative par donjon**" : "**Dungeon-time rating · best result per dungeon**") : speed ? (fr ? "**100 par donjon distinct + 0–20 de vitesse · meilleure tentative seulement**" : "**100 per distinct dungeon + 0–20 speed · best result only**")
    : fr ? "**100 par donjon distinct · aucun bonus de vitesse**" : "**100 per distinct dungeon · no speed bonus**",
    rows.some(row => row.character === undefined)
      ? (fr ? "Archive par compte : les alts partagent le résultat enregistré." : "Account-based archive: alts share the recorded result.")
      : (fr ? "Score par personnage : chaque alt a ses propres meilleurs parcours. Les égalités partagent le rang."
        : "Per-character rating: each alt has its own best runs. Equal ratings share a rank.")];
  if (timed) lines.push(fr ? "200 à la cible, 50–400 par donjon. Cibles figées. Sans cible : calibration, 0 point."
    : "200 at target, 50–400 per dungeon. Fixed targets. No target: calibrating, 0 points.");
  if (timed) lines.splice(1, 0, howToScore(fr));
  if (bestEight) lines.push(fr
    ? "**Bêta : les 8 meilleurs donjons/ailes distincts comptent.** Tous les participants doivent rester niveau 30. 1 600 à la cible; maximum 3 200. La couverture au-delà de 8 reste visible, sans points supplémentaires."
    : "**Beta: your best 8 distinct dungeons/wings count.** All participants must remain level 30. 1,600 at target; maximum 3,200. Coverage beyond 8 remains visible without extra points.");
  if (timed && (rules as { version: number }).version === 5) lines.push(fr
    ? "**Niveau 60 : tes 8 meilleurs parcours distincts comptent.** Tous les participants doivent rester niveau 60. 1 600 à la cible; maximum 3 200. Preuves de parcours requises; couverture supplémentaire visible sans inflation."
    : "**Level 60: your best 8 distinct routes count.** All participants must remain level 60. 1,600 at target; maximum 3,200. Required route evidence must be recorded; extra coverage stays visible without inflation.");
  if (speed) lines.push(fr ? "Cibles figées pour la saison. 15 % plus rapide = +10 ; 30 % = +20. Sans cible : 100."
    : "Targets are fixed for the season. 15% faster = +10; 30% = +20. No target: 100.");
  for (const row of cardDrawn ? [] : rows.slice(0, 10)) {
    const rank = rows.findIndex(other => other.points === row.points) + 1;
    const scoredDungeons = timed && row.details ? row.details.filter(d => d.points > 0).length : row.dungeons;
    const dungeonLabel = timed ? (fr ? "donjon(s) classé(s)" : "ranked dungeon(s)") : (fr ? "donjon(s)" : "dungeon(s)");
    lines.push(`${rank === 1 ? "🏅" : `${rank}.`} **${escapeMarkdown(row.name).slice(0, 100)}** · **${row.points}** · ${scoredDungeons} ${dungeonLabel}`);
  }
  if (!rows.length && !cardDrawn) lines.push(timed ? (fr ? "Termine un donjon calibré pour établir ton score." : "Complete a calibrated dungeon to establish your score.") : fr ? "Le premier nouveau donjon admissible rapporte 100." : "Your first eligible new dungeon earns 100.");
  return new EmbedBuilder().setColor(BRAND.colors.gold).setTitle(`${fr ? "🏅 Exploration" : "🏅 Exploration rating"} · ${seasonName}`.slice(0, 256))
    .setDescription(lines.join("\n\n"))
    .setFooter({ text: fr ? "Boss final détecté + présence ≥ 80 %. Points de communauté séparés." : "Detected final boss + ≥80% presence. Community points are separate." });
}

const ROLE_BADGE: Record<string, string> = { TANK: "🛡️", HEALER: "💚", DAMAGER: "⚔️" };
/**
 * A short role line for a rating row that carries role scores (ratingWithRoles): the main role first, then every other role that scored,
 * e.g. "🛡️ 1200 · ⚔️ 800". The main role means the same as on the website's character page: the role with the most scored routes
 * (runs), ties broken by the higher score, then tank, healer, damage. Empty when no role scored.
 */
export function roleBadges(row: Pick<RatingRow, "roles">): string {
  const scored = (row.roles ?? []).filter(role => role.points > 0 && ROLE_BADGE[role.role]).map(role => ({ ...role, runs: role.details.filter(d => d.points > 0).length }));
  if (!scored.length) return "";
  const order = ["TANK", "HEALER", "DAMAGER"];
  const sorted = [...scored].sort((a, b) => b.runs - a.runs || b.points - a.points || order.indexOf(a.role) - order.indexOf(b.role));
  return sorted.map(role => `${ROLE_BADGE[role.role]} ${role.points}`).join(" · ");
}
/** The role a rating row played most (same rule as `roleBadges`), as the cards name it. Undefined when no role scored. */
export function mainRole(row: Pick<RatingRow, "roles">): "TANK" | "HEALER" | "DPS" | undefined {
  const order = ["TANK", "HEALER", "DAMAGER"], runs = (role: { details: DungeonRatingDetail[] }) => role.details.filter(d => d.points > 0).length;
  const first = (row.roles ?? []).filter(role => role.points > 0 && order.includes(role.role)).sort((a, b) => runs(b) - runs(a) || b.points - a.points || order.indexOf(a.role) - order.indexOf(b.role))[0];
  return first ? (first.role === "DAMAGER" ? "DPS" : first.role as "TANK" | "HEALER") : undefined;
}
const rankLine = (rows: RatingRow[], row: RatingRow, fr: boolean) => {
  const rank = rows.findIndex(other => other.points === row.points) + 1;
  const scored = row.details ? row.details.filter(d => d.points > 0).length : row.dungeons;
  const roles = roleBadges(row);
  return `${rank === 1 ? "🏅" : `${rank}.`} **${escapeMarkdown(row.name).slice(0, 100)}** · **${row.points}** · ${scored} ${fr ? "parcours classé(s)" : "ranked route(s)"}${roles ? ` · ${roles}` : ""}`;
};
/** Shown while a provisional all-level season still has a route on its starting target. */
/** The first thing a member reads on the dungeon board: how to score, in plain words. The exact formula is in /dungeon rules. */
export const howToScore = (fr: boolean) => fr
  ? "**Pour marquer :** termine le donjon le plus vite possible, tue le boss final, et fais la plus grande partie du parcours avec des membres de la guilde. Ton meilleur temps par donjon compte; refaire plus lentement ne fait rien perdre. Le calcul exact : `/dungeon rules`."
  : "**To score:** finish the dungeon as fast as you can, kill the final boss, and spend most of the run with guildmates. Your best time per dungeon counts; a slower repeat costs nothing. The exact formula: `/dungeon rules`.";
export const provisionalNote = (fr: boolean) => fr
  ? "⚠️ **Cibles provisoires** : des recommandations en attendant de vrais chronos. Cibles communes à toutes les guildes et figées pour la saison; les ajustements attendent une future saison."
  : "⚠️ **Provisional targets**: recommendations until real timed runs exist. Targets are shared by all guilds and frozen for the season; adjustments wait for a future season.";
/**
 * The level rule the season actually applies, in one or two plain sentences: the flat over-level percentage, or (scoring model 2) the
 * target priced per level with its window and party minimum. Shared by the Discord board and the scoring guide.
 */
export function levelRuleText(rules: BracketedRules, fr: boolean): string {
  const { overLevels, belowLevels } = leniencyOf(rules);
  const s = rules.scoring;
  if (s?.version === 2) {
    const pct = Math.round(s.timePerLevel * 100);
    return fr
      ? `Niveaux : par niveau du plus haut joueur au-dessus du parcours, la cible raccourcit de ${pct} % (jusqu’à ${overLevels} niveaux; au-delà, c’est un transport : 0). Par niveau sous le parcours, elle s’allonge de ${pct} % (jusqu’à ${belowLevels} niveaux; plus bas : 0). Groupe de moins de ${s.minParty} joueurs : non classé.`
      : `Levels: each level the highest player is above the route shortens the target by ${pct}% (up to ${overLevels} levels; beyond that it is a carry: 0). Each level below the route lengthens it by ${pct}% (up to ${belowLevels} levels; further below: 0). Parties of fewer than ${s.minParty} players are not ranked.`;
  }
  const below = belowLevels ? (fr ? ` Jusqu’à ${belowLevels} niveaux sous le parcours sont admis.` : ` Up to ${belowLevels} levels below the route are allowed.`) : (fr ? " Sous le parcours : 0." : " Below the route: 0.");
  return (fr
    ? `Un groupe plus haut que le parcours gagne moins (−${rules.overlevelPenalty.percentPerLevel} % par niveau en trop du plus haut joueur, jusqu’à ${overLevels}); au-delà, c’est un transport : 0.`
    : `A group above the route earns less (−${rules.overlevelPenalty.percentPerLevel}% per level over of the highest player, up to ${overLevels}); beyond that it is a carry: 0.`) + below;
}
/** The footer states the presence rule the season actually applies (80% strict, 50% with leniency). */
const footerText = (fr: boolean, rules: BracketedRules) => { const pct = Math.round(leniencyOf(rules).presence * 100);
  return fr ? `Boss final détecté + présence ≥ ${pct} %. Points de communauté séparés.` : `Detected final boss + ≥${pct}% presence. Community points are separate.`; };
const bracketLabel = (b: DungeonBracket, fr: boolean) => b.min === b.max ? `${fr ? "Niveau" : "Level"} ${b.min}` : `${fr ? "Niveaux" : "Levels"} ${b.min}–${b.max}`;
// One bracket in full, or (no bracket chosen) the top five of every bracket.
function bracketRatingEmbed(rows: RatingRow[], seasonName: string, lang: Lang, rules: BracketedRules, key?: string, cardDrawn = false): EmbedBuilder {
  const fr = lang === "fr";
  const chosen = rules.brackets.find(b => b.key === key);
  const lines = [howToScore(fr),
    fr ? "**Score de vitesse par tranche de niveaux · meilleure tentative par parcours**" : "**Dungeon-time rating by level bracket · best result per route**",
    levelRuleText(rules, fr)];
  if (rules.provisionalTargets) lines.unshift(provisionalNote(fr));
  const embed = new EmbedBuilder().setColor(BRAND.colors.gold).setFooter({ text: footerText(fr, rules) });
  if (chosen) {
    const own = rows.filter(row => row.bracket === chosen.key);
    lines.push(fr ? `**${bracketLabel(chosen, true)} : tes ${chosen.bestCount} meilleurs parcours distincts comptent.**` : `**${bracketLabel(chosen, false)}: your best ${chosen.bestCount} distinct routes count.**`);
    if (!cardDrawn) lines.push(...own.slice(0, 10).map(row => rankLine(own, row, fr)));
    if (!own.length && !cardDrawn) lines.push(fr ? "Termine un parcours calibré de cette tranche pour établir ton score." : "Complete a calibrated route in this bracket to establish your score.");
    return embed.setTitle(`🏅 ${bracketLabel(chosen, fr)} · ${seasonName}${rules.provisionalTargets ? fr ? " · provisoire" : " · provisional" : ""}`.slice(0, 256)).setDescription(lines.join("\n\n").slice(0, 4096));
  }
  for (const b of cardDrawn ? [] : rules.brackets) {
    const own = rows.filter(row => row.bracket === b.key);
    embed.addFields({ name: `${bracketLabel(b, fr)} · ${fr ? `${b.bestCount} meilleurs` : `best ${b.bestCount}`}`,
      value: (own.length ? own.slice(0, 5).map(row => rankLine(own, row, fr)).join("\n") : fr ? "Aucun score." : "No scores yet.").slice(0, 1024) });
  }
  lines.push(fr ? "Une tranche : `/dungeon leaderboard bracket:`." : "One bracket: `/dungeon leaderboard bracket:`.");
  return embed.setTitle(`${fr ? "🏅 Exploration" : "🏅 Exploration rating"} · ${seasonName}${rules.provisionalTargets ? fr ? " · provisoire" : " · provisional" : ""}`.slice(0, 256)).setDescription(lines.join("\n\n"));
}

export interface DungeonCatalogEntry {
  dungeonKey: string; instanceId: number; name: string; targetSec: number | null;
  minLevel?: number; maxLevel?: number; provisional?: boolean; bracket?: string;
}
export function seasonDungeonCatalog(rules: unknown, rows: RatingRow[]): DungeonCatalogEntry[] {
  const result = new Map<string, DungeonCatalogEntry>();
  const bracketed = validBracketedRules(rules);
  const november = bracketed || validNovemberRules(rules);
  const catalog = bracketed ? rules.catalog : november ? rules.routes.filter(r => r.targetSec !== null).map(r => ({ dungeonKey: r.dungeonKey, instanceId: r.instanceId, name: r.name, targetSec: r.targetSec, minLevel: 60, maxLevel: 60 })) : (rules as { catalog?: unknown[] } | null)?.catalog;
  for (const raw of Array.isArray(catalog) ? catalog.slice(0, 100) : []) {
    const d = raw as DungeonCatalogEntry;
    if (!d || typeof d.dungeonKey !== "string" || !(november ? novemberDungeonKey(d.dungeonKey) : validDungeonKey(d.dungeonKey)) || Number(d.dungeonKey.split(":")[0]) !== d.instanceId
      || typeof d.name !== "string" || !Number.isInteger(d.targetSec) || d.targetSec! <= 0 || d.targetSec! > 14400) continue;
    result.set(d.dungeonKey, { ...d });
  }
  for (const row of rows) for (const detail of row.details ?? []) {
    const key = detail.dungeonKey ?? String(detail.instanceId);
    result.set(key, { dungeonKey: key, instanceId: detail.instanceId, name: detail.name, targetSec: detail.targetSec,
      ...result.get(key) });
  }
  return [...result.values()];
}
