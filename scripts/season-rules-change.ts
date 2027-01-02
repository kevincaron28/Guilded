// Owner-only: change the RUNNING season's scoring rules, with a dry run first.
//
//   npx tsx scripts/season-rules-change.ts --review-fixes          dry run of the 12 Dec 2026 scoring review fixes, all at once: skipped bosses cost
//                                                                  time (boss rule 2), the softer curve (exponent 0.75), the review hold under 40%
//                                                                  of the target, and the 45-60 targets measured from the season's full clears
//                                                                  (for every run of the season: they were provisional guesses)
//   npx tsx scripts/season-rules-change.ts --review-fixes --apply --by "name"    applies them (undo with --restore)
//   npx tsx scripts/season-rules-change.ts --measure               read-only: every route's target against the median of its full clears
//   npx tsx scripts/season-rules-change.ts --held                  read-only: public runs the review hold keeps off the boards (approve one with
//                                                                  /guilded-boards restore-run)
//
//   npx tsx scripts/season-rules-change.ts                         dry run: per dungeon and for the top 20 of each bracket, old -> new score and rank moves
//   npx tsx scripts/season-rules-change.ts --apply --by "name"     applies it (one transaction); the previous rules are kept on the season
//   npx tsx scripts/season-rules-change.ts --restore               dry run of the undo of the latest change
//   npx tsx scripts/season-rules-change.ts --restore --by "name"   undoes the latest change
//   npx tsx scripts/season-rules-change.ts --history               prints every recorded change of the running season
//   npx tsx scripts/season-rules-change.ts --next-season          read-only: the next planned season measured from the running one: times for 200, 300 and 400, short routes, boss kill shares
//   npx tsx scripts/season-rules-change.ts --kill-shares          read-only: per dungeon, each boss id with the share of completed runs that killed it
//   options: --off (switch the boss rule off instead of on) --top 20 --note "why"
//
// Stored runs are never altered. Scores, ranks and boards are computed from the runs and the season's rules when they are read, so the
// website follows within its cache time and the Discord boards at their next refresh. Past seasons are never changed. Back up the
// database before --apply (docs/DEPLOY_ORACLE.md); the exact previous rules are also stored with the change, so --restore is exact.
import { prisma } from "../src/database.js";
import { BOSS_SCORING_V1, BOSS_SCORING_V2 } from "../src/services/dungeon-boss-scoring.js";
import { reviseRules, type BracketedRules, type ScoringPatch } from "../src/services/dungeon-november-rules.js";
import { REVIEW_HOLD_REASON } from "../src/services/dungeon-rating.js";
import { measureLines, measureTargets, withMeasuredTargets } from "../src/services/season-target-measure.js";
import { loadOfficialWindows } from "../src/services/official-seasons.js";
import { prismaLeaderboardStore } from "../src/services/public-leaderboard.js";
import { periodRules, publicSeasons, rateRun } from "../src/services/public-score.js";
import { applyRulesChange, describeRules, planRulesChange, restoreLastChange, revisionsOf, RulesChangeError } from "../src/services/season-rules-change.js";
import { reviewSeason2 } from "../src/services/dungeon-season2-admin.js";
import { nextPlannedStart, SCORING_V2 } from "../src/services/dungeon-season2.js";
import { seasonMeasureLines } from "../src/services/season-measure-report.js";
import { impactLines, killShareLines, rulesImpact } from "../src/services/season-rules-impact.js";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const value = (name: string, fallback = "") => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] && !args[i + 1]!.startsWith("--") ? args[i + 1]! : fallback; };
const top = Math.max(1, Math.min(100, Number(value("top", "20")) || 20));
const known = new Set(["apply", "restore", "history", "off", "top", "by", "note", "kill-shares", "review-fixes", "measure", "held", "next-season"]);
/** The 12 Dec 2026 scoring review: the brackets whose targets are measured, the curve and the review share. */
const REVIEW = { brackets: ["45-59", "60"], exponent: 0.75, share: 0.4 } as const;
for (const a of args) if (a.startsWith("--") && !known.has(a.slice(2))) throw new Error(`Unknown option ${a}`);
const NL = String.fromCharCode(10);

