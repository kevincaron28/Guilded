import { provisionalSeasonRules } from "./dungeon-bracket-season.js";
import { createBracketedDungeonRules, leniencyOf, routeTargetAt, validBracketedRules, type BracketedRules } from "./dungeon-november-rules.js";
import { ROUTE_WINGS, bracketedVerdict, completionReason, curveExponent, penalized, presentEnough, reviewHoldReason, timeRating, verdictPoints, type RatingRun } from "./dungeon-rating.js";
import type { OfficialWindow } from "./official-seasons.js";
import { weekWindow } from "./dungeon-periods.js";
import { integrityPresence, withIntegrityWindow } from "./dungeon-integrity.js";
import type { ChallengeEvidence } from "./challenge-evidence.js";
import { bossTally, clockTally, skipAdjustedSeconds, type BossTally } from "./dungeon-boss-scoring.js";
import { wingBossName } from "./dungeon-bosses.js";
import { sameDifficulty } from "./dungeon-difficulty.js";
import { topShareOf } from "./dungeon-score-times.js";

// Public dungeon score (website, 7.1). The same time rating as guild seasons, with the release
// season's provisional all-level rules: 200 x target / time per route (50-400), the over-level
// penalty, and each character's best N routes of a bracket summed. Public runs have no guild
// rules of their own, so the website uses this one rule set for everyone; 45-59 and 60 stay
// unrated until launch map IDs exist (dungeon-bracket-season.ts).
// Public seasons follow the bot owner's calendar (official-seasons.ts, /guilded-season): Season 1
// from 4 November 2026, then whenever the owner starts the next one; runs before Season 1 are "Beta".
// 7.4 (docs/RAIDER_IO_SCORING_ANALYSIS_2026-10-22.md):
// - runs uploaded from 7.4 keep their evidence (completion method, boss kills, start levels,
//   presence) and are ranked by the guild seasons' own check (dungeon-rating.ts bracketedVerdict):
//   automatic final-boss completion, route from boss kills, party levels, 80% presence each.
//   Older rows have no evidence; they keep the levels-and-route check and pages label them;
// - each official season freezes its rules when it starts (OfficialSeason.rules), so a later code
//   change cannot rewrite its scores. It only gains routes and brackets that did not exist yet.

export interface ScorePlayer { character: string; realm: string; className: string | null; role: string | null; level: number | null;
  minLevel?: number | null; presentSec?: number | null; integrity?: unknown;
  /** A player who hid their profile (profile-privacy.ts): kept in the party as a placeholder, never scored or ranked. */
  hidden?: boolean;
  /** A second spelling of somebody already in this party: scored, never counted in the party. */
  repeat?: boolean;
  /** Read as one player whatever realm spelling the run was stored with (one-row.ts, from Season 3 on). */
  oneRow?: boolean }
export interface RunEvidence { startedAt: Date; completedBy: string | null; encounters: unknown[]; integrity?: unknown; receivedAt?: Date | null }
export interface ScoreRun {
  gameEdition?: string;
  challenge?: ChallengeEvidence;
  runId: string; instanceId: number; routeKey: string | null; difficultyId: number; dungeonName: string; durationSec: number;
  endedAt: Date; confirmations: number; players: ScorePlayer[];
  /** Set when the owner approved a run the season's review hold kept off the boards (PublicRun.reviewedAt). */
  reviewedAt?: Date | null;
  /** Null on runs uploaded before 7.4. */
  evidence?: RunEvidence | null;
}
export interface RunScore { key: string; bracket: string; points: number; penaltyPercent: number; /** Bosses killed of the dungeon, when the season scores boss skips. */ bosses?: BossTally;
  /** In a season with 400 times: the run's time as a part of its own 400 time, so runs with the same points (the most is 400) still rank by speed. */ pace?: number }
/** Among runs with the same points, the one further under its own 400 time first (in a season with those), else the shorter one. */
export const fasterFirst = (a: { score: RunScore | null | undefined; durationSec: number }, b: { score: RunScore | null | undefined; durationSec: number }): number =>
  (a.score?.pace !== undefined && b.score?.pace !== undefined ? a.score.pace - b.score.pace : 0) || a.durationSec - b.durationSec;
/** A run's score, or why it is unranked (still shown as activity, with its time). */
export interface RunVerdict { score: RunScore | null; reason?: string }

let cachedRules: BracketedRules | null = null;
// Guilded supports WoW Forever only: one rule set. rateRun refuses runs of other editions.
export const publicRules = (): BracketedRules => (cachedRules ??= provisionalSeasonRules().rules);

