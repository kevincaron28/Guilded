import { beforeEach, describe, expect, it } from "vitest";
import { clearLeaderboardCaches, createLeaderboardPages, type LeaderRun } from "../src/services/public-leaderboard.js";
import { besideRecord, bossTimes } from "../src/services/run-boss-times.js";
import { ROUTE_BOSSES } from "../src/services/dungeon-bosses.js";
import { createWebApp } from "../src/services/web-app.js";
import { memoryWebStore } from "./helpers/memory-web-store.js";

const NOW = new Date("2026-11-10T20:00:00Z");
const route = ROUTE_BOSSES.find((r) => r.instanceId === 389)!; // Ragefire Chasm
const bosses = route.bosses.filter((b) => !b.optional);
const kill = (i: number, start: Date, sec: number) => ({ id: bosses[i]!.ids[0], name: bosses[i]!.name, success: true, at: start.getTime() / 1000 + sec });
const clear = (runId: string, durationSec: number, at: number[], over: Partial<LeaderRun> = {}): LeaderRun => {
  const endedAt = new Date(NOW.getTime() - 3_600_000), startedAt = new Date(endedAt.getTime() - durationSec * 1000);
  return { runId, instanceId: 389, dungeonName: "Ragefire Chasm", durationSec, endedAt, deaths: 0, bracket: "15-29", season: "2026-Q4", confirmations: 1, routeKey: null, difficultyId: 0,
    evidence: { startedAt, completedBy: "final boss", encounters: at.map((sec, i) => kill(i, startedAt, sec)) },
    players: [{ character: "Kev", realm: "Doomhowl", className: "Warrior", role: "TANK", level: 16, minLevel: 16, presentSec: durationSec }], ...over };
};
const all = (last: number) => bosses.map((_, i) => Math.round(last * (i + 1) / bosses.length));

describe("boss times of a run", () => {
  const start = new Date(NOW.getTime() - 1_000_000);
  const run = (encounters: unknown) => ({ instanceId: 389, durationSec: 1000, endedAt: NOW, evidence: { startedAt: start, encounters } });

  it("counts from the start, in order, each boss once at its first kill", () => {
    const times = bossTimes(run([kill(1, start, 500), kill(0, start, 200), kill(0, start, 204)]));
    expect(times.map((b) => [b.name, b.sec])).toEqual([[bosses[0]!.name, 200], [bosses[1]!.name, 500]]);
  });
  it("leaves out tries, other creatures, kills with no time and kills outside the run", () => {
    expect(bossTimes(run([{ ...kill(0, start, 100), success: false }, { ...kill(0, start, 100), kind: "npc" }, { ...kill(0, start, 0), at: undefined }, kill(1, start, -5), kill(1, start, 2000), null, "x"]))).toEqual([]);
  });
  it("keeps the last kill when its report came seconds after the clock stopped", () => {
    expect(bossTimes(run([kill(0, start, 1004)]))[0]!.sec).toBe(1000);
  });
  it("has nothing to say about a run without evidence or kill times", () => {
    expect(bossTimes({ instanceId: 389, durationSec: 1000, endedAt: NOW, evidence: null })).toEqual([]);
    expect(bossTimes(run(undefined))).toEqual([]);
  });
  it("sets the record's time beside the same boss only", () => {
    expect(besideRecord([{ key: "a", name: "A", sec: 50 }, { key: "b", name: "B", sec: 90 }], [{ key: "a", name: "A", sec: 40 }])
      .map((r) => r.recordSec)).toEqual([40, null]);
  });
});

describe("boss times on the run page", () => {
  beforeEach(() => clearLeaderboardCaches());
  const page = async (runs: LeaderRun[], id: string, lang = "en") => {
    const pages = createLeaderboardPages({ now: () => NOW, personal: {} as never, store: { runs: async () => runs, run: async (key: string) => runs.find((r) => r.runId === key) ?? null, characterRuns: async () => [], guilds: async () => [], guildRuns: async () => [], guildRoster: async () => [], guildStats: async () => [] } });
    const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => NOW });
    const response = await app.respond({ method: "GET", path: `/leaderboards/run/${id}`, query: new URLSearchParams({ lang }), headers: {} });
    return String(response!.body);
  };

  it("shows the gap to the season's fastest full clear, and links it", async () => {
    const body = await page([clear("slow", 1600, all(1600)), clear("best", 1200, all(1200))], "slow");
    expect(body).toContain("Boss times");
    expect(body).toContain("/leaderboards/run/best");
    expect(body).toContain("+6:40"); // the last boss: 1600 s against 1200 s
  });
  it("says so when the run is the record, in French too", async () => {
    const body = await page([clear("slow", 1600, all(1600)), clear("best", 1200, all(1200))], "best", "fr");
    expect(body).toContain("Temps des boss");
    expect(body).toContain("le donjon complet le plus rapide de la saison");
    expect(body).not.toContain("<th>Écart");
  });
  it("never takes a run that skipped a boss for the record", async () => {
    const body = await page([clear("slow", 1600, all(1600)), clear("rush", 700, all(700).slice(0, 1))], "slow");
    expect(body).not.toContain("/leaderboards/run/rush");
  });
  it("shows no section without kill times", async () => {
    expect(await page([clear("old", 1500, [])], "old")).not.toContain("Boss times");
  });
});