try {
  const now = new Date();
  if (flag("history")) {
    const rows = (await prisma.officialSeason.findMany({ where: { gameEdition: "forever" }, orderBy: { startsAt: "asc" } })).filter((r) => r.startsAt <= now);
    const revisions = revisionsOf(rows[rows.length - 1]?.rules);
    console.log(revisions.length ? revisions.map((r) => `${r.at}  ${r.action}  by ${r.by}: ${r.from} -> ${r.to} (${r.guilds} guild seasons)${r.note ? `  "${r.note}"` : ""}`).join(NL) : "No rules change was recorded for the running season.");
  } else if (flag("next-season")) {
    const review = await reviewSeason2(prisma, nextPlannedStart(now), now, "current-v1", SCORING_V2);
    console.log(review ? seasonMeasureLines(review).join(NL) : "No season has started yet: nothing to measure.");
  } else if (flag("kill-shares")) {
    const plan = await planRulesChange(prisma, { bossScoring: { ...BOSS_SCORING_V1, since: now.toISOString() } }, now);
    const period = publicSeasons(now, await loadOfficialWindows(prisma)).find((p) => p.id === `s${plan.season.number}`);
    const runs = await prismaLeaderboardStore(prisma).runs({ from: period?.from ?? plan.season.start, to: period?.to ?? null });
    console.log(`Boss kill shares, ${plan.season.name}: ${runs.length} public runs read. Nothing is written.`);
    console.log(killShareLines(runs).join(NL));
  } else if (flag("measure") || flag("held")) {
    const plan = await planRulesChange(prisma, {}, now);
    const period = publicSeasons(now, await loadOfficialWindows(prisma)).find((p) => p.id === `s${plan.season.number}`);
    const rules = period ? periodRules(period) : plan.before;
    const runs = await prismaLeaderboardStore(prisma).runs({ from: period?.from ?? plan.season.start, to: period?.to ?? null });
    console.log(`${plan.season.name}: ${runs.length} public runs read. Nothing is written.`);
    if (flag("measure")) console.log(measureLines(measureTargets(runs, rules, now)).join(NL));
    else {
      const held = runs.filter((run) => rateRun(run, rules).reason === REVIEW_HOLD_REASON);
      console.log(held.length ? held.map((run) => `${run.runId}  ${run.dungeonName}  ${Math.round(run.durationSec / 60)} min  ${run.endedAt.toISOString().slice(0, 16)}  ${run.players.map((p) => p.character).join(", ")}`).join(NL)
        : "No public run is held for review.");
    }
  } else {
    const by = value("by");
    const restore = flag("restore");
    const apply = flag("apply") || (restore && !!by);
    if (flag("apply") && !by) throw new Error('--apply needs --by "who is applying it" (kept in the history)');
    const since = now.toISOString();
    let onPatch: ScoringPatch = flag("off") ? { bossScoring: null } : { bossScoring: { ...BOSS_SCORING_V1, since } };
    if (flag("review-fixes")) {
      // The targets are measured under the rules in force (before the curve and hold), from the season's own full clears.
      const base = await planRulesChange(prisma, {}, now);
      const period = publicSeasons(now, await loadOfficialWindows(prisma)).find((p) => p.id === `s${base.season.number}`);
      const seasonRuns = await prismaLeaderboardStore(prisma).runs({ from: period?.from ?? base.season.start, to: period?.to ?? null });
      const measured = measureTargets(seasonRuns, period ? periodRules(period) : base.before, now, REVIEW.brackets);
      console.log(`Targets measured from ${seasonRuns.length} public runs (${REVIEW.brackets.join(", ")}):${NL}${measureLines(measured).join(NL)}${NL}`);
      onPatch = { bossScoring: { ...BOSS_SCORING_V2, since }, curve: { version: 1, exponent: REVIEW.exponent, since }, fastReview: { version: 1, share: REVIEW.share, since },
        ...(measured.some((m) => m.proposedSec !== null) ? { recalibrations: withMeasuredTargets(base.before, measured, base.season.start) } : {}) };
    }
    const probe = await planRulesChange(prisma, onPatch, now);
    const stored = revisionsOf((await prisma.officialSeason.findUnique({ where: { id: probe.season.id } }))?.rules);
    // A restore undoes the latest change that no restore has undone yet; its patch is that change's inverse.
    const changes = stored.filter((r) => r.action === "change");
    const last = restore ? changes.slice(0, changes.length - stored.filter((r) => r.action === "restore").length).pop() : undefined;
    if (restore && !last) throw new RulesChangeError("There is no change to undo in the running season.");
    const patch = last ? last.inverse : onPatch;
    const plan = last ? await planRulesChange(prisma, patch, now) : probe;
    console.log(`${apply ? "APPLY" : "DRY RUN"}${restore ? " (restore)" : ""}: ${plan.season.name} (running since ${plan.season.start.toISOString()}), ${plan.guildSeasons.length} guild seasons follow it`);
    console.log(`Rules: ${describeRules(plan.before)} -> ${describeRules(plan.after)}${plan.unchanged ? "  (already in force: nothing to change)" : ""}${NL}`);
    const period = publicSeasons(now, await loadOfficialWindows(prisma)).find((p) => p.id === `s${plan.season.number}`);
    const runs = await prismaLeaderboardStore(prisma).runs({ from: period?.from ?? plan.season.start, to: period?.to ?? null });
    console.log(`Public runs of the season read: ${runs.length} (stored runs are never altered)${NL}`);
    const oldRules = period ? periodRules(period) : plan.before;
    let newRules: BracketedRules;
    try { newRules = reviseRules(oldRules, plan.patch); } catch { newRules = plan.after; }
    console.log(impactLines(rulesImpact(runs, oldRules, newRules, top), top).join(NL));
    if (!apply) console.log(`${NL}Nothing was written. To apply: npx tsx scripts/season-rules-change.ts ${restore ? "--restore" : "--apply"} --by "name"${flag("off") ? " --off" : ""}`);
    else if (plan.unchanged) console.log(`${NL}Nothing to change.`);
    else if (restore) {
      const done = await restoreLastChange(prisma, { by, now, note: value("note") });
      console.log(done ? `${NL}Restored. ${done.revision.guilds} guild seasons updated. Rules are now: ${done.revision.to}.` : `${NL}Nothing to change.`);
    } else {
      const done = await applyRulesChange(prisma, plan.patch, { by, note: value("note") || (flag("review-fixes") ? "12 Dec 2026 scoring review fixes" : ""), now });
      console.log(done ? `${NL}Applied. ${done.revision.guilds} guild seasons updated. Rules are now: ${done.revision.to}. Undo with --restore --by "name".` : `${NL}Nothing to change.`);
    }
  }
} catch (error) {
  console.error(error instanceof RulesChangeError ? error.message : `Rules change unavailable (${error instanceof Error ? error.message : "no database access?"}). Nothing was changed.`);
  process.exitCode = 1;
} finally { await prisma.$disconnect(); }
