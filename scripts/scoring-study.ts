// READ-ONLY (26 Dec 2026 scoring study, docs/plans/DUNGEON_SCORING_REVIEW_2026-12-12.md): prints every route's real times for the running season,
// full clears apart from boss skips, with no player or guild name. Nothing is written. Needs .env.local:
//   npx tsx scripts/scoring-study.ts
import { prisma } from "../src/database.js";
import { bossTally } from "../src/services/dungeon-boss-scoring.js";
import { isBoss, ROUTE_BOSSES } from "../src/services/dungeon-bosses.js";
import { loadOfficialWindows } from "../src/services/official-seasons.js";
import { prismaLeaderboardStore } from "../src/services/public-leaderboard.js";
import { periodRules, publicSeasons, rateRun, type ScoreRun } from "../src/services/public-score.js";

type Kill = { id?: number; name?: string; success?: boolean; kind?: string; at?: number };
const median = (values: number[]) => { const a = [...values].sort((x, y) => x - y); return a.length ? Math.round((a[Math.floor((a.length - 1) / 2)]! + a[Math.floor(a.length / 2)]!) / 2) : null; };
const kills = (run: ScoreRun) => ((run.evidence?.encounters ?? []) as Kill[]).filter((k) => k.success === true && k.kind !== "npc");
const count = (list: string[]) => [...list.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} x${n}`).join("; ");

try {
  const now = new Date();
  const season = publicSeasons(now, await loadOfficialWindows(prisma)).find((p) => /^s\d+$/.test(p.id));
  if (!season) throw new Error("no running season");
  const rules = periodRules(season);
  const runs = await prismaLeaderboardStore(prisma).runs({ from: season.from, to: season.to });
  console.log(`STUDY ${season.id} from ${season.from?.toISOString()} read ${now.toISOString()} runs ${runs.length}`);
  console.log(`RULES boss ${JSON.stringify(rules.bossScoring ?? null)} curve ${JSON.stringify(rules.curve ?? null)} hold ${JSON.stringify(rules.fastReview ?? null)} levels ${JSON.stringify(rules.scoring ?? null)}`);
  console.log(`RECAL ${(rules.recalibrations ?? []).map((r) => `${r.dungeonKey}=${r.targetSec}(${r.runs})`).join(" ")}`);
  // Times are seconds. A letter after a time is the group (same letter = same group). FULL: ranked, every required boss, levels inside the route's band.
  // LEVEL: the same with someone outside the band. SKIP: killed/total@seconds=points. HELD: waits for review.
  const keys = [...new Set([...ROUTE_BOSSES.map((r) => r.key), ...runs.map((r) => r.routeKey ?? `${r.instanceId}?`)])];
  for (const key of keys) {
    const mine = runs.filter((r) => (r.routeKey ?? `${r.instanceId}?`) === key).sort((a, b) => a.durationSec - b.durationSec);
    if (!mine.length) continue;
    const list = ROUTE_BOSSES.find((r) => r.key === key);
    const band = rules.levelBands[key];
    const crews: string[] = [];
    const letter = (run: ScoreRun) => { const crew = run.players.map((p) => p.character.toLowerCase()).sort().join("|"); let i = crews.indexOf(crew); if (i < 0) i = crews.push(crew) - 1;
      return i < 26 ? String.fromCharCode(97 + i) : String.fromCharCode(97 + Math.floor(i / 26) - 1) + String.fromCharCode(97 + i % 26); };
    const full: string[] = [], level: string[] = [], skip: string[] = [], held: string[] = [], other: string[] = [];
    const clears: ScoreRun[] = [], skips: ScoreRun[] = [];
    for (const run of mine) {
      const verdict = rateRun(run, rules);
      const tally = bossTally(run.instanceId, run.evidence?.encounters);
      const done = run.evidence?.completedBy === "final boss";
      const skipped = !!tally && tally.killed < tally.total;
      if (done) (skipped ? skips : clears).push(run);
      const inBand = !!band && run.players.every((p) => p.level === null || p.level <= band.max && (p.minLevel ?? p.level) >= band.min);
      const share = tally ? `${tally.killed}/${tally.total}` : "?";
      if (verdict.reason?.startsWith("Held")) held.push(`${share}@${run.durationSec}${letter(run)}`);
      else if (skipped && done) skip.push(`${share}@${run.durationSec}=${verdict.score?.points ?? "-"}`);
      else if (verdict.score) (inBand ? full : level).push(`${run.durationSec}${letter(run)}`);
      else { other.push(verdict.reason ?? "unranked"); if (done && !band) full.push(`${run.durationSec}${letter(run)}`); }
    }
    console.log(`\n# ${key} ${list?.name ?? mine[0]!.dungeonName} target ${rules.targets[key] ?? "none"} band ${band ? `${band.min}-${band.max}` : "none"} runs ${mine.length}`);
    if (full.length) console.log(`FULL ${full.length}: ${full.join(" ")}`);
    if (level.length) console.log(`LEVEL ${level.length}: ${level.join(" ")}`);
    if (skip.length) console.log(`SKIP ${skip.length}: ${skip.join(" ")}`);
    if (held.length) console.log(`HELD ${held.length}: ${held.join(" ")}`);
    if (other.length) console.log(`UNRANKED ${count(other)}`);
    if (list && clears.length + skips.length) {
      // Per boss: * required; share of all completed runs that killed it; share of the skip runs; median seconds from the previous kill in full clears.
      const cost = new Map<string, number[]>();
      for (const run of clears) {
        let last = run.evidence!.startedAt.getTime() / 1000;
        for (const kill of kills(run).filter((k) => typeof k.at === "number").sort((a, b) => a.at! - b.at!)) {
          const name = list.bosses.find((boss) => isBoss(boss, kill))?.name;
          if (name) cost.set(name, [...cost.get(name) ?? [], Math.max(0, kill.at! - last)]);
          last = kill.at!;
        }
      }
      const has = (run: ScoreRun, boss: typeof list.bosses[number]) => kills(run).some((k) => isBoss(boss, k));
      const all = [...clears, ...skips];
      console.log(`BOSS ${list.bosses.map((boss) => `${boss.optional ? "" : "*"}${boss.name} ${all.filter((r) => has(r, boss)).length}/${all.length} skipruns ${skips.filter((r) => has(r, boss)).length}/${skips.length} cost ${median(cost.get(boss.name) ?? []) ?? "-"}`).join(" | ")}`);
      const unlisted = all.flatMap((r) => kills(r).filter((k) => !list.bosses.some((boss) => isBoss(boss, k))).map((k) => `${k.id ?? "?"} ${k.name ?? ""}`));
      if (unlisted.length) console.log(`UNLISTED ${count(unlisted).slice(0, 400)}`);
    }
  }
  // What community points, badges and record posts gave to runs that skipped bosses (counts only).
  const stored = await prisma.dungeonRun.findMany({ where: { valid: true, state: "COMPLETED", completedBy: "final boss", ...(season.from ? { startedAt: { gte: season.from } } : {}), NOT: { runRef: { startsWith: "SIM-" } } },
    select: { instanceId: true, competitionData: true, points: { select: { amount: true, source: true, memberId: true } }, achievements: { select: { key: true, revokedAt: true } }, highlights: { select: { kind: true } } } });
  const totals: Record<"full" | "skip" | "unknown", Map<string, number>> = { full: new Map(), skip: new Map(), unknown: new Map() };
  const members = new Set<string>();
  for (const run of stored) {
    const tally = bossTally(run.instanceId, (run.competitionData as { encounters?: unknown } | null)?.encounters);
    const kind = !tally ? "unknown" : tally.killed < tally.total ? "skip" : "full";
    const add = (name: string, by = 1) => totals[kind].set(name, (totals[kind].get(name) ?? 0) + by);
    add("runs");
    for (const p of run.points) { add(`points ${p.source}`, p.amount); if (kind === "skip" && p.source === "rule:weeklyVariety") members.add(p.memberId); }
    for (const a of run.achievements) if (!a.revokedAt) add(`badge ${a.key.split(":")[0]}`);
    for (const h of run.highlights) add(`callout ${h.kind}`);
  }
  console.log(`\n# GUILD POINTS this season, all servers (members with a bonus from a skip run: ${members.size})`);
  for (const [kind, map] of Object.entries(totals)) console.log(`${kind}: ${[...map].map(([k, v]) => `${k} ${v}`).join(", ")}`);
} catch (error) {
  console.error(`Scoring study unavailable (${error instanceof Error ? error.message : "no database access?"}). Nothing was changed.`);
  process.exitCode = 1;
} finally { await prisma.$disconnect(); }
