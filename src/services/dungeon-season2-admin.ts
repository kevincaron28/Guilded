import { EmbedBuilder } from "discord.js";
import type { PrismaClient } from "../generated/prisma/client.js";
import { formatDuration } from "./dungeon-rules.js";
import { observeSeason, type RouteObservation, type SeasonObservations } from "./dungeon-season-observations.js";
import type { ScoreRun } from "./public-score.js";
import { SEASON3_BANDS } from "./dungeon-endgame-routes.js";
import { scoreTimes } from "./dungeon-score-times.js";
import { AFTER_SEASON2_START, season2Proposal, seasonNameAt, TARGET_POLICY, type Season2Policy, type Season2Proposal } from "./dungeon-season2.js";
import { withIntegrityWindow } from "./dungeon-integrity.js";
import type { BracketedRules } from "./dungeon-november-rules.js";
import { configureNextSeasonRules, loadOfficialWindows, officialWindowAt, scheduleNextSeason, SeasonCalendarError, type OfficialWindow } from "./official-seasons.js";
import { prismaLeaderboardStore } from "./public-leaderboard.js";
import { publicRules } from "./public-score.js";
import { BRAND } from "../brand.js";

// Owner tools around the Season 2 proposal. Read-only except activateSeason2, which only the
// bot owner's /guilded-season season2-activate reaches.

export interface LoadedObservations { window: OfficialWindow; rules: BracketedRules; observations: SeasonObservations; /** The window's runs, for observing them under other routes. */ runs?: ScoreRun[] }

/** The running season's real runs (all guilds, every accepted public run once) summarised per route. Null before Season 1. */
export async function loadSeasonObservations(database: PrismaClient, now: Date): Promise<LoadedObservations | null> {
  const window = officialWindowAt(await loadOfficialWindows(database), now);
  if (!window) return null;
  const base = window.rules?.rules ?? { ...publicRules(), evidencePolicy: "current-v1" as const };
  const rules = withIntegrityWindow(base, window.start, window.end);
  const runs = await prismaLeaderboardStore(database).runs({ from: window.start, to: window.end });
  return { window, rules, observations: observeSeason(runs, rules, window.start, window.end), runs };
}

/**
 * Observations of the routes Season 2 adds (levels 45-60, Drowned City), read from the same runs under the proposed routes: the clears
 * Season 1 could not rate still give those routes a measured or blended target instead of a design guess. Season 1's own routes keep
 * their observations from Season 1's rules. `scoring` is the next season's level rule: without it a level 60 player in a 54-59 dungeon counts as a
 * penalty, and every such clear was left out (1 January 2027: 20 Blackrock Depths clears, 0 measured).
 */
export function addedRouteObservations(loaded: LoadedObservations, startsAt: Date, scoring?: BracketedRules["scoring"]): RouteObservation[] {
  if (!loaded.runs?.length) return [];
  // A route the next season rates at other levels (SEASON3_BANDS) is observed at those levels too: the last entry of a key wins.
  const known = new Set(loaded.rules.routes.map(r => r.dungeonKey).filter(key => startsAt.getTime() < AFTER_SEASON2_START || !SEASON3_BANDS[key]));
  const preview = withIntegrityWindow(season2Proposal(loaded.rules, [], startsAt, "current-v1", scoring).rules, loaded.window.start, loaded.window.end);
  return observeSeason(loaded.runs, preview, loaded.window.start, loaded.window.end).routes.filter(r => !known.has(r.key));
}

const minutes = (seconds: number | null) => seconds === null ? "—" : formatDuration(seconds);
const bracketLabel = (key: string) => key === "60" ? "Level 60" : `Levels ${key}`;

