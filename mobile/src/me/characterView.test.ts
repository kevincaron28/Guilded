import { describe, expect, it } from "vitest";
import { bestByDungeon, bestRunIndex, characterSummary, cw, topPercent, websiteSearchUrl, winRate } from "./characterView";
import type { CharacterRun, DuelRecord } from "./characterData";

const run = (dungeon: string, points: number | null, durationSec: number): CharacterRun => ({ dungeon, bracket: null, points, durationSec, endedAt: "2026-12-20T10:00:00Z" });
const duels: DuelRecord = { rank: 4, rating: 1520, wins: 7, losses: 3, streak: 2, bestStreak: 5, ranked: true, lastDuelAt: "2026-12-21T10:00:00Z" };

describe("character page", () => {
  it("sums up the best rank, rating and runs", () => {
    const standing = { season: "S2", brackets: [{ key: "a", name: "10-19", rank: 8, points: 50, of: 100 }, { key: "b", name: "20-29", rank: 3, points: 90, of: 40 }], runs: [run("Mines", 10, 600)] };
    expect(characterSummary(standing, duels)).toEqual({ best: { rank: 3, name: "20-29" }, rating: 1520, runs: 1 });
    expect(characterSummary(null, null)).toEqual({ best: null, rating: null, runs: 0 });
  });
  it("turns a rank into a top percent", () => {
    expect(topPercent(12, 100)).toBe(12);
    expect(topPercent(1, 1000)).toBe(1);
    expect(topPercent(5, 0)).toBeNull();
  });
  it("keeps the best points and fastest time per dungeon", () => {
    const bests = bestByDungeon([run("Mines", 10, 900), run("Mines", 30, 1200), run("Crypt", null, 500), run("Mines", null, 700)]);
    expect(bests).toEqual([{ dungeon: "Mines", points: 30, fastest: 700 }, { dungeon: "Crypt", points: null, fastest: 500 }]);
  });
  it("finds the best run", () => {
    expect(bestRunIndex([run("a", 5, 1), run("b", 20, 1), run("c", null, 1)])).toBe(1);
    expect(bestRunIndex([run("a", null, 1)])).toBe(-1);
  });
  it("works out the win rate", () => {
    expect(winRate(duels)).toBe(70);
    expect(winRate({ ...duels, wins: 0, losses: 0 })).toBeNull();
  });
  it("links the website's player search", () => {
    expect(websiteSearchUrl("Kev Mister")).toMatch(/\/players\/\?q=Kev%20Mister$/);
    expect(websiteSearchUrl("")).toBeNull();
    expect(cw("en", "top", { n: 12 })).toBe("Top 12%");
  });
});
