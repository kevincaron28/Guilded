import { sameDifficulty } from "./dungeon-difficulty.js";
import { dungeonRole } from "../../companion/dungeon-role.mjs";
import { isDeepStrictEqual } from "node:util";
import { lockDungeonCalendar } from "./dungeon-calendar-lock.js";
import { currentIntegrityPolicy, integrityStartReason, readDungeonIntegrity, readPlayerIntegrity, UPLOAD_GRACE_MS } from "./dungeon-integrity.js";
import { Prisma, type PrismaClient } from "../generated/prisma/client.js";
import { dungeonResetCutoff, predatesDungeonReset } from "./dungeon-reset.js";
import { dungeonRunSchema, validateRun, type DungeonRunInput } from "./dungeon-rules.js";
import { bracketForLevel, DEFAULT_DUNGEON_BRACKETS } from "./dungeon-november-rules.js";
import { publicRouteKey, readRuleSnapshot } from "./public-score.js";
import { gameEditionOf } from "./game-edition.js";
import { SINGLE_WITNESS } from "./run-trust.js";
import { sameRealm } from "./realm-check.js";
import { isBoss, routesOfInstance } from "./dungeon-bosses.js";
import { characterKey, characterReference } from "../../companion/character-identity.mjs";
import { challengesAgree, readChallenge, type ChallengeEvidence } from "./challenge-evidence.js";
import { observationReport, reconcileParticipation } from "./dungeon-observations.js";

// Public dungeon runs (7.0, roadmap request 6). Personal companions and opted-in guilds send
// finished runs; the bot checks each one before it reaches the public leaderboards:
// - the guild rules' own checks (validateRun: protocol, 3 min to 4 h, no future times, the
//   recorder and a reporter were in the run, nobody listed twice);
// - completed runs only, at most 30 days old, sent by someone who was in the run;
// - impossible times: more bosses than the run had time for, three or more dead within ten seconds
//   (two can die in one pull), boss kills outside the run's start and end;
// - party agreement: party members share the addon's run id, so their uploads land on the
//   same run. Each agreeing uploader adds a confirmation when it carries another player's report
//   (a guild's copy of a member's report and that member's own upload are one report); a
//   disagreeing one marks the run DISPUTED and it leaves the leaderboards;
// - evidence (7.4): completion method, boss kills, start levels and presence are kept, so the
//   score can rank a run by the guild seasons' own check (public-score.ts rateRun);
// - duplicates: the same uploader sending the same run again changes nothing;
// - rate limits per uploader.

export const PUBLIC_LIMITS = { runsPerUpload: 50, runsPerHour: 200, requestsPerHour: 30, maxAgeDays: 30, minSecondsPerBoss: 45, agreeDurationSec: 30, agreeEndSec: 300, agreePlayers: 0.6 } as const;

export const seasonOf = (date: Date) => `${date.getUTCFullYear()}-Q${Math.floor(date.getUTCMonth() / 3) + 1}`;
export const runKeyOf = (run: { instanceId: number; id: string; gameEdition?: string | undefined }) => `${gameEditionOf(run) === "forever" ? "" : `${gameEditionOf(run)}:`}${run.instanceId}:${run.id}`;
const key = (name: string) => name.trim().toLowerCase();

export interface PublicCheck { ok: boolean; reason?: string }

/**
 * (9.3.0) The character of a personal upload that was in this run: the main one first, then the account's other saved
 * characters (an alt's run is not refused because another alt logged in last). null: no character is claimed (a guild
 * upload); undefined: none of the claimed characters was in the run.
 */
export function ownCharacterIn(run: DungeonRunInput, main: string | null, others: readonly string[] = []): string | null | undefined {
  const edition = gameEditionOf(run);
  const claimed = [main, ...others].filter((name): name is string => !!name);
  if (!claimed.length) return null;
  return claimed.find((name) => run.players.some((player) => characterKey(player.character, player.realm, edition) === characterKey(name, "", edition)));
}

const SAME_PULL_SEC = 10;
/**
 * One kill per boss: the client can report a boss twice within seconds, once as its own encounter and once from the combat log, or under
 * two ids of the same boss. Two different bosses stay two kills, whatever the time between them.
 */
function distinctKills<K extends { id: number; kind?: "npc" | undefined; name?: string | undefined; at?: number | undefined }>(instanceId: number, kills: readonly K[]): K[] {
  const bosses = routesOfInstance(instanceId).flatMap((route) => route.bosses);
  const same = (a: K, b: K) => a.kind === b.kind && a.id === b.id || !!a.name && !!b.name && key(a.name) === key(b.name) || bosses.some((boss) => isBoss(boss, a) && isBoss(boss, b));
  return kills.filter((kill, index) => !kills.slice(0, index).some((earlier) => same(earlier, kill)
    && (kill.at === undefined || earlier.at === undefined || Math.abs(kill.at - earlier.at) <= SAME_PULL_SEC)));
}

export function checkPublicRun(run: DungeonRunInput, uploaderCharacter: string | null, now = new Date()): PublicCheck {
  const base = validateRun(run, now);
  if (!base.ok) return base;
  if (run.state !== "COMPLETED") return { ok: false, reason: "not completed" };
  const started = run.startedAt!;
  const ended = run.endedAt!;
  if (ended < Math.floor(now.getTime() / 1000) - PUBLIC_LIMITS.maxAgeDays * 86_400) return { ok: false, reason: `older than ${PUBLIC_LIMITS.maxAgeDays} days` };
  if (uploaderCharacter && !run.players.some((player) => characterKey(player.character, player.realm, gameEditionOf(run)) === characterKey(uploaderCharacter, "", gameEditionOf(run)))) return { ok: false, reason: "your character was not in this run" };
  const kills = distinctKills(run.instanceId, (run.encounters ?? []).filter((encounter) => encounter.success));
  if (kills.length && ended - started < kills.length * PUBLIC_LIMITS.minSecondsPerBoss) return { ok: false, reason: "impossible time for the bosses killed" };
  for (const kill of kills) {
    if (kill.at !== undefined && (kill.at < started - 5 || kill.at > ended + 5)) return { ok: false, reason: "a boss kill falls outside the run" };
  }
  const times = kills.flatMap((kill) => (kill.at === undefined ? [] : [kill.at])).sort((a, b) => a - b);
  // Two bosses may die in one pull (Dreamscythe and Weaver, Nekrum and Sezz'ziz): that hid 27 good runs of one server from the boards
  // (28 December 2026). Three within ten seconds is no pull a party makes; the time per boss above still holds for two.
  for (let index = 2; index < times.length; index++) {
    if (times[index]! - times[index - 2]! < SAME_PULL_SEC) return { ok: false, reason: "impossible time between two bosses" };
  }
  return { ok: true };
}

