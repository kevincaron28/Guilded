import { formatDuration } from "./dungeon-rules.js";
import { scoreTimes } from "./dungeon-score-times.js";
import type { LoadedObservations, Season2Review } from "./dungeon-season2-admin.js";
import { REVIEW_HOLD_REASON } from "./dungeon-rating.js";
import { fullClear, rateRun } from "./public-score.js";
import { killShareLines } from "./season-rules-impact.js";

// The one run before a season starts (docs/plans/SEASON3_400_TIMES_2027-01-01.md, "The measurement on 20 January"): every route's times for
// 200, 300 and 400 points from the running season, the short routes with times of their own, how many of this season's runs would have got
// there, and how often each boss was killed. Read-only text; nothing is written and no player is named.

const line = (cells: (string | number)[]) => `| ${cells.join(" | ")} |`;

interface Reach { runs: number; at400: number; at350: number; at300: number; held: number }
/** This season's runs scored as if the next season's rules had been in force: how many reach 300, 350 and 400 points, and how many wait for a review. */
export function seasonReach(runs: NonNullable<LoadedObservations["runs"]>, review: Season2Review): { full: Reach; short: Reach; byRoute: Map<string, Reach & { bestSec: number }> } {
  const from = review.loaded.window.start.toISOString(), rules = { ...review.proposal.rules, ...(review.proposal.rules.recalibrations ? { recalibrations: review.proposal.rules.recalibrations.map((c) => ({ ...c, from })) } : {}) };
  const empty = (): Reach => ({ runs: 0, at400: 0, at350: 0, at300: 0, held: 0 });
  const full = empty(), short = empty(), byRoute = new Map<string, Reach & { bestSec: number }>();
  for (const run of runs) {
    const verdict = rateRun(run, rules), held = verdict.reason === REVIEW_HOLD_REASON, whole = fullClear(run);
    if (!verdict.score && !held) continue;
    const into = [whole ? full : short];
    if (whole && verdict.score) {
      const row = byRoute.get(verdict.score.key) ?? { ...empty(), bestSec: Infinity };
      row.bestSec = Math.min(row.bestSec, run.durationSec);
      byRoute.set(verdict.score.key, row);
      into.push(row);
    }
    for (const count of into) {
      count.runs++;
      if (held) count.held++;
      else for (const [key, points] of [["at400", 400], ["at350", 350], ["at300", 300]] as const) if (verdict.score!.points >= points) count[key]++;
    }
  }
  return { full, short, byRoute };
}

export function seasonMeasureLines(review: Season2Review): string[] {
  const { proposal, loaded } = review, runs = loaded.runs ?? [], reach = seasonReach(runs, review), rows = new Map(proposal.rows.map((r) => [r.key, r]));
  const share = (r: Reach) => `${r.runs} runs: ${r.at400} at 400, ${r.at350} at 350 or more, ${r.at300} at 300 or more, ${r.held} held for a review`;
  const lines = [`${loaded.window.name}: ${runs.length} public runs read. Season starting ${review.startsAt.toISOString().slice(0, 10)}. Nothing is written.`, "",
    `Full clears, as if the new times were in force: ${share(reach.full)}.`, `Runs that left a boss alive: ${share(reach.short)}.`, "",
    line(["Dungeon", "Levels", "Clears measured", "Target now", "200", "300", "400", "Best this season", "At 400 / 300"]), line(Array.from({ length: 9 }, () => "---"))];
  for (const t of scoreTimes(proposal.rules)) {
    const row = rows.get(t.key)!, got = reach.byRoute.get(t.key);
    lines.push(line([t.name, t.bracket, row.samples, formatDuration(row.previousSec), formatDuration(t.sec200), formatDuration(t.sec300), `${formatDuration(t.sec400)}${t.estimate ? " *" : ""}`,
      got ? formatDuration(got.bestSec) : "-", `${got?.at400 ?? 0} / ${got?.at300 ?? 0}`]));
  }
  lines.push("", "* an estimate: fewer than 20 full clears.");
  if (proposal.skips.length) {
    lines.push("", "Short routes with times of their own:");
    for (const s of proposal.skips) {
      const target = rows.get(s.dungeonKey)!.targetSec * s.part;
      lines.push(`- ${rows.get(s.dungeonKey)!.name} without ${s.missed.join(", ")} (${s.runs} runs): 200 at ${formatDuration(Math.round(target))}${s.top === undefined ? "" : `, 400 at ${formatDuration(Math.round(target * s.top))}`}`);
    }
  }
  return [...lines, "", "How often each boss was killed (a required boss that most groups leave alive should not be required):", ...killShareLines(runs)];
}