// A season's frozen public rules (OfficialSeason.rules).
export interface PublicRuleSnapshot { format: 1; frozenAt: string; rules: BracketedRules; additions: { at: string; routes: string[]; brackets: string[] }[];
  /** Calendar metadata of the removed editions' official periods (stored, read as opaque data). */
  calendar?: unknown }
// New official snapshots require the current stored evidence contract. Reading an
// older snapshot never adds this policy or silently changes archived results.
// Freezing never activates current-v2 by itself: every snapshot is current-v1 unless the caller is the owner's
// reviewed-rules path (configureNextSeasonRules, `reviewed`), which keeps a rule set that explicitly asks for v2.
export const snapshotRules = (rules: BracketedRules, now: Date, reviewed = false): PublicRuleSnapshot => ({ format: 1, frozenAt: now.toISOString(), rules: { ...rules, evidencePolicy: reviewed && rules.evidencePolicy === "current-v2" ? "current-v2" : "current-v1" }, additions: [] });
export function readRuleSnapshot(value: unknown): PublicRuleSnapshot | null {
  const s = value as PublicRuleSnapshot | null;
  return s && typeof s === "object" && s.format === 1 && typeof s.frozenAt === "string" && Array.isArray(s.additions) && validBracketedRules(s.rules) ? s : null;
}
/**
 * The frozen rules plus what `current` adds that did not exist when they froze (a launch route,
 * a new bracket), or null when nothing is new. Existing routes, targets, levels, best-N and the
 * penalty always keep their frozen values.
 */
export function addedRules(frozen: BracketedRules, current: BracketedRules): { rules: BracketedRules; routes: string[]; brackets: string[] } | null {
  if (frozen.evidencePolicy === "current-v2") return null;
  // Leniency 1 reaches a running season from the next tick; scoring values are never touched.
  const lenient = frozen.leniency !== 1 && current.leniency === 1;
  const routes = current.routes.filter(r => !frozen.routes.some(f => f.dungeonKey === r.dungeonKey));
  const brackets = current.brackets.filter(b => !frozen.brackets.some(f => f.key === b.key));
  if (!routes.length && !brackets.length && !lenient) return null;
  try {
    const rules = createBracketedDungeonRules({ ...(frozen.gameEdition ? { gameEdition: frozen.gameEdition } : {}), routes: [...frozen.routes, ...routes], brackets: [...frozen.brackets, ...brackets], overlevelPenalty: frozen.overlevelPenalty,
      ...(frozen.keystoneRating ? { keystoneRating: frozen.keystoneRating } : {}),
      ...(frozen.evidencePolicy ? { evidencePolicy: frozen.evidencePolicy } : {}),
      ...(frozen.bossScoring ? { bossScoring: frozen.bossScoring } : {}),
      ...(frozen.curve ? { curve: frozen.curve } : {}),
      ...(frozen.fastReview ? { fastReview: frozen.fastReview } : {}),
      ...(frozen.topScore ? { topScore: frozen.topScore } : {}),
      // A season frozen with scoring model 2 (Season 2) keeps it when it gains a route.
      ...(frozen.scoring ? { scoring: frozen.scoring } : {}),
      ...(frozen.onePlayer ? { onePlayer: frozen.onePlayer } : {}),
      ...(lenient || frozen.leniency === 1 ? { leniency: 1 } : {}),
      ...(!frozen.provisional && current.provisional && routes.length ? { provisional: current.provisional } : {}),
      ...(frozen.provisional ? { provisional: { plan: frozen.provisional.plan, waiting: current.provisional?.waiting ?? frozen.provisional.waiting } } : {}),
      ...(frozen.recalibrations ? { recalibrations: frozen.recalibrations } : {}) });
    return { rules, routes: routes.map(r => r.dungeonKey), brackets: brackets.map(b => b.key) };
  } catch { return null; }
}

// The guild seasons' run shape, from a public run's evidence.
function ratingRun(run: ScoreRun, evidence: RunEvidence): RatingRun {
  return { instanceId: run.instanceId, difficultyId: run.difficultyId, durationSec: run.durationSec, startedAt: evidence.startedAt, endedAt: run.endedAt, reviewedAt: run.reviewedAt ?? null,
    createdAt: evidence.receivedAt ?? null, completedBy: evidence.completedBy, competitionData: { integrity: evidence.integrity, players: run.players.filter(p => !p.repeat).map(p => ({ name: p.character, level: p.level, minLevel: p.minLevel ?? null, integrity: p.integrity })), encounters: evidence.encounters },
    players: run.players.map(p => ({ character: p.character, memberId: null, presentSec: p.presentSec ?? 0, member: null })) };
}