export interface RunSummary {
  gameEdition: string;
  challenge?: ChallengeEvidence;
  runKey: string; runRef: string; instanceId: number; dungeonName: string; difficultyId: number; startedAt: Date; endedAt: Date; durationSec: number;
  deaths: number | null; maxLevel: number | null; bracket: string | null; season: string; routeKey: string | null;
  evidenceVersion: 1 | 2; integrity?: Prisma.InputJsonValue; evidenceReceivedAt?: Date;
  completedBy: string | null; encounters: { id: number; kind?: "npc"; name?: string; success: true; at?: number; startedAt?: number; source?: "native" | "combat-log" | "peer" }[];
  players: { character: string; displayName?: string | null; realm: string; className: string | null; role: string | null; level: number | null; minLevel: number | null; presentSec: number; deaths: number | null; /** The in-game guild the uploader's client showed for this player (unverified display text, 9.3); null when none. */ guild?: string | null; /** The faction the uploader's client reported (9.3.6); absent when unknown. */ faction?: string | null }[];
}

export function summarize(run: DungeonRunInput, receivedAt = new Date()): RunSummary {
  const levels = run.players.flatMap((player) => (player.level ? [player.level] : []));
  const maxLevel = levels.length ? Math.max(...levels) : null;
  const deaths = run.players.some((player) => typeof player.deaths === "number") ? run.players.reduce((sum, player) => sum + (player.deaths ?? 0), 0) : null;
  const endedAt = new Date(run.endedAt! * 1000);
  return {
    gameEdition: gameEditionOf(run), runKey: runKeyOf(run), runRef: run.id, instanceId: run.instanceId, dungeonName: run.name, difficultyId: run.difficultyId,
    startedAt: new Date(run.startedAt! * 1000), endedAt, durationSec: run.endedAt! - run.startedAt!, deaths, maxLevel,
    bracket: maxLevel ? bracketForLevel(DEFAULT_DUNGEON_BRACKETS, maxLevel)?.key ?? null : null, season: seasonOf(endedAt), routeKey: publicRouteKey(run.instanceId, run.encounters ?? []),
    // The same completion field the guild import stores; only boss kills are kept.
    evidenceVersion: run.integrity ? 2 : 1, evidenceReceivedAt: receivedAt, completedBy: run.completedBy ?? run.endReason ?? null,
    ...(run.integrity ? { integrity: { run: run.integrity, players: run.players.map(p => ({ character: p.character, realm: p.realm === "-" ? "" : p.realm, observation: p.integrity ?? null })) } } : {}),
    ...(run.challenge ? { challenge: run.challenge } : {}),
    encounters: (run.encounters ?? []).filter((e) => e.success).map((e) => ({ id: e.id, ...(e.kind ? { kind: e.kind } : {}), ...(e.name ? { name: e.name } : {}), success: true as const,
      ...(e.source ? { source: e.source } : {}),
      ...(e.at !== undefined ? { at: e.at } : {}), ...(e.startedAt !== undefined ? { startedAt: e.startedAt } : {}) })),
    players: run.players.map((player) => ({ character: player.character, realm: player.realm === "-" ? "" : player.realm, className: player.class ?? null, role: dungeonRole(player.role),
      ...(player.displayName ? { displayName: player.displayName } : {}),
      level: player.level ?? null, minLevel: player.minLevel ?? null, presentSec: player.presentSec, deaths: player.deaths ?? null,
      ...(player.guild ? { guild: player.guild } : {}), ...(player.faction ? { faction: player.faction } : {}) }))
  };
}

export type RunEvidence = Pick<RunSummary, "instanceId" | "difficultyId" | "routeKey" | "durationSec" | "startedAt" | "endedAt" | "completedBy" | "encounters"> & {
  challenge?: ChallengeEvidence;
  evidenceVersion: number;
  integrity?: unknown;
  players: (Omit<RunSummary["players"][number], "presentSec"> & { presentSec: number | null })[];
};
const playerKey = (player: { character: string; realm: string }) => `${key(player.character)}@${key(player.realm)}`;
/**
 * The same player in two reports of one run. WoW Forever has one realm that clients spell differently ("Forever", "WoW Forever", an empty
 * name), so the realm only tells two players apart when both names say a different one (realm-check.ts). Compared as written, a carried
 * copy and the guild's copy of the same clear had nobody in common and the run left the boards (27 December 2026: Scholomance in 22:17).
 */
const samePlayer = (a: { character: string; realm: string }, b: { character: string; realm: string }) => key(a.character) === key(b.character) && sameRealm(a.realm, b.realm);
// One boss per id; old Classic NPC-death kills (kind "npc") keep their own namespace.
const encounterKey = (e: { id: number; kind?: "npc" }) => `${e.kind ?? "encounter"}:${e.id}`;
const containsKills = (a: RunEvidence, b: RunEvidence) => b.encounters.every(kill => a.encounters.some(other => encounterKey(other) === encounterKey(kill)));
function observationOf(summary: RunEvidence, edition: string) {
  const data = summary.integrity as { run?: unknown; players?: { character:string;realm:string;observation?:unknown }[] } | null;
  return observationReport(data?.run, summary.players.map(p=>({...p,integrity:data?.players?.find(q=>samePlayer(q,p))?.observation})),
    summary.startedAt.getTime()/1000, summary.endedAt.getTime()/1000, edition);
}

