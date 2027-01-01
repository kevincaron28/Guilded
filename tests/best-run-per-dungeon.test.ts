import { describe, expect, it } from "vitest";
import { bestRunPerDungeon, type LeaderRun } from "../src/services/public-leaderboard.js";
import { publicRules, rateRun } from "../src/services/public-score.js";

// "Best run per dungeon" on a player's page kept the shortest run: one that stopped after a boss or two hid a full, scored one (31 December 2026).
const NOW = new Date("2026-11-10T20:00:00Z");
const kill = (name: string, id?: number) => ({ ...(id ? { id } : {}), name, success: true });
const CHASM = [kill("Oggleflint", 430), kill("Taragaman the Hungerer", 431), kill("Jergosh the Invoker", 432), kill("Bazzalan", 433)];
const run = (runId: string, durationSec: number, encounters: unknown[], over: Partial<LeaderRun> = {}): LeaderRun => ({
  runId, instanceId: 389, dungeonName: "Ragefire Chasm", durationSec, endedAt: NOW, deaths: 0, bracket: "15-29", season: "2026-Q4", confirmations: 1, routeKey: null, difficultyId: 0,
  evidence: { startedAt: new Date(NOW.getTime() - durationSec * 1000), completedBy: "final boss", encounters },
  players: [{ character: "Kev", realm: "Doomhowl", className: "Warrior", role: "TANK", level: 16, minLevel: 16, presentSec: durationSec }], ...over
});
// Two bosses, then the group left.
const early = (runId: string, durationSec: number) => run(runId, durationSec, CHASM.slice(0, 2), { evidence: { startedAt: NOW, completedBy: "left the dungeon", encounters: CHASM.slice(0, 2) } });
const pick = (runs: LeaderRun[], points: Record<string, number> = {}) =>
  bestRunPerDungeon(runs, (r) => points[r.runId] === undefined ? null : { key: r.routeKey ?? String(r.instanceId), bracket: "60", points: points[r.runId]!, penaltyPercent: 0 });
const ids = (rows: { run: LeaderRun }[]) => rows.map((row) => row.run.runId).sort();

describe("best run per dungeon on a player's page", () => {
  it("never lets a short, unfinished run hide a full, scored one", () => {
    const full = run("full", 1500, CHASM);
    const short = early("short", 300);
    const rules = publicRules(), score = (r: LeaderRun) => rateRun(r, rules, r.players[0]).score;
    expect(score(full)).not.toBeNull();
    for (const runs of [[full, short], [short, full]]) expect(ids(bestRunPerDungeon(runs, score))).toEqual(["full"]);
  });
  it("takes the most points, then a full clear, then the fastest", () => {
    expect(ids(pick([run("fast", 900, CHASM), run("more", 1000, CHASM)], { fast: 210, more: 240 }))).toEqual(["more"]);
    expect(ids(pick([early("part", 300), run("skip", 600, [CHASM[3]]), run("slow", 1800, CHASM), run("full", 1500, CHASM)]))).toEqual(["full"]);
    expect(ids(pick([early("only", 300)]))).toEqual(["only"]);
    expect(pick([run("key", 300, CHASM, { challenge: {} as never })])).toEqual([]);
  });
  it("gives each wing its own row, and hides a run too short to tell its wing when a wing is there", () => {
    const wing = (id: string, route: string | null, encounters: unknown[], sec: number) => run(id, sec, encounters, { instanceId: 329, dungeonName: "Stratholme", routeKey: route });
    const service = wing("service", "329:service", [kill("Baron Rivendare")], 2400), main = wing("main", "329:main", [kill("Balnazzar")], 2000), lost = wing("lost", null, [], 200);
    const rows = pick([lost, service, main], { service: 227, main: 201 });
    expect(rows.map((row) => `${row.run.runId}:${row.wing}`).sort()).toEqual(["main:main", "service:service"]);
    expect(pick([lost]).map((row) => `${row.run.runId}:${row.wing}`)).toEqual(["lost:null"]);
  });
});