export function observationsEmbed(loaded: LoadedObservations): EmbedBuilder {
  const { window, observations: o } = loaded;
  const embed = new EmbedBuilder().setColor(BRAND.colors.gold).setTitle(`Observed completion times · ${window.name}`)
    .setDescription([
      `${o.totalRuns} public runs in this season · ${o.ratedRuns} ranked (${o.penalisedRuns} over-level, not timed) · ${o.v2Runs} would also pass current-v2.`,
      "Observation only: **nothing here changes a score or a target.** The season keeps its frozen rules. `count` is every ranked run; `samples` is one per crew per day, the number Season 2's formula trusts (it needs 20 samples, 5 crews, 3 days to move a target by itself).",
      "Median and the middle 50% of times, against the current target."
    ].join("\n\n"));
  const brackets = [...new Set(o.routes.map(r => r.bracket))];
  for (const bracket of brackets) {
    const rows = o.routes.filter(r => r.bracket === bracket);
    const value = rows.map(r => r.count
      ? `${r.name} · ${r.count} runs / ${r.samples} samples · **${minutes(r.median)}** (${minutes(r.p25)}–${minutes(r.p75)}) · target ${minutes(r.targetSec)}`
      : `${r.name} · no runs yet · target ${minutes(r.targetSec)}`).join("\n");
    embed.addFields({ name: `${bracketLabel(bracket)} · ${rows.length} routes`, value: value.slice(0, 1024) });
  }
  if (o.unrated.length) {
    embed.addFields({ name: "Cleared but not rated in this season", value: o.unrated.slice(0, 10).map(u =>
      `${u.name} (map ${u.instanceId}) · ${u.count} runs · median ${minutes(u.median)}${u.levels ? ` · levels ${u.levels[0]}–${u.levels[1]}` : ""}`).join("\n").slice(0, 1024) });
  }
  return embed.setFooter({ text: `Window ${window.start.toISOString().slice(0, 10)} → ${window.end ? window.end.toISOString().slice(0, 10) : "open"} · docs/DUNGEON_SEASON_2_PLAN.md` });
}

export interface Season2Review { loaded: LoadedObservations; startsAt: Date; proposal: Season2Proposal }
export async function reviewSeason2(database: PrismaClient, startsAt: Date, now: Date, policy: Season2Policy = "current-v2", scoring?: BracketedRules["scoring"], bossScoring?: BracketedRules["bossScoring"] | null): Promise<Season2Review | null> {
  const loaded = await loadSeasonObservations(database, now);
  if (!loaded) return null;
  const observations = [...loaded.observations.routes, ...addedRouteObservations(loaded, startsAt, scoring)];
  return { loaded, startsAt, proposal: season2Proposal(loaded.rules, observations, startsAt, policy, scoring, bossScoring) };
}