/** Derived participation retains reports and never invents an individual observer's view. */
/** One player seen in several reports: later reports win, but a field they lack keeps the earlier value; deaths take the highest count. */
export function mergePlayerReports(previous: RunSummary["players"][number] | undefined, next: RunSummary["players"][number]): RunSummary["players"][number] {
  if (!previous) return next;
  const pick = <K extends "guild" | "faction" | "displayName" | "className" | "role" | "level" | "minLevel">(key: K) => (next[key] ?? previous[key]);
  const deaths = next.deaths === null || next.deaths === undefined ? (previous.deaths ?? null) : previous.deaths === null || previous.deaths === undefined ? next.deaths : Math.max(previous.deaths, next.deaths);
  const out = { ...previous, ...next, className: pick("className") ?? null, role: pick("role") ?? null, level: pick("level") ?? null, minLevel: pick("minLevel") ?? null, deaths } as RunSummary["players"][number];
  for (const key of ["guild", "faction", "displayName"] as const) { const value = pick(key); if (value) (out as Record<string, unknown>)[key] = value; }
  return out;
}
export function reconcileSummaries(reports: RunSummary[]): RunSummary | null {
  const unique = new Map<string,RunSummary>();
  for (const report of reports) {
    const {evidenceReceivedAt,...facts}=report, id=JSON.stringify(facts), previous=unique.get(id);
    if (!previous || evidenceReceivedAt && (!previous.evidenceReceivedAt || evidenceReceivedAt < previous.evidenceReceivedAt)) unique.set(id,report);
  }
  if (!unique.size || unique.size > 40) return null;
  const all = [...unique.values()];
  // Legacy reports remain raw history and constrain shared facts, but cannot
  // poison a later source-identified observation or supply invented intervals.
  const sorted = all.filter(r=>observationOf(r,r.gameEdition)).sort((a,b)=>a.startedAt.getTime()-b.startedAt.getTime() || JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if (!sorted.length) return null;
  const first = sorted[0]!, observations = sorted.map(r=>observationOf(r,r.gameEdition));
  if (all.some(r=>r.gameEdition!==first.gameEdition || r.runKey!==first.runKey || !agrees(first,r))) return null;
  const from = Math.min(...sorted.map(r=>r.startedAt.getTime()/1000)), to = Math.max(...sorted.map(r=>r.endedAt.getTime()/1000));
  if (sorted.some(r=>Math.abs(r.startedAt.getTime()/1000-from)>30 || Math.abs(r.endedAt.getTime()/1000-to)>30)) return null;
  // An earlier peer clock or incomplete report must not replace a qualifying
  // observer's start provenance. Keep the selected original source intact.
  const base = sorted.find(r=>!integrityStartReason((r.integrity as {run?:unknown}|undefined)?.run,new Date(from*1000),to-from)) ?? first;
  // Every report of a player contributes: a guildmate's relayed copy has no guild, faction, display name or death count, and must not
  // erase what the recorder's own report carried (the last report used to win the whole row).
  const players = [...sorted.flatMap(r=>r.players).reduce((map,p)=>{const known=[...map].find(([,old])=>samePlayer(old,p)), id=known?.[0]??playerKey(p);
    // One player keeps one spelling of the realm: the first report's, when it has one.
    map.set(id,known ? {...mergePlayerReports(known[1],p),realm:known[1].realm||p.realm} : p);return map;},new Map<string,RunSummary["players"][number]>()).values()].sort((a,b)=>playerKey(a).localeCompare(playerKey(b)));
  const participant = players.map(p=>({character:p.character,realm:p.realm,observation:reconcileParticipation(observations.filter(o=>o!==null),p,from,to,base.gameEdition)}));
  const encounters = [...new Map(sorted.flatMap(r=>r.encounters).sort((a,b)=>Number(a.source==="native")-Number(b.source==="native") || (a.at??0)-(b.at??0)).map(e=>[`${e.kind??"encounter"}:${e.id}`,e])).values()];
  const data = base.integrity as {run: Prisma.InputJsonValue};
  return {...base,startedAt:new Date(from*1000),endedAt:new Date(to*1000),durationSec:to-from,encounters,
    players:players.map(p=>({...p,presentSec:participant.find(q=>samePlayer(q,p))?.observation?.knownSec ?? 0})),
    integrity:{run:data.run,players:participant as unknown as Prisma.InputJsonValue,
      observers:[...new Set(observations.map(o=>o!.observer.toLowerCase()))].sort(),coverage:"catalog-checkpoints",freshness:"unknown"}};
}
function savedSummary(value: unknown): RunSummary | null {
  if (!value || typeof value !== "object") return null;
  const {previousRevisions,canonicalEligible,admittedAt,...data} = value as RunSummary & {previousRevisions?:unknown;canonicalEligible?:unknown;admittedAt?:unknown};
  void previousRevisions;void canonicalEligible;void admittedAt;
  if (!Array.isArray(data.players) || !Array.isArray(data.encounters) || typeof data.gameEdition !== "string") return null;
  const result = {...data,startedAt:new Date(data.startedAt),endedAt:new Date(data.endedAt),
    ...(data.evidenceReceivedAt ? {evidenceReceivedAt:new Date(data.evidenceReceivedAt)} : {})};
  return Number.isFinite(result.startedAt.getTime()) && Number.isFinite(result.endedAt.getTime()) && observationOf(result,result.gameEdition) ? result : null;
}

/** A bare map key ("229", stored before wings existed or while the wing was unknown) fits any wing key of the same map ("229:lower"). */
const sameMapRoute = (a: string, b: string) => a.split(":")[0] === b.split(":")[0] && (!a.includes(":") || !b.includes(":"));
// Incomplete observations can agree; conflicting known scoring facts cannot.
export function agrees(stored: RunEvidence, incoming: RunSummary): boolean {
  // Integrity is local observation, not a shared scoring fact. A distant party
  // member, reload, or unknown API result must not dispute an otherwise matching
  // clear. Keep each report separately; never add overlapping observer seconds.
  if (!challengesAgree(stored.challenge, incoming.challenge)) return false;
  const oldObservation = observationOf(stored,incoming.gameEdition), newObservation = observationOf(incoming,incoming.gameEdition);
  const observed = !!oldObservation && !!newObservation;
  if (stored.instanceId !== incoming.instanceId || !sameDifficulty(stored.difficultyId, incoming.difficultyId)) return false;
  if (stored.routeKey && incoming.routeKey && stored.routeKey !== incoming.routeKey && !sameMapRoute(stored.routeKey, incoming.routeKey)) return false;
  if (Math.abs(stored.durationSec - incoming.durationSec) > PUBLIC_LIMITS.agreeDurationSec) return false;
  if (Math.abs(stored.endedAt.getTime() - incoming.endedAt.getTime()) > PUBLIC_LIMITS.agreeEndSec * 1000) return false;
  const mine = new Set(stored.players.map(playerKey));
  const shared = incoming.players.filter((player) => stored.players.some((old) => samePlayer(old, player))).length;
  if (shared / Math.max(mine.size, incoming.players.length, 1) < PUBLIC_LIMITS.agreePlayers) return false;
  for (const player of incoming.players) {
    const old = stored.players.find(p => samePlayer(p, player));
    if (!old) continue;
    const roleCanDiffer = observed && (oldObservation.observer.toLowerCase() !== newObservation.observer.toLowerCase()
      || readPlayerIntegrity(oldObservation.players.find(p=>samePlayer(p,player))?.integrity)?.mixedRole
      || readPlayerIntegrity(newObservation.players.find(p=>samePlayer(p,player))?.integrity)?.mixedRole);
    if (!roleCanDiffer && dungeonRole(old.role) && dungeonRole(player.role) && dungeonRole(old.role) !== dungeonRole(player.role)) return false;
    for (const field of ["level", "minLevel"] as const) {
      if (old[field] !== null && player[field] !== null && old[field] !== player[field]) return false;
    }
    if (!oldObservation && !newObservation && old.presentSec !== null && (Math.abs(old.presentSec - player.presentSec) > PUBLIC_LIMITS.agreeDurationSec
      || (old.presentSec >= 0.8 * stored.durationSec) !== (player.presentSec >= 0.8 * incoming.durationSec))) return false;
  }
  if (!observed && !containsKills(stored, incoming) && !containsKills(incoming, stored)) return false;
  for (const kill of incoming.encounters) {
    const old = stored.encounters.find(e => encounterKey(e) === encounterKey(kill));
    if (old?.at !== undefined && kill.at !== undefined && Math.abs(old.at - kill.at) > PUBLIC_LIMITS.agreeDurationSec) return false;
  }
  if (stored.completedBy && incoming.completedBy && stored.completedBy !== incoming.completedBy
    && stored.completedBy !== "final boss" && incoming.completedBy !== "final boss") return false;
  return true;
}

/** Replace a whole observation only with strictly better, compatible evidence; never splice reports. */
export function evidenceUpgrade(stored: RunEvidence, incoming: RunSummary): boolean {
  if (!agrees(stored, incoming) || stored.durationSec !== incoming.durationSec
    || stored.startedAt.getTime() !== incoming.startedAt.getTime() || stored.endedAt.getTime() !== incoming.endedAt.getTime()
    || stored.players.length !== incoming.players.length || !containsKills(incoming, stored)) return false;
  if (stored.players.some(old => !incoming.players.some(p => samePlayer(p, old)
    && (old.level === null || p.level === old.level) && (old.minLevel === null || p.minLevel === old.minLevel)
    && (!dungeonRole(old.role) || dungeonRole(p.role) === dungeonRole(old.role)) && (old.presentSec === null || p.presentSec === old.presentSec)))) return false;
  if (incoming.completedBy !== "final boss" && incoming.completedBy !== "challenge objectives") return false;
  if (stored.challenge && !incoming.challenge) return false;
  // Kill times/start times are retained evidence too. A longer checklist must not
  // silently discard the observed clocks used by public checks and boss records.
  if (stored.encounters.some(old => !incoming.encounters.some(e => e.id === old.id && e.kind === old.kind
    && (old.at === undefined || e.at === old.at) && (old.startedAt === undefined || e.startedAt === old.startedAt)))) return false;
  const richerPlayers = stored.players.some(old => incoming.players.some(p => samePlayer(p, old)
    && (["level", "minLevel", "role", "presentSec"] as const).some(field => old[field] === null && p[field] !== null)));
  const richerKills = stored.encounters.some(old => incoming.encounters.some(e => e.id === old.id && e.kind === old.kind
    && (old.at === undefined && e.at !== undefined || old.startedAt === undefined && e.startedAt !== undefined)));
  return !observationOf(stored,incoming.gameEdition) && !!observationOf(incoming,incoming.gameEdition)
    || stored.evidenceVersion < incoming.evidenceVersion || stored.completedBy !== incoming.completedBy || !stored.challenge && !!incoming.challenge
    || incoming.encounters.length > stored.encounters.length || richerPlayers || richerKills;
}

/** reporters: every character (lowercase) whose report an upload of this run carried. */
export interface StoredRun extends RunEvidence { id: string; status: string; uploaders: string[]; reporters: string[]; runKey?: string }
export interface Uploader { key: string; reporters: string[] }

export interface PublicRunStore {
  supportsEvidenceRevisions?: boolean;
  findRun(runKey: string): Promise<StoredRun | null>;
  /** (9.3.3) Runs of the same instance that started within `windowSec` of `startedAt` (another recorder's copy of the same real run). Optional: a store without it finds none. */
  findRunsNear?(gameEdition: string, instanceId: number, startedAt: Date, windowSec: number): Promise<StoredRun[]>;
  createRun(summary: RunSummary, uploader: Uploader, source: "personal" | "guild"): Promise<void | {historyOnly:boolean}>;
  /** Rechecks agreement and reporter independence atomically against the latest stored evidence. */
  addUpload(runId: string, uploader: Uploader, summary: RunSummary): Promise<{ agree: boolean; duplicate: boolean; historyOnly?: boolean }>;
  uploadsSince(uploaderKey: string, since: Date): Promise<number>;
  /** The run ids this uploader's runs are stored under, for the addon's "synced" marks. */
  storedRefs(uploaderKey: string, gameEdition?: string, limit?: number): Promise<string[]>;
  /** (9.3.1) Removes a run that only relayed copies created (every uploader key starts with "relay:"), so a first-hand report can replace it. */
  discardRelayRun?(runId: string): Promise<boolean>;
  /** (9.3.3) A copy of a run (with its players and uploads) taken before it is discarded, so it can be put back if its replacement is not placed. */
  relayRunBackup?(runId: string): Promise<unknown>;
  /** (9.3.3) Puts back a run saved with `relayRunBackup` (nothing happens when a run with that key exists again). */
  restoreRelayRun?(backup: unknown): Promise<void>;
}

export interface IngestResult { accepted: string[]; confirmed: string[]; duplicates: string[]; historyOnly: string[]; rejected: { id: string; reason: string; /** (9.4) Which check failed, for the journal only (paths and codes, no values). */ check?: string }[]; acceptedRunRefs: string[]; /** (9.4) Refs of THIS upload the bot already held (repeats, confirmations, history only): the companion never sends them again. */ knownRunRefs: string[] }
export class PublicUploadError extends Error { constructor(message: string, readonly status: number) { super(message); } }

export async function ingestPublicRuns(store: PublicRunStore, input: { uploaderKey: string; character: string | null; /** The account's other saved characters (9.3.0). */ characters?: string[]; gameEdition?: string; source: "personal" | "guild"; /** Runs a companion carried for other players (9.3.1): they never dispute a first-hand run. */ relayed?: boolean; runs: unknown }, now = new Date()): Promise<IngestResult> {
  const cutoff = dungeonResetCutoff();
  if (!Array.isArray(input.runs)) throw new PublicUploadError("runs must be a list", 400);
  if (input.runs.length > PUBLIC_LIMITS.runsPerUpload) throw new PublicUploadError(`Send at most ${PUBLIC_LIMITS.runsPerUpload} runs at once.`, 413);
  if (input.source === "personal" && await store.uploadsSince(input.uploaderKey, new Date(now.getTime() - 3_600_000)) >= PUBLIC_LIMITS.runsPerHour) {
    throw new PublicUploadError("Too many runs sent in the last hour. Try again later.", 429);
  }
  const result: IngestResult = { accepted: [], confirmed: [], duplicates: [], historyOnly: [], rejected: [], acceptedRunRefs: [], knownRunRefs: [] };
  const seen = new Set<string>();
  for (const raw of input.runs) {
    const parsed = dungeonRunSchema.safeParse(raw);
    const id = typeof (raw as { id?: unknown })?.id === "string" ? String((raw as { id: string }).id).slice(0, 100) : "?";
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      result.rejected.push({ id, reason: "not a valid run", check: issue ? `${issue.path.map((part) => typeof part === "number" ? "[]" : String(part)).join(".").replace(/\.\[\]/g, "[]") || "-"}: ${issue.code}${parsed.error.issues.length > 1 ? ` (+${parsed.error.issues.length - 1})` : ""}` : "unreadable" });
      continue;
    }
    const run = parsed.data;
    try {
      const edition = gameEditionOf(run);
      if (input.gameEdition !== undefined && input.gameEdition !== edition) throw new Error("The run and uploader use different WoW editions.");
    } catch (error) {
      result.rejected.push({ id, reason: error instanceof Error ? error.message : "Invalid WoW edition" });
      continue;
    }
    if (predatesDungeonReset(run, cutoff)) { result.rejected.push({ id: run.id, reason: "run predates the owner's dungeon history reset" }); continue; }
    // Unfinished runs are simply not public; they are not an error.
    if (run.state !== "COMPLETED") continue;
    const own = ownCharacterIn(run, input.character, input.characters);
    const check = checkPublicRun(run, own === undefined ? input.character : own, now);
    if (!check.ok) { result.rejected.push({ id: run.id, reason: check.reason! }); continue; }
    const summary = summarize(run, now);
    const seenKey=store.supportsEvidenceRevisions ? JSON.stringify(evidenceFacts(summary)) : summary.runKey;
    if (seen.has(seenKey)) continue;
    seen.add(seenKey);
    // A personal upload is its character's report; a guild's copy carries its reporters' and recorder's.
    const observer = observationOf(summary, summary.gameEdition)?.observer;
    // A relayed copy (a companion carrying the run for others) records no reporter: it never counts as a confirmation.
    const reporters = input.relayed ? [] : [...new Set((observer ? [observer] : (own ?? input.character) ? [(own ?? input.character)!] : [...run.reporterNames ?? [], ...run.recorder ? [run.recorder] : []]).map(key))];
    const uploader = { key: input.uploaderKey, reporters };
    let stored = await store.findRun(summary.runKey);
    if (!stored) {
      try {
        const created=await store.createRun(summary, uploader, input.source);
        if(created?.historyOnly) result.historyOnly.push(run.id); else result.accepted.push(run.id);
        continue;
      } catch (error) {
        // Two companions can both observe "not found" before the first insert.
        // The unique key chooses the winner; the other report still needs the
        // same atomic agreement/deduplication path as every later upload.
        if (!error || typeof error !== "object" || !("code" in error) || error.code !== "P2002") throw error;
        stored = await store.findRun(summary.runKey);
        if (!stored) throw error;
      }
    }
    if (input.relayed && !agrees(stored, summary)) { result.rejected.push({ id: run.id, reason: "other party members sent a different result; the run is held for review" }); continue; }
    if (!input.relayed && !agrees(stored, summary) && stored.uploaders.length > 0 && stored.uploaders.every((uploader) => uploader.startsWith("relay:")) && store.discardRelayRun && await store.discardRelayRun(stored.id)) {
      // The first-hand report of a player in the run wins over a run that only relayed copies made.
      try { await store.createRun(summary, uploader, input.source); result.accepted.push(run.id); continue; }
      catch (error) { if (!error || typeof error !== "object" || !("code" in error) || error.code !== "P2002") throw error; stored = await store.findRun(summary.runKey); if (!stored) throw error; }
    }
    if (stored.uploaders.includes(input.uploaderKey) && !store.supportsEvidenceRevisions) { result.duplicates.push(run.id); continue; }
    const { agree, duplicate, historyOnly } = await store.addUpload(stored.id, uploader, summary);
    if (duplicate) result.duplicates.push(run.id);
    else if (historyOnly) result.historyOnly.push(run.id);
    else if (agree) result.confirmed.push(run.id);
    else result.rejected.push({ id: run.id, reason: "other party members sent a different result; the run is held for review" });
  }
  result.knownRunRefs = [...new Set([...result.duplicates, ...result.confirmed, ...result.historyOnly])].slice(0, PUBLIC_LIMITS.runsPerUpload);
  result.acceptedRunRefs = (await store.storedRefs(input.uploaderKey, input.gameEdition ?? "forever")).slice(0, 500);
  return result;
}