/** A run's score under `rules`; with `player`, whether that character earned it (80% presence). */
export function rateRun(run: ScoreRun, rules: BracketedRules = publicRules(), player?: ScorePlayer): RunVerdict {
  if ((run.gameEdition ?? "forever") !== (rules.gameEdition ?? "forever")) return { score: null, reason: "Different WoW edition" };
  if (run.challenge) return { score: null, reason: "Mythic+ keystone runs are not scored" };
  if (rules.evidencePolicy && !run.evidence) return { score: null, reason: "Current evidence required by this season" };
  if (!rules.routes.some(r => r.instanceId === run.instanceId)) return { score: null, reason: "Route not rated yet" };
  if (run.evidence) {
    const reason = completionReason(run.evidence.completedBy);
    if (reason) return { score: null, reason };
    const verdict = bracketedVerdict(ratingRun(run, run.evidence), rules);
    if (verdict.reason || !verdict.targetSec) return { score: null, reason: verdict.reason ?? "Target not calibrated" };
    if (player && !presentEnough(player.presentSec ?? 0, run.durationSec, leniencyOf(rules).presence)) return { score: null, reason: `Presence under ${Math.round(leniencyOf(rules).presence * 100)}%` };
    if (player && rules.evidencePolicy === "current-v2" && !integrityPresence(player.integrity, run.durationSec, run.evidence.startedAt ? run.evidence.startedAt.getTime()/1000 : undefined)) return { score: null, reason: "Known in-instance presence under 80%" };
    if (!player && rules.evidencePolicy === "current-v2" && !run.players.some(p=>presentEnough(p.presentSec??0,run.durationSec)
      && integrityPresence(p.integrity,run.durationSec,run.evidence?.startedAt ? run.evidence.startedAt.getTime()/1000 : undefined))) return {score:null,reason:"Known in-instance presence under 80%"};
    return { score: { key: verdict.key, bracket: rules.routeBracket[verdict.key]!, points: verdictPoints(run.durationSec, verdict), penaltyPercent: verdict.penaltyPercent, ...(verdict.bosses ? { bosses: verdict.bosses } : {}),
      ...(verdict.topShare ? { pace: run.durationSec / (verdict.targetSec * verdict.topShare) } : {}) } };
  }
  // Uploaded before 7.4: route, difficulty and party levels only.
  const key = run.routeKey ?? (ROUTE_WINGS[run.instanceId] ? null : String(run.instanceId));
  const band = key ? rules.levelBands[key] : undefined;
  const target = key ? routeTargetAt(rules, key, run.endedAt) : undefined;
  if (!key) return { score: null, reason: "Dungeon route unknown" };
  if (!band || !target) return { score: null, reason: "Route not rated yet" };
  if (!sameDifficulty(run.difficultyId, band.difficultyId)) return { score: null, reason: "Different difficulty" };
  const levels = run.players.map(p => p.level);
  if (!levels.length || levels.some(l => l === null)) return { score: null, reason: "Party levels unknown" };
  const over = Math.max(0, ...(levels as number[]).map(l => l - band.max));
  if (over > leniencyOf(rules).overLevels) return { score: null, reason: "Overlevel carry" };
  if (Math.min(...(levels as number[])) < band.min - leniencyOf(rules).belowLevels) return { score: null, reason: "Below level range" };
  const penaltyPercent = over * rules.overlevelPenalty.percentPerLevel;
  const held = reviewHoldReason(rules, run.durationSec, target, run.reviewedAt, topShareOf(rules.topScore, key));
  if (held) return { score: null, reason: held };
  return { score: { key, bracket: rules.routeBracket[key]!, points: penalized(timeRating(run.durationSec, target, curveExponent(rules), topShareOf(rules.topScore, key)), penaltyPercent), penaltyPercent } };
}

/** Scarlet Monastery wing from the boss kills' names; the map id for every other dungeon. */
export function publicRouteKey(instanceId: number, kills: { id?: number | undefined; kind?: string | undefined; name?: string | undefined; success: boolean }[]): string | null {
  const all = ROUTE_WINGS[instanceId];
  if (!all) return String(instanceId);
  const names = new Set(kills.filter(k => k.success).flatMap(k => wingBossName(instanceId, k) ?? []).map(name => name.trim().normalize("NFC").toLowerCase()));
  const wings = all.filter(([, bosses]) => bosses.some(b => names.has(b)));
  return wings.length === 1 ? `${instanceId}:${wings[0]![0]}` : null;
}