export function season2Embed(review: Season2Review): EmbedBuilder {
  const { proposal, loaded, startsAt } = review;
  const c = proposal.counts;
  const movedNames = proposal.rows.filter(r => !r.added && loaded.rules.routeBracket[r.key] !== r.bracket)
    .map(r => { const band = proposal.rules.levelBands[r.key]!; return `${r.name} (now levels ${band.min}-${band.max}, bracket ${r.bracket})`; });
  const embed = new EmbedBuilder().setColor(BRAND.colors.good).setTitle(`${seasonNameAt(startsAt)} · proposed targets (not active)`)
    .setDescription([
      `Computed from ${loaded.window.name}'s observed times. Starts **<t:${Math.floor(startsAt.getTime() / 1000)}:f>**; evidence policy **${review.proposal.rules.evidencePolicy}**; levels, brackets, best-N and over-level penalty unchanged${movedNames.length ? `, except ${movedNames.join(", ")}` : ""}.`,
      `${c.measured} measured · ${c.blended} blended · ${proposal.rows.filter(r => r.basis === "carried" && !r.added).length} carried (kept at their ${loaded.window.name} estimate) · ${proposal.added} new routes. Measured: the median full clear, from ${TARGET_POLICY.minSamples} full clears by ${TARGET_POLICY.minCrews} groups. Blended: fewer clears, still an estimate. Runs that skipped a boss never set a target (${loaded.observations.skipRuns} left out). Each target is within ${TARGET_POLICY.floor}x–${TARGET_POLICY.ceiling}x of the old one and rounded to a minute.`,
      `Readiness for current-v2: **${loaded.observations.v2Runs} of ${loaded.observations.ratedRuns}** ranked runs so far also carry the stricter evidence (observed first-combat start, native boss checkpoint, known presence). If that share is low, hold the season on current-v1 or wait for more addon updates.`,
      `Nothing is scheduled yet. \`/guilded-season season2-activate${startsAt.getTime() < AFTER_SEASON2_START ? "" : ` date:${startsAt.toISOString().slice(0, 10)}`}\` schedules the season and stores these targets; run it only after reviewing the attached rules.`
    ].join("\n\n"));
  // The time for 400 points stands beside each target, the ones on few clears marked.
  const tops = new Map(proposal.rules.topScore ? scoreTimes(proposal.rules).map(r => [r.key, ` · 400: ${minutes(r.sec400)}${r.estimate ? "*" : ""}`]) : []);
  for (const bracket of [...new Set(proposal.rows.map(r => r.bracket))]) {
    const rows = proposal.rows.filter(r => r.bracket === bracket);
    embed.addFields({ name: `${bracketLabel(bracket)}${tops.size ? " (* the time for 400 is an estimate, fewer than 20 full clears)" : ""}`, value: rows.map(r =>
      (r.added ? `${r.name} · **${minutes(r.targetSec)}** · ${r.basis === "carried" ? "provisional, no data" : `new route, ${r.basis} (${r.samples})`}`
        : `${r.name} · ${minutes(r.previousSec)} → **${minutes(r.targetSec)}** · ${r.basis}${r.basis === "carried" ? "" : ` (${r.samples})`}`) + (tops.get(r.key) ?? "")).join("\n").slice(0, 1024) });
  }
  if (proposal.skips.length) embed.addFields({ name: "Skips with their own target", value: proposal.skips.map(s =>
    `${proposal.rows.find(r => r.key === s.dungeonKey)!.name} without ${s.missed.join(", ")} · **${minutes(Math.round(proposal.rows.find(r => r.key === s.dungeonKey)!.targetSec * s.part))}** (${s.runs})`).join("\n").slice(0, 1024) });
  const o = loaded.observations;
  const routed = new Set(proposal.rules.routes.map(r => r.instanceId));
  const unrated = o.unrated.filter(u => !routed.has(u.instanceId));
  if (unrated.length) embed.addFields({ name: `Not in ${seasonNameAt(startsAt)} yet (no route)`, value: `${unrated.slice(0, 8).map(u => `${u.name} (map ${u.instanceId}) ×${u.count}`).join("\n")}\nAdd them with a reviewed rules file before activating: current-v2 seasons cannot gain routes later.`.slice(0, 1024) });
  if (proposal.waiting.length) embed.addFields({ name: `Waiting for a map id (not in ${seasonNameAt(startsAt)})`, value: `${proposal.waiting.map(w => w.id).join(", ")}\nNo run has reported their map id yet; none is invented. Add each to the reviewed rules once a run shows it.`.slice(0, 1024) });
  return embed;
}

/**
 * Schedules Season 2 and stores the computed rules on it. Recomputes from the runs known now. With
 * `keepRules`, rules the owner already uploaded for the pending season are left alone.
 */
export async function activateSeason2(database: PrismaClient, input: { startsAt: Date; /** Null: "Season N" from the calendar. */ name: string | null; actorId: string; keepRules: boolean; policy?: Season2Policy; scoring?: BracketedRules["scoring"]; bossScoring?: BracketedRules["bossScoring"] | null }, now: Date): Promise<{ name: string; routes: number | null; replaced: boolean }> {
  const review = await reviewSeason2(database, input.startsAt, now, input.policy, input.scoring, input.bossScoring);
  if (!review) throw new SeasonCalendarError("Season 1 has not started: nothing to compute from.");
  const windows = await loadOfficialWindows(database);
  const pending = windows.find(w => w.start > now);
  const season = await scheduleNextSeason(database, { name: input.name, startsAt: input.startsAt, actorId: input.actorId }, now);
  if (input.keepRules && pending?.rules) return { name: season.name, routes: null, replaced: false };
  const routes = await configureNextSeasonRules(database, review.proposal.rules, now);
  return { name: season.name, routes, replaced: !!pending?.rules };
}