/**
 * (9.3.3) Another recorder's copy of the same real run: a stored run of the same instance, the same set of players and a start within a few minutes.
 * Every addon names the runs it records after its own recorder, so two addons in one party make two run ids for one run; the second is a
 * confirmation, not another run. Compared by character name (the realm is not part of a Forever character's identity).
 */
export async function findSameRun(store: PublicRunStore, summary: RunSummary, windowSec = 300): Promise<StoredRun | null> {
  if (!store.findRunsNear) return null;
  const names = (players: { character: string }[]) => [...new Set(players.map((player) => key(player.character)))].sort().join("|");
  const wanted = names(summary.players);
  const near = await store.findRunsNear(summary.gameEdition, summary.instanceId, summary.startedAt, windowSec);
  return near.find((row) => row.runKey !== summary.runKey && names(row.players) === wanted) ?? null;
}

/**
 * (9.3.3) Do two statements of one run say the same thing? The usual agreement (duration, end, players, route) and the same bosses killed and the
 * same completion method. A near-match that fails this is not a confirmation.
 */
export function sameDetails(stored: StoredRun, summary: RunSummary): boolean {
  if (!agrees(stored, summary)) return false;
  const bosses = (list: { id: number; kind?: "npc"; success?: boolean }[]) => list.filter((boss) => boss.success !== false).map(encounterKey).sort().join("|");
  if (bosses(stored.encounters as never) !== bosses(summary.encounters as never)) return false;
  return !stored.completedBy || !summary.completedBy || stored.completedBy === summary.completedBy;
}

