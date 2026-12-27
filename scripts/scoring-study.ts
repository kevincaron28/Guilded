// READ-ONLY (Season 3 scoring, docs/plans/SEASON3_SCORING_2026-12-26.md): the running season's clears, each counted once, as the website reads
// them. No player or guild name is printed: a party is a number, and a run of the member given with --mine only gets a star. Nothing is written.
//   npx tsx scripts/scoring-study.ts [--mine <Discord user name>]
import { prisma } from "../src/database.js";
import { bossTally } from "../src/services/dungeon-boss-scoring.js";
import { isBoss, ROUTE_BOSSES } from "../src/services/dungeon-bosses.js";
import { loadOfficialWindows } from "../src/services/official-seasons.js";
import { prismaLeaderboardStore } from "../src/services/public-leaderboard.js";
import { periodRules, publicSeasons, rateRun, type ScoreRun } from "../src/services/public-score.js";

type Kill = { id?: number; name?: string; success?: boolean; kind?: string; at?: number };
const at = process.argv.indexOf("--mine"), mineName = at >= 0 ? process.argv[at + 1] : undefined;
const kills = (run: ScoreRun) => ((run.evidence?.encounters ?? []) as Kill[]).filter((k) => k.success === true && k.kind !== "npc");
const first = (name: string) => name.trim().toLowerCase().split(" ")[0]!;

try {
  const now = new Date();
  const season = publicSeasons(now, await loadOfficialWindows(prisma)).find((p) => /^s\d+$/.test(p.id));
  if (!season) throw new Error("no running season");
  const rules = periodRules(season);
  const runs = await prismaLeaderboardStore(prisma).runs({ from: season.from, to: season.to });
  const rows = mineName ? await prisma.character.findMany({ where: { gameEdition: "forever", member: { user: { username: { equals: mineName, mode: "insensitive" } } } }, select: { name: true, displayName: true } }) : [];
  const mine = new Set(rows.flatMap((c) => [c.name, c.displayName ?? c.name]).map((n) => n.toLowerCase()));
  console.log(`STUDY ${season.id} from ${season.from?.toISOString()} read ${now.toISOString()} clears ${runs.length} copies merged into them ${runs.reduce((n, r) => n + (r.mergedIds?.length ?? 1), 0)} own characters ${rows.length}`);
  console.log(`RULES boss ${JSON.stringify(rules.bossScoring ?? null)} curve ${JSON.stringify(rules.curve ?? null)} hold ${JSON.stringify(rules.fastReview ?? null)} levels ${JSON.stringify(rules.scoring ?? null)}`);
  // One row per run: seconds, points (or why it has none), killed/total, missed required bosses (numbers in the BOSSES line), levels over/under
  // the band, day of December, party number (same number: at least 3 of the same 5), * a run of --mine. "x2" = that many merged copies.
  const reasons: string[] = [];
  const crews: Set<string>[] = [];
  const crewOf = (run: ScoreRun) => {
    const party = new Set(run.players.map((p) => first(p.character)));
    let i = crews.findIndex((c) => [...party].filter((n) => c.has(n)).length / Math.max(c.size, party.size) >= 0.6);
    if (i < 0) i = crews.push(party) - 1;
    return i + 1;
  };
  const keys = [...new Set([...ROUTE_BOSSES.map((r) => r.key), ...runs.map((r) => r.routeKey ?? `${r.instanceId}?`)])];
  for (const key of keys) {
    const list = ROUTE_BOSSES.find((r) => r.key === key), band = rules.levelBands[key];
    const here = runs.filter((r) => (r.routeKey ?? `${r.instanceId}?`) === key && !r.challenge).sort((a, b) => a.durationSec - b.durationSec);
    if (!here.length) continue;
    const required = list?.bosses.filter((b) => !b.optional) ?? [];
    console.log(`\n# ${key} ${list?.name ?? here[0]!.dungeonName} target ${rules.targets[key] ?? "none"} band ${band ? `${band.min}-${band.max}` : "none"}`);
    // cost: seconds from the kill before it (or the start) to this boss's kill, in full clears only: middle and the middle half.
    const cost = new Map<string, number[]>();
    for (const run of here) {
      const tally = bossTally(run.instanceId, run.evidence?.encounters);
      if (!list || !tally || tally.killed < tally.total || !run.evidence?.startedAt) continue;
      let last = run.evidence.startedAt.getTime() / 1000;
      for (const kill of kills(run).filter((k) => typeof k.at === "number").sort((x, y) => x.at! - y.at!)) {
        const boss = list.bosses.find((b) => isBoss(b, kill));
        if (boss) cost.set(boss.name, [...cost.get(boss.name) ?? [], Math.max(0, Math.round(kill.at! - last))]);
        last = kill.at!;
      }
    }
    const spread = (name: string) => { const v = (cost.get(name) ?? []).sort((x, y) => x - y), q = (f: number) => v[Math.floor((v.length - 1) * f)]; return v.length ? ` cost ${q(0.5)} (${q(0.25)}-${q(0.75)}, ${v.length})` : ""; };
    if (list) console.log(`BOSSES ${list.bosses.map((b) => `${b.optional ? "opt" : required.indexOf(b) + 1}=${b.name} ${here.filter((r) => kills(r).some((k) => isBoss(b, k))).length}/${here.length}${spread(b.name)}`).join("; ")}`);
    console.log(here.map((run) => {
      const verdict = rateRun(run, rules), tally = bossTally(run.instanceId, run.evidence?.encounters);
      const missed = required.map((b, i) => !b.final && !kills(run).some((k) => isBoss(b, k)) ? String(i + 1) : "").filter(Boolean).join("+");
      const over = band ? Math.max(0, ...run.players.map((p) => (p.level ?? 0) - band.max)) : 0, under = band ? Math.max(0, ...run.players.map((p) => p.minLevel ? band.min - p.minLevel : 0)) : 0;
      let why = "";
      if (!verdict.score) { const text = verdict.reason ?? "unranked"; if (!reasons.includes(text)) reasons.push(text); why = `r${reasons.indexOf(text) + 1}`; }
      const levels = run.players.map((p) => p.level).filter((l): l is number => l !== null);
      return `${run.durationSec},${verdict.score?.points ?? why},${tally ? `${tally.killed}/${tally.total}` : "?"},${missed && tally && tally.killed < tally.total ? missed : ""},${over || under ? `+${over}-${under}` : ""}${band ? "" : `L${Math.min(...levels)}-${Math.max(...levels)}`},${run.endedAt.toISOString().slice(8, 10)},p${crewOf(run)}${run.players.some((p) => mine.has(p.character.toLowerCase())) ? "*" : ""}${(run.mergedIds?.length ?? 1) > 1 ? `x${run.mergedIds!.length}` : ""}`;
    }).join(" "));
  }
  console.log(`\nREASONS ${reasons.map((r, i) => `r${i + 1}=${r}`).join("; ")}`);
} catch (error) {
  console.error(`Scoring study unavailable (${error instanceof Error ? error.message : "no database access?"}). Nothing was changed.`);
  process.exitCode = 1;
} finally { await prisma.$disconnect(); }