/** A run's rated score, or null when it is unrated (rateRun says why). */
export function scoreRun(run: ScoreRun, rules: BracketedRules = publicRules()): RunScore | null {
  return rateRun(run, rules).score;
}

/** What a ranked run's points rest on, for the pages that explain a score (score-explain.ts). Display only: the points come from rateRun. */
export interface ScoreBasis {
  /** The target the run was rated against, and the dungeon's own one: they differ when levels (or, in a season that matches them, skipped bosses) moved it. */
  targetSec: number; routeTargetSec: number;
  /** The time it was rated on: its own, plus what skipped bosses, and bosses killed in the run before, add under boss rule 2. */
  countedSec: number;
  bosses: BossTally | null; penaltyPercent: number;
  /** The time that was worth 400 to this run, in a season that gives each dungeon its own. */
  topSec?: number;
}
export function scoreBasis(run: ScoreRun, rules: BracketedRules = publicRules()): ScoreBasis | null {
  const score = scoreRun(run, rules);
  const routeTargetSec = score ? routeTargetAt(rules, score.key, run.endedAt) : undefined;
  if (!score || !routeTargetSec) return null;
  const verdict = run.evidence ? bracketedVerdict(ratingRun(run, run.evidence), rules) : null;
  const targetSec = verdict?.targetSec ?? routeTargetSec;
  const topShare = verdict ? verdict.topShare : topShareOf(rules.topScore, score.key);
  return { targetSec, routeTargetSec, countedSec: verdict?.bossVersion === 2 ? Math.round(skipAdjustedSeconds(run.durationSec, targetSec, score.bosses)) : run.durationSec,
    bosses: score.bosses ?? null, penaltyPercent: score.penaltyPercent, ...(topShare === undefined ? {} : { topSec: Math.round(targetSec * topShare) }) };
}

/**
 * Whether the run killed every required boss of its dungeon on its own clock (a boss killed in the run just before counts for the score, but
 * the time without it is no record). True when the bot cannot tell (no boss list for the dungeon, no
 * encounters, an unknown Scarlet wing): only a run known to have skipped bosses is not a full clear. Display only: scores are unchanged.
 */
export function fullClear(run: Pick<ScoreRun, "instanceId" | "evidence">): boolean {
  const all = bossTally(run.instanceId, run.evidence?.encounters), tally = all && clockTally(all);
  return !tally || tally.killed >= tally.total;
}

/**
 * Whether a run may hold a time record (audit 3 December 2026, track 2 #4): a scoring run under `rules` (any run when the period has no
 * evidence policy, as the dungeon board already did) that is a full clear. A boss-skip run keeps its capped score but never sets a record.
 */
export function recordRun(run: ScoreRun, rules: BracketedRules = publicRules()): boolean {
  return !run.challenge && (!rules.evidencePolicy || !!scoreRun(run, rules)) && fullClear(run);
}

export interface ScoreRow { player: ScorePlayer; bracket: string; points: number; routes: { key: string; points: number; run: ScoreRun; counted: boolean; /** See RunScore. */ pace?: number }[] }
// A Forever "First First" in-game name ("Xaldin Xaldin") is the one character "Xaldin" (the cleaned display key); "Hulke" and "Hulke Hogan" stay apart.
const undoubled = (name: string) => { const w = name.trim().split(/\s+/); return w.length === 2 && w[0]!.toLowerCase() === w[1]!.toLowerCase() ? w[0]! : name; };
export const characterId = (p: { character: string; realm: string }) => `${undoubled(p.character).toLowerCase()}\0${p.realm.toLowerCase()}`;