/**
 * Every timely statement of a run that one stored upload holds, its earlier revisions included, or null when one cannot be read. Read-only:
 * the realm repair (public-run-repair.ts) asks `agrees` about them again.
 */
export function uploadStatements(evidence: unknown): RunSummary[] | null {
  const out: RunSummary[] = [];
  for (const value of [...revisionsOf(evidence), evidence]) {
    const data = value as (Partial<RunSummary> & { canonicalEligible?: unknown }) | null;
    if (!data || typeof data !== "object" || !Array.isArray(data.players) || !Array.isArray(data.encounters) || typeof data.gameEdition !== "string" || !data.startedAt || !data.endedAt) return null;
    if (data.canonicalEligible === false) continue;
    const startedAt = new Date(data.startedAt), endedAt = new Date(data.endedAt);
    if (!Number.isFinite(startedAt.getTime()) || !Number.isFinite(endedAt.getTime())) return null;
    out.push({ ...data, startedAt, endedAt } as RunSummary);
  }
  return out;
}

/** Calendar cutoff uses the stored run's edition/end, never the late reporter's. */
export function publicEvidenceFinalized(rows: { startsAt: Date; rules: unknown }[], endedAt: Date, receivedAt: Date): boolean {
  const sorted = [...rows].sort((a,b)=>a.startsAt.getTime()-b.startsAt.getTime());
  const index = sorted.findIndex((row,i)=>row.startsAt <= endedAt && (!sorted[i+1] || endedAt < sorted[i+1]!.startsAt));
  const row = sorted[index], next = sorted[index+1];
  return !!row && !!next && currentIntegrityPolicy(readRuleSnapshot(row.rules)?.rules)
    && receivedAt.getTime() >= next.startsAt.getTime() + UPLOAD_GRACE_MS;
}
const uploadEvidence = (summary: RunSummary): Prisma.InputJsonValue => JSON.parse(JSON.stringify(summary)) as Prisma.InputJsonValue;
function evidenceFacts(value: unknown): unknown {
  if (!value || typeof value!=="object") return value;
  const data=JSON.parse(JSON.stringify(value)) as Record<string,unknown>;
  delete data["evidenceReceivedAt"];delete data["previousRevisions"];delete data["canonicalEligible"];delete data["admittedAt"];
  return data;
}
function revisionsOf(value: unknown): unknown[] {
  const data=value as {previousRevisions?:unknown[]} | null;
  return Array.isArray(data?.previousRevisions) ? data.previousRevisions : [];
}
function rawRevision(value: unknown): unknown {
  if (!value || typeof value!=="object") return value;
  const data=JSON.parse(JSON.stringify(value)) as Record<string,unknown>;
  delete data["previousRevisions"];return data;
}

