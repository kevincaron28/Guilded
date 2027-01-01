import { describe, expect, it } from "vitest";
import { bestByDungeon, bestRunIndex, cw, dungeonBests, leadBracket, runUrl, topPercent, websiteSearchUrl, winRate } from "./characterView";
import type { CharacterRun, DuelRecord } from "./characterData";

const run = (dungeon: string, points: number | null, durationSec: number): CharacterRun => ({ dungeon, bracket: null, points, durationSec, endedAt: "2026-12-20T10:00:00Z" });
const duels: DuelRecord = { rank: 4, rating: 1520, wins: 7, losses: 3, streak: 2, bestStreak: 5, ranked: true, lastDuelAt: "2026-12-21T10:00:00Z" };

describe("character page", () => {
  it("opens on the highest level range the character is ranked in", () => {
    const standing = { season: "S2", brackets: [{ key: "15-29", name: "Levels 15–29", rank: 3, points: 90, of: 40 }, { key: "60", name: "Level 60", rank: 8, points: 50, of: 100 }], runs: [run("Mines", 10, 600)] };
    expect(leadBracket(standing)?.key).toBe("60");
    expect(leadBracket({ ...standing, brackets: [] })).toBeNull();
    expect(leadBracket(null)).toBeNull();
  });
  it("links a run to its page, and nothing without an id", () => {
    expect(runUrl("https://guildedwow.com", "abc-123", "fr")).toBe("https://guildedwow.com/leaderboards/run/abc-123?lang=fr");
    expect(runUrl("https://guildedwow.com", undefined, "en")).toBeNull();
    expect(runUrl("https://guildedwow.com", "../admin", "en")).toBeNull();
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
  it("takes the season's best per dungeon from the server, and the newest runs only from an older one", () => {
    const standing = { season: "S2", brackets: [], runs: [run("Mines", 10, 900)] };
    expect(dungeonBests(standing)).toEqual([{ dungeon: "Mines", points: 10, fastest: 900 }]);
    expect(dungeonBests({ ...standing, bests: [{ dungeon: "Crypt", points: null, durationSec: 500 }, { dungeon: "Mines", points: 42, durationSec: 1100 }] }))
      .toEqual([{ dungeon: "Mines", points: 42, fastest: 1100, sameRun: true }, { dungeon: "Crypt", points: null, fastest: 500, sameRun: true }]);
    expect(dungeonBests(null)).toEqual([]);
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
