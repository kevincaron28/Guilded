import { bossTally } from "./dungeon-boss-scoring.js";
import { currentIntegrityPolicy } from "./dungeon-integrity.js";
import type { BracketedRules, NovemberRules } from "./dungeon-november-rules.js";
import { participationRecordEligible, type ParticipationRun } from "./dungeon-participation.js";
import { bracketedVerdict, type LevelBand } from "./dungeon-rating.js";

// Which runs may hold a server's dungeon record in Discord (roadmap WS14, 26 December 2026). Discord asked something else than the site's
// recordRun (public-score.ts), so one guild had two records for a dungeon: Discord took a run the season holds for review (Scholomance in
// 21:34, under 40% of its 55:00 target) or that skipped bosses, and left out every run whose guildmates have no linked Discord account.
// This decides what is announced and listed as a record. Guild Points and badges keep their own rule (participationRecordEligible).

export interface GuildRecordRun extends ParticipationRun {
  /** Set when an officer approved a run the season's review hold kept unranked. */
  reviewedAt?: Date | null;
  players: (ParticipationRun["players"][number] & { /** In the guild in game, linked to a Discord member or not. */ inGuild?: boolean })[];
}

/** Every required boss is dead, or the bot cannot tell (no boss list, no kills recorded), as on the site. */
const wholeRun = (run: GuildRecordRun): boolean => {
  const tally = bossTally(run.instanceId, (run.competitionData as { encounters?: unknown } | null)?.encounters);
  return !tally || tally.killed >= tally.total;
};

/**
 * Whether a run's time may be a server's record: a guildmate (linked or not) was there for half of it, the season ranks it, and it killed
 * every required boss. Under boss rule 3 (Season 3 on) a run that skipped one qualifies too: it only competes with other quick runs (recordLane).
 */
export function guildRecordRun(run: GuildRecordRun, band: LevelBand | undefined, rules?: BracketedRules | NovemberRules): boolean {
  // Callers pass validated rules: this runs once per stored run, so it only reads the version.
  const bracketed = rules?.version === 6 ? rules as BracketedRules : undefined;
  if (bracketed?.bossScoring?.version !== 3 && !wholeRun(run)) return false;
  const ofGuild = { ...run, players: run.players.map((p) => ({ ...p, memberId: p.memberId ?? (p.inGuild ? "guild" : null) })) };
  if (!bracketed || currentIntegrityPolicy(bracketed)) return participationRecordEligible(ofGuild, band, rules);
  if (run.completedBy !== "final boss" || !run.durationSec || run.durationSec <= 0) return false;
  if (!ofGuild.players.some((p) => p.memberId && p.presentSec >= run.durationSec! * 0.5)) return false;
  const verdict = bracketedVerdict({ ...ofGuild, players: ofGuild.players.map((p) => ({ ...p, member: null })) }, bracketed);
  return !verdict.reason && !!verdict.targetSec;
}