// An upload transaction takes two advisory locks and reads the run, its uploads and the season calendar before it writes, and the 1 GB server
// can be slow under load. Prisma's 5 s default timed out (P2028, saved error V2HP78CX); the agreement checks must stay inside the locks, so the
// budget is raised instead of moving reads out (the same budget as the other lock-protected upload transactions).
export const PUBLIC_RUN_TX = { timeout: 60_000, maxWait: 15_000 } as const;
export function prismaPublicRunStore(database: PrismaClient, clock:()=>Date=()=>new Date()): PublicRunStore {
  const select = { id: true, runKey: true, status: true, gameEdition: true, instanceId: true, difficultyId: true, routeKey: true, durationSec: true, startedAt: true, endedAt: true,
    evidenceVersion: true, integrity: true, completedBy: true, encounters: true, challenge: true, players: true, uploads: { select: { uploaderKey: true, reporters: true, evidence: true, historyOnly: true } } } as const;
  function storedRow(row: Prisma.PublicRunGetPayload<{ select: typeof select }>): StoredRun {
    const { challenge, ...rest } = row;
    const evidence = readChallenge(challenge);
    return { ...rest, ...(evidence ? { challenge: evidence } : {}), encounters: Array.isArray(row.encounters) ? row.encounters as RunSummary["encounters"] : [],
      uploaders: row.uploads.map(u => u.uploaderKey), reporters: [...new Set(row.uploads.flatMap(u => u.reporters))] };
  }
  return {
    supportsEvidenceRevisions:true,
    async findRun(runKey) {
      const row = await database.publicRun.findUnique({ where: { runKey }, select });
      return row ? storedRow(row) : null;
    },
    async findRunsNear(gameEdition, instanceId, startedAt, windowSec) {
      const rows = await database.publicRun.findMany({ where: { gameEdition, instanceId, startedAt: { gte: new Date(startedAt.getTime() - windowSec * 1000), lte: new Date(startedAt.getTime() + windowSec * 1000) } }, select, orderBy: { startedAt: "asc" }, take: 50 });
      return rows.map(storedRow);
    },
    async createRun(summary, uploader, source) {
      const { players, encounters, ...run } = summary;
      return database.$transaction(async tx=>{
      await lockDungeonCalendar(tx,false,gameEditionOf(summary));
      const windows=await tx.officialSeason.findMany({where:{gameEdition:summary.gameEdition},select:{startsAt:true,rules:true}});
      const admittedAt=new Date(Math.max(clock().getTime(),summary.evidenceReceivedAt?.getTime()??0));
      const historyOnly=publicEvidenceFinalized(windows,summary.endedAt,admittedAt);
      await tx.publicRun.create({ data: {
        ...run, encounters: encounters as Prisma.InputJsonValue, source, confirmations: 1,
        ...(historyOnly?{evidenceReceivedAt:admittedAt}:{}),
        players: { create: players.filter((player, index) => players.findIndex((other) => playerKey(other) === playerKey(player)) === index) },
        uploads: { create: { uploaderKey: uploader.key, reporters: uploader.reporters, durationSec: summary.durationSec, endedAt: summary.endedAt, historyOnly,
          evidence:{...uploadEvidence(summary) as Prisma.InputJsonObject,canonicalEligible:!historyOnly,admittedAt:admittedAt.toISOString()} } }
      } });
      return {historyOnly};
      }, PUBLIC_RUN_TX);
    },
    async addUpload(runId, uploader, summary) {
      return database.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`public-run:${runId}`}, 0))`;
        const row = await tx.publicRun.findUniqueOrThrow({ where: { id: runId }, select });
        const stored = storedRow(row);
        const previous=row.uploads.find(u=>u.uploaderKey===uploader.key);
        if (previous && [previous.evidence,...revisionsOf(previous.evidence)].some(e=>isDeepStrictEqual(evidenceFacts(e),evidenceFacts(summary)))) return { agree: true, duplicate: true };
        // A revision is the same uploader, never an additional confirmation.
        // Legacy retries keep their old immutable behavior unless strictly richer.
        if (previous && !observationOf(summary,summary.gameEdition) && !evidenceUpgrade(stored,summary)) return {agree:true,duplicate:true};
        const revisions=previous ? [...revisionsOf(previous.evidence),rawRevision(previous.evidence)] : [];
        if (revisions.length>=40) throw new PublicUploadError("Evidence revision limit reached; request a review of this run.",409);
        await lockDungeonCalendar(tx,false,gameEditionOf(row));
        const windows = await tx.officialSeason.findMany({ where: { gameEdition: row.gameEdition }, select: { startsAt: true, rules: true } });
        // Admission is checked after both locks. A request timestamp is not a
        // reservation: queued work cannot rewrite canonical evidence after grace.
        const admittedAt=new Date(Math.max(clock().getTime(),summary.evidenceReceivedAt?.getTime()??0));
        const historyOnly = publicEvidenceFinalized(windows, stored.endedAt, admittedAt);
        const agree = agrees(stored, summary);
        const confirm = !previous && agree && uploader.reporters.length > 0 && !uploader.reporters.some(name => stored.reporters.includes(name));
        const evidence={...uploadEvidence(summary) as Prisma.InputJsonObject,canonicalEligible:!historyOnly,admittedAt:admittedAt.toISOString(),...(previous?{previousRevisions:revisions as Prisma.InputJsonValue}: {})};
        if (previous) await tx.publicRunUpload.update({where:{runId_uploaderKey:{runId,uploaderKey:uploader.key}},data:{
          evidence,reporters:[...new Set([...previous.reporters,...uploader.reporters])],durationSec:summary.durationSec,endedAt:summary.endedAt,
          // Row flag means no timely revision exists; each revision owns its
          // eligibility. A late successor never poisons its timely predecessor.
          historyOnly:previous.historyOnly && historyOnly}});
        else await tx.publicRunUpload.create({ data: { runId, uploaderKey: uploader.key, reporters: uploader.reporters, durationSec: summary.durationSec, endedAt: summary.endedAt,
          evidence, historyOnly } });
        // Preserve late reports for review without rewriting final canonical
        // evidence, confirmations, disputes, standings or awards.
        if (historyOnly) return { agree, duplicate: false, historyOnly: true };
        const window = [...windows].filter(w=>w.startsAt<=stored.endedAt).sort((a,b)=>b.startsAt.getTime()-a.startsAt.getTime())[0];
        const observedPolicy = currentIntegrityPolicy(readRuleSnapshot(window?.rules)?.rules);
        const merged = stored.status === "ACCEPTED" && agree && observedPolicy
          ? reconcileSummaries([...row.uploads.flatMap(u=>[...revisionsOf(u.evidence),u.evidence].filter(value=>{
            const revision=value as {canonicalEligible?:boolean;evidenceReceivedAt?:string}|null;
            if(revision?.canonicalEligible===false) return false;
            if(revision?.canonicalEligible===true) return true;
            // Compatibility with older saved revisions: receipt time can prove
            // the original was timely even if its old row flag was later poisoned.
            const received=new Date(revision?.evidenceReceivedAt??"");
            return Number.isFinite(received.getTime()) ? !publicEvidenceFinalized(windows,stored.endedAt,received) : !u.historyOnly;
          })).map(savedSummary).filter(r=>r!==null),summary]) : null;
        const promoted = merged ?? summary;
        const promote = !!merged || stored.status === "ACCEPTED" && evidenceUpgrade(stored, summary);
        await tx.publicRun.update({ where: { id: runId }, data: {
          // A voided run (an officer's or the owner's decision) stays voided whatever later uploads say.
          ...(!agree ? (stored.status === "VOIDED" ? {} : { status: "DISPUTED" }) : confirm ? { confirmations: { increment: 1 } } : {}),
          ...(promote ? { evidenceVersion: promoted.evidenceVersion, ...(promoted.integrity ? { integrity: promoted.integrity, evidenceReceivedAt: promoted.evidenceReceivedAt } : {}), completedBy: promoted.completedBy, encounters: promoted.encounters as Prisma.InputJsonValue,
            ...(promoted.challenge ? { challenge: promoted.challenge } : {}),
            ...(merged ? {startedAt:merged.startedAt,endedAt:merged.endedAt,durationSec:merged.durationSec} : {}),
            routeKey: promoted.routeKey, maxLevel: promoted.maxLevel, bracket: promoted.bracket,
            players: { deleteMany: {}, create: promoted.players } } : {})
        } });
        // A later report may name the player's guild where the stored row has none (the guild directory reads it); never overwrites.
        const spellings = (player: { character: string; realm: string }) => [...new Set([player.realm, ...stored.players.filter((old) => samePlayer(old, player)).map((old) => old.realm)])];
        for (const player of summary.players) if (player.guild) await tx.publicRunPlayer.updateMany({ where: { runId, character: player.character, realm: { in: spellings(player) }, guild: null }, data: { guild: player.guild } });
        // The same for the faction the client reported (9.3.6).
        for (const player of summary.players) if (player.faction) await tx.publicRunPlayer.updateMany({ where: { runId, character: player.character, realm: { in: spellings(player) }, faction: null }, data: { faction: player.faction } });
        return { agree, duplicate: false };
      }, PUBLIC_RUN_TX);
    },
    async relayRunBackup(runId) {
      return database.publicRun.findUnique({ where: { id: runId }, include: { players: true, uploads: true } });
    },
    async restoreRelayRun(backup) {
      const row = backup as Prisma.PublicRunGetPayload<{ include: { players: true; uploads: true } }> | null;
      if (!row) return;
      const { players, uploads, integrity, challenge, encounters, ...run } = row;
      const json = (value: Prisma.JsonValue | null) => value === null ? Prisma.DbNull : value as Prisma.InputJsonValue;
      try {
        await database.publicRun.create({ data: { ...run, integrity: json(integrity), challenge: json(challenge), encounters: json(encounters),
          players: { create: players.map(({ id: _id, runId: _runId, ...player }) => { void _id; void _runId; return player; }) },
          uploads: { create: uploads.map(({ id: _id, runId: _runId, evidence, ...upload }) => { void _id; void _runId; return { ...upload, evidence: json(evidence) }; }) } } });
      } catch (error) { if ((error as { code?: string } | null)?.code !== "P2002") throw error; }
    },
    async discardRelayRun(runId) {
      return database.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`public-run:${runId}`}, 0))`;
        const uploads = await tx.publicRunUpload.findMany({ where: { runId }, select: { uploaderKey: true } });
        if (!uploads.length || !uploads.every((upload) => upload.uploaderKey.startsWith("relay:"))) return false;
        // A voided relay run is never replaced by a fresh copy: that would bring it back on the boards.
        if ((await tx.publicRun.findUnique({ where: { id: runId }, select: { status: true } }))?.status === "VOIDED") return false;
        await tx.publicRun.delete({ where: { id: runId } });
        return true;
      }, PUBLIC_RUN_TX);
    },
    uploadsSince: (uploaderKey, since) => database.publicRunUpload.count({ where: { uploaderKey, createdAt: { gte: since } } }),
    async storedRefs(uploaderKey, gameEdition = "forever", limit = 500) {
      const rows = await database.publicRunUpload.findMany({ where: { uploaderKey, run: { gameEdition } }, orderBy: { createdAt: "desc" }, take: limit, select: { run: { select: { runRef: true } } } });
      return rows.map((row) => row.run.runRef);
    }
  };
}