/** Each character's score per bracket: best run per route, best N routes summed. Highest first. */
export function characterScores(runs: ScoreRun[], rules: BracketedRules = publicRules(),
  keep: (player: ScorePlayer, run: ScoreRun) => boolean = () => true): ScoreRow[] {
  const rows = new Map<string, ScoreRow>();
  const seen = new Map<string, Date>();
  for (const run of runs) {
    const score = scoreRun(run, rules);
    if (!score) continue;
    for (const player of run.players) {
      if (player.hidden || !keep(player, run) || run.evidence && !presentEnough(player.presentSec ?? 0, run.durationSec, leniencyOf(rules).presence)
        || rules.evidencePolicy === "current-v2" && !integrityPresence(player.integrity, run.durationSec, run.evidence?.startedAt ? run.evidence.startedAt.getTime()/1000 : undefined)) continue;
      const id = `${characterId(player)}\0${score.bracket}`;
      const row = rows.get(id) ?? { player, bracket: score.bracket, points: 0, routes: [] };
      const current = row.routes.find(r => r.key === score.key);
      if (!current) row.routes.push({ key: score.key, points: score.points, run, counted: false, ...(score.pace === undefined ? {} : { pace: score.pace }) });
      else if (score.points > current.points || score.points === current.points && fasterFirst({ score, durationSec: run.durationSec }, { score: { ...score, ...current }, durationSec: current.run.durationSec }) < 0) Object.assign(current, { points: score.points, run, ...(score.pace === undefined ? {} : { pace: score.pace }) });
      // The newest run names the character's class and role.
      if (!seen.has(id) || run.endedAt > seen.get(id)!) { row.player = player; seen.set(id, run.endedAt); }
      rows.set(id, row);
    }
  }
  for (const row of rows.values()) {
    const best = rules.brackets.find(b => b.key === row.bracket)?.bestCount ?? 0;
    const counted = [...row.routes].sort((a, b) => b.points - a.points || a.key.localeCompare(b.key)).slice(0, best);
    for (const route of row.routes) route.counted = counted.includes(route);
    row.points = counted.reduce((sum, r) => sum + r.points, 0);
  }
  // Two players can both stand at the most points a dungeon gives: the faster one comes first (only in a season with 400 times).
  const pace = (row: ScoreRow) => row.routes.reduce((sum, r) => sum + (r.counted && r.pace ? Math.log(r.pace) : 0), 0);
  return [...rows.values()].sort((a, b) => b.points - a.points || (rules.topScore ? pace(a) - pace(b) : 0) || a.player.character.localeCompare(b.player.character));
}

// Public seasons: "beta" (before Season 1), "s1", "s2", ...; a week is the current one only.
// A season that froze its rules carries them; every other period uses today's (publicRules).
export interface PublicPeriod { id: string; label: string; labelFr: string; from: Date | null; to: Date | null; rules?: BracketedRules; frozenAt?: Date; /** When the running season's rules last changed (season-rules-change.ts), if they ever did. */ changedAt?: Date }
const lastChange = (snapshot: PublicRuleSnapshot): { changedAt?: Date } => {
  const at = (snapshot as { revisions?: { at?: unknown }[] }).revisions?.map((r) => r.at).filter((v): v is string => typeof v === "string").sort().pop();
  return at && !Number.isNaN(Date.parse(at)) ? { changedAt: new Date(at) } : {};
};
export const periodRules = (period: PublicPeriod): BracketedRules => {
  const rules = period.rules ?? (/^s\d+$/.test(period.id) ? { ...publicRules(), evidencePolicy: "current-v1" as const } : publicRules());
  return period.from ? withIntegrityWindow(rules, period.from, period.to) : rules;
};
/** The rules a run ending at `date` is scored with: its season's frozen ones, else today's. */
export function rulesAt(periods: PublicPeriod[], date: Date): BracketedRules {
  const period = periods.find((p) => /^s\d+$/.test(p.id) && p.from && p.from <= date && (!p.to || date < p.to));
  return period ? periodRules(period) : publicRules();
}
/** The calendar as the migration seeds it, for callers without a database (tests, previews). */
export const DEFAULT_OFFICIAL: OfficialWindow[] = [{ number: 1, name: "Season 1", start: new Date("2026-11-04T23:00:00Z"), end: null }];
const frenchName = (name: string) => name.replace(/^Season (\d+)/, "Saison $1");

/** Started seasons, newest first, then the beta (everything before the first season). */
export function publicSeasons(now: Date, windows: OfficialWindow[] = DEFAULT_OFFICIAL): PublicPeriod[] {
  const sorted = [...windows].sort((a, b) => a.start.getTime() - b.start.getTime());
  const list: PublicPeriod[] = sorted.filter((w) => w.start <= now).reverse()
    .map((w) => ({ id: `s${w.number}`, label: w.name, labelFr: frenchName(w.name), from: w.start, to: w.end,
      ...(w.rules ? { rules: w.rules.rules, frozenAt: new Date(w.rules.frozenAt), ...lastChange(w.rules) } : {}) }));
  list.push({ id: "beta", label: "Beta (before Season 1)", labelFr: "Bêta (avant la saison 1)", from: null, to: sorted[0]?.start ?? null });
  return list;
}

export function publicWeek(now: Date): PublicPeriod {
  const w = weekWindow(now);
  return { id: "week", label: "This week", labelFr: "Cette semaine", from: w.start, to: w.end };
}
