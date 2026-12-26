import { competitionReason, ratingDungeonKey, ROUTE_WINGS, type LevelBand } from "./dungeon-rating.js";
import { nativeCompletionReason, resolveNovemberRoute, type NovemberRoute } from "./dungeon-november-rules.js";
import { bossTally } from "./dungeon-boss-scoring.js";
import { currentIntegrityPolicy, integrityPresence, integrityRuleWindowReason, integrityStartReason } from "./dungeon-integrity.js";

// Version 5 and 6 rules both freeze routes; only the routes matter here.
type RouteRules = { routes: NovemberRoute[]; evidencePolicy?: string; seasonWindow?: { from: string; to: string | null }; bossScoring?: { version: number } | undefined };

export interface ParticipationRun {
  instanceId: number;
  difficultyId: number;
  durationSec: number | null;
  completedBy: string | null;
  competitionData: unknown;
  startedAt?: Date | null;
  endedAt?: Date | null;
  createdAt?: Date | null;
  players: { character: string; memberId: string | null; presentSec: number }[];
}

export function participationDungeonKey(run: ParticipationRun, rules?: RouteRules): string {
  if (rules) return resolveNovemberRoute(run, rules).key;
  return ratingDungeonKey({ ...run, players: run.players.map(p => ({ ...p, member: null })) });
}

/**
 * Which record a run competes for. Under boss rule 3 (Season 3 on) a full clear and a run that skipped bosses each have their own record;
 * under every earlier rule there is one record for both. A run whose bosses cannot be counted is a full clear.
 */
export function recordLane(run: { instanceId: number; competitionData: unknown }, rules: { version?: number; bossScoring?: { version: number } | undefined } | null | undefined): "full" | "quick" {
  if (rules?.bossScoring?.version !== 3) return "full";
  const tally = bossTally(run.instanceId, (run.competitionData as { encounters?: unknown } | null)?.encounters);
  return tally && tally.killed < tally.total ? "quick" : "full";
}

export function participationRecordEligible(run: ParticipationRun, band: LevelBand | undefined, rules?: RouteRules): boolean {
  if (rules && currentIntegrityPolicy(rules) && (participationIntegrityReason(run, rules) || !run.players.some(p => p.memberId && integrityPresence(observation(run, p.character), run.durationSec ?? 0, run.startedAt ? run.startedAt.getTime()/1000 : undefined)))) return false;
  if (rules && resolveNovemberRoute(run, rules).reason) return false;
  return run.completedBy === "final boss" && !!run.durationSec && run.durationSec > 0
    && run.players.some(p => p.memberId && p.presentSec >= run.durationSec! * 0.5)
    && (rules !== undefined || !ROUTE_WINGS[Number(participationDungeonKey(run))])
    && competitionReason({ ...run, players: run.players.map(p => ({ ...p, member: null })) }, band) === undefined;
}

// Presence is observed for the whole run; a participant history is not a party-size check.
export function participationMode(run: ParticipationRun, character: string, band: LevelBand | undefined, rules?: RouteRules): "none" | "completion" | "helper" | "full" {
  if (rules && currentIntegrityPolicy(rules) && (participationIntegrityReason(run, rules) || !integrityPresence(observation(run, character), run.durationSec ?? 0, run.startedAt ? run.startedAt.getTime()/1000 : undefined))) return "none";
  // A completed final-boss run on a map the season has no route for (no target, no level band) is still a real
  // clear: it earns completion points, never records or bonuses. Any other route problem still earns nothing.
  if (rules && (run.completedBy !== "final boss" || resolveNovemberRoute(run, rules).reason && !unmappedMap(run, rules))) return "none";
  const player = run.players.find(p => p.character === character);
  if (!player || !run.durationSec || run.durationSec <= 0 || !Number.isFinite(player.presentSec) || player.presentSec < run.durationSec * 0.5) return "none";
  const levels = (run.competitionData as { players?: { name: string; level: number | null; minLevel: number | null }[] } | null)?.players;
  const level = Array.isArray(levels) ? levels.find(p => p.name === character)?.level : undefined;
  if (band && Number.isInteger(level) && level! > band.max) {
    const helping = run.players.some(p => p.memberId && p.presentSec >= run.durationSec! * 0.5 && levels?.some(l =>
      l.name === p.character && Number.isInteger(l.level) && Number.isInteger(l.minLevel)
      && l.minLevel! >= band.min && l.minLevel! <= l.level! && l.level! <= band.max));
    return helping ? "helper" : "none";
  }
  return participationRecordEligible(run, band, rules) ? "full" : "completion";
}

/** True when the season's rules contain no route at all for this run's map (so there is nothing to resolve or time). */
export function unmappedMap(run: Pick<ParticipationRun, "instanceId">, rules: RouteRules): boolean {
  return !rules.routes.some(route => route.instanceId === run.instanceId);
}

function observation(run: ParticipationRun, character: string): unknown {
  const players = (run.competitionData as { players?: { name?: string; integrity?: unknown }[] } | null)?.players;
  return Array.isArray(players) ? players.find(p => p.name === character)?.integrity : undefined;
}
export function participationIntegrityReason(run: ParticipationRun, rules: RouteRules): string | undefined {
  if (!currentIntegrityPolicy(rules)) return undefined;
  return integrityRuleWindowReason(run.startedAt, run.endedAt, run.createdAt, rules)
    ?? integrityStartReason((run.competitionData as { integrity?: unknown } | null)?.integrity, run.startedAt, run.durationSec ?? 0)
    ?? nativeCompletionReason(run, rules);
}