// Sharing-enabled guilds (GuildSettings.publicDungeonRuns): their valid completed runs, as the bot
// already stored and checked them, go through the same public checks under "guild:<id>".
// A guild that fails is reported (`failed`) and tried again at the next pass; the others still publish.
const PUBLISH_PAGE = 200, PUBLISH_OLDER_PAGES = 5, PUBLISH_KNOWN = 5_000;
export async function publishGuildRuns(database: PrismaClient, store: PublicRunStore = prismaPublicRunStore(database), now = new Date(),
  failed: (error: unknown, guildId: string) => void = (error, guildId) => console.error(`Public dungeon runs failed (guild ${guildId})`, error)): Promise<number> {
  const guilds = await database.guildSettings.findMany({ where: { publicDungeonRuns: true, guild: { isTestServer: false } }, select: { guildId: true, publicDungeonRunsSince: true, guild: { select: { gameEdition: true } } } });
  let published = 0;
  for (const { guildId, publicDungeonRunsSince, guild } of guilds) try {
    const gameEdition = gameEditionOf(guild ?? {});
    const uploaderKey = `guild:${guildId}`;
    const season2Start = (await database.officialSeason.findFirst({ where: { gameEdition, number: { gte: 2 }, startsAt: { lte: now } }, orderBy: { startsAt: "asc" }, select: { startsAt: true } }))?.startsAt;
    const known = new Set(await store.storedRefs(uploaderKey, gameEdition, PUBLISH_KNOWN));
    const page = (skip: string[]) => database.dungeonRun.findMany({
      where: {
        guildId, valid: true, state: "COMPLETED", ...(skip.length ? { runRef: { notIn: skip } } : {}),
        // From Season 2 on, runs only anonymous companions vouch for (trust "device"/"witnessed") stay on the guild boards
        // (docs/plans/RUN_TRUST_2026-11-10.md). Season 1 publishes them like any run.
        // (13 November 2026) With one witness enough (SINGLE_WITNESS) every stored run publishes; the evidence rules still apply.
        ...(season2Start && !SINGLE_WITNESS ? { OR: [{ trust: null }, { endedAt: { lt: season2Start } }] } : {}),
        endedAt: { gte: new Date(now.getTime() - PUBLIC_LIMITS.maxAgeDays * 86_400_000) },
        ...(publicDungeonRunsSince ? { startedAt: { gte: publicDungeonRunsSince } } : {})
      },
      orderBy: { endedAt: "desc" }, take: PUBLISH_PAGE,
      include: { players: { include: { member: { select: { characters: { select: { name: true, displayName: true, realm: true } } } } } } }
    });
    // The newest runs first; behind a full page, the older ones that are not published yet (a run uploaded late, a guild that just
    // switched publishing on). Bounded per pass, and a run that is refused every time does not hold back the ones after it.
    const rows = await page([]);
    for (let older = 0, last = rows.length; last === PUBLISH_PAGE && older < PUBLISH_OLDER_PAGES; older++) {
      const next = await page([...new Set([...known, ...rows.map((row) => row.runRef)])]);
      rows.push(...next);
      last = next.length;
    }
    const runs: unknown[] = rows.filter((row) => (!known.has(row.runRef) || store.supportsEvidenceRevisions && readDungeonIntegrity((row.competitionData as {integrity?:unknown}|null)?.integrity)?.observer) && row.startedAt && row.endedAt).flatMap((row):unknown[] => {
      const reports=(row.competitionData as {observerReports?:unknown[]}|null)?.observerReports;
      // Publish originals, never relabel the derived multi-observer intervals as
      // the canonical start observer's own measurements.
      if (store.supportsEvidenceRevisions && Array.isArray(reports) && reports.length) return reports;
      const levels = new Map(((row.competitionData as { players?: { name: string; level: number | null; minLevel?: number | null }[] } | null)?.players ?? []).map((p) => [key(p.name), p]));
      return [{
        gameEdition, id: row.runRef, protocolVersion: row.protocolVersion, state: row.state, instanceId: row.instanceId, name: row.dungeonName, difficultyId: row.difficultyId,
        startedAt: Math.floor(row.startedAt!.getTime() / 1000), endedAt: Math.floor(row.endedAt!.getTime() / 1000), reporters: row.reporters,
        // completedBy may hold an older addon's end reason (up to 80 characters); uploads allow 40.
        ...(row.recorder ? { recorder: row.recorder } : {}), ...(row.completedBy ? { completedBy: row.completedBy.slice(0, 40) } : {}),
        ...(row.reporterNames.length ? { reporterNames: row.reporterNames.slice(0, 10) } : {}),
        encounters: (row.competitionData as { encounters?: unknown[] } | null)?.encounters ?? [],
        integrity: readDungeonIntegrity((row.competitionData as { integrity?: unknown } | null)?.integrity) ?? undefined,
        ...((row.competitionData as { challenge?: unknown } | null)?.challenge ? {
          challengeMode: true, challenge: (row.competitionData as { challenge: unknown }).challenge } : {}),
        players: row.players.map((player) => {
          const seen = levels.get(key(player.character));
          const linked = player.member?.characters.find(character => characterKey(character.name, character.realm, gameEdition) === characterKey(player.character, "", gameEdition));
          return {
            ...characterReference(player.character, linked?.realm ?? "-", gameEdition),
            ...(linked?.displayName ? { displayName: linked.displayName } : {}),
            ...(player.class ? { class: player.class } : {}), ...(player.role ? { role: player.role } : {}),
            ...(seen?.level ? { level: seen.level } : {}), ...(seen?.minLevel ? { minLevel: seen.minLevel } : {}),
            integrity: readPlayerIntegrity((seen as { integrity?: unknown } | undefined)?.integrity) ?? undefined,
            deaths: player.deaths, presentSec: player.presentSec, inGuild: player.inGuild, ...(player.guild ? { guild: player.guild } : {})
          };
        })
      }];
    });
    if (!runs.length) continue;
    for (let start = 0; start < runs.length; start += PUBLIC_LIMITS.runsPerUpload) {
      const result = await ingestPublicRuns(store, { uploaderKey, character: null, source: "guild", runs: runs.slice(start, start + PUBLIC_LIMITS.runsPerUpload) }, now);
      published += result.accepted.length + result.confirmed.length;
    }
  } catch (error) { failed(error, guildId); }
  return published;
}

export interface OwnCharacter { name: string; realm: string }

/** The query that finds an upload's own characters among the players of its accepted runs (any own character, never a party member). */
export function ownPlayersFilter(own: OwnCharacter[], forever: boolean) {
  return own.map((entry) => ({
    character: { equals: entry.name, mode: "insensitive" as const },
    ...(forever ? {} : { realm: { equals: entry.realm, mode: "insensitive" as const } })
  }));
}

/** The character a personal upload's score is shown for: the logged-in one when it was in an accepted run, else the first own character that was. */
export function pickScoreCharacter(players: { character: string; realm: string | null }[], main: OwnCharacter): OwnCharacter {
  const mine = players.find((player) => player.character.toLowerCase() === main.name.toLowerCase());
  const picked = mine ?? players[0];
  return picked?.realm ? { name: picked.character, realm: picked.realm } : main;
}
