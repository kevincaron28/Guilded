import { afterEach, describe, expect, it, vi } from "vitest";
import { bossWords, dungeonRange, dungeonRunsUrl, fetchScoring, openBracket, parseDungeonList, parseDungeonRuns, parseScoring, placeWords, scalePercent } from "./leaderboards";
import { parseStanding } from "./me/characterData";
import type { BoardBracket } from "./publicApi";
import { MORE, TABS, sectionTab } from "./stats/sections";

afterEach(() => { vi.unstubAllGlobals(); });
const bracket = (key: string, names: string[], guilds: string[] = []): BoardBracket => ({ key, name: `Levels ${key}`, characters: names.map((name, i) => ({ rank: i + 1, name, realm: null, className: null, role: null, points: 1, guild: null })),
  guilds: guilds.map((name, i) => ({ rank: i + 1, id: name, name, slug: null, points: 1, rated: 1 })) });

describe("the leaderboard upgrades on the phone", () => {
  it("has the website's five tabs, with the rest under More", () => {
    expect(TABS).toHaveLength(5);
    expect(TABS.filter((tab) => tab !== "more").map((tab) => sectionTab(tab as "players"))).toEqual(["overview", "dungeons", "players", "guilds"]);
    expect(MORE.map(sectionTab)).toEqual(MORE.map(() => "more"));
  });

  it("opens a ranking on the highest level range that has anyone, or on the one picked", () => {
    const boards = [bracket("15-29", ["A"]), bracket("45-59", ["B"]), bracket("60", [])];
    expect(openBracket(boards, null)?.key).toBe("45-59");
    expect(openBracket(boards, "15-29")?.key).toBe("15-29");
    expect(openBracket(boards, "60")?.key).toBe("60");
    expect(openBracket([...boards.slice(0, 2), bracket("60", [], ["Guild"])], null)?.key).toBe("60");
    expect(openBracket([bracket("15-29", [])], null)?.key).toBe("15-29");
    expect(openBracket([], null)).toBeUndefined();
  });

  it("reads the dungeon list and opens it on the highest range with a dungeon", () => {
    const list = parseDungeonList({ season: "Season 2", brackets: [{ key: "15-29", name: "Levels 15–29" }, { key: "45-59", name: "Levels 45–59" }, { key: "60", name: "Level 60" }], dungeons: [
      { instanceId: 329, wing: "strat-live", name: "Stratholme: Main Gate", bracket: "45-59", runs: 12, record: { runId: "r", durationSec: 1500, players: ["Aye", 3] } },
      { instanceId: 389, wing: null, name: "Ragefire Chasm", bracket: "15-29", runs: 1, record: null }, { name: "No id" }, null] });
    expect(list.dungeons).toEqual([{ instanceId: 329, wing: "strat-live", name: "Stratholme: Main Gate", bracket: "45-59", runs: 12, record: { durationSec: 1500, players: ["Aye"] } },
      { instanceId: 389, wing: null, name: "Ragefire Chasm", bracket: "15-29", runs: 1, record: null }]);
    expect(dungeonRange(list, null)).toBe("45-59");
    expect(dungeonRange(list, "15-29")).toBe("15-29");
    expect(dungeonRange(list, "60")).toBe("45-59");
    expect(() => parseDungeonList({ dungeons: "x" })).toThrow();
  });

  it("reads a dungeon's runs with the score in words, and drops what it does not understand", () => {
    const runs = parseDungeonRuns({ season: "Season 2", instanceId: 289, wing: null, total: 2, wings: [{ key: "a" }, {}], runs: [
      { runId: "r1", rank: 1, points: 342, dungeon: "Scholomance", durationSec: 1700, endedAt: "2026-12-20T00:00:00Z", bosses: { killed: 8, total: 10 }, targetSec: 3400, pace: "28:20 faster than the target", notes: ["2 skipped bosses add 4:00."],
        players: [{ name: "Aye", className: "Priest", role: "HEALER" }, { name: "Hidden player", className: null, role: null, hidden: true }, {}] },
      { runId: "r2", rank: null, points: null, durationSec: 5000 }, { rank: 3 }] });
    expect(runs.wings).toEqual([{ key: "a", name: "a" }]);
    expect(runs.runs.map((run) => [run.runId, run.points, run.pace, run.notes.length])).toEqual([["r1", 342, "28:20 faster than the target", 1], ["r2", null, null, 0]]);
    expect(runs.runs[0]!.players.map((p) => p.hidden)).toEqual([false, true]);
    expect(bossWords(runs.runs[0]!.bosses, "en")).toBe("8 of 10 bosses");
    expect(bossWords({ killed: 10, total: 10 }, "fr")).toBe("les 10 boss");
    expect(bossWords(runs.runs[1]!.bosses, "en")).toBeNull();
    expect(() => parseDungeonRuns({})).toThrow();
    expect(runs).not.toHaveProperty("times");
  });

  it("reads the season titles and the time each score needs, and leaves them out for an older server", () => {
    const runs = { season: "Season 3", instanceId: 289, runs: [], times: [{ points: 200, seconds: 2700 }, { points: 400, seconds: 1350, review: false }, { points: 1 }, "x"], timesEstimate: true };
    expect(parseDungeonRuns(runs)).toMatchObject({ times: [{ points: 200, seconds: 2700 }, { points: 400, seconds: 1350 }], estimate: true });
    expect(parseScoring({ formula: "x", titles: [{ key: "timetamer", name: "Timetamer", goals: [{ bracket: "Level 60", points: 1600 }] }, { key: "crown", name: "Guilded Crown", goals: [] }, {}] }).titles)
      .toEqual([{ name: "Timetamer", goals: [{ bracket: "Level 60", points: 1600 }] }, { name: "Guilded Crown", goals: [] }]);
    expect(parseScoring({ formula: "x" })).not.toHaveProperty("titles");
    const rank = { key: "60", name: "Level 60", rank: 1, points: 1250, of: 40 };
    const standing = (extra: object) => parseStanding({ season: "Season 3", player: { brackets: [{ ...rank, ...extra }], runs: [] } })!.brackets[0];
    expect(standing({ title: { key: "deepwalker", name: "Deepwalker" }, nextTitle: { key: "timetamer", name: "Timetamer", points: 1600 } })).toEqual({ ...rank, title: "Deepwalker", nextTitle: { name: "Timetamer", points: 1600 } });
    expect(standing({ title: null, nextTitle: null })).toEqual(rank);
  });

  it("asks for one dungeon, wing and season by name, and for nothing it was not given", () => {
    expect(dungeonRunsUrl("https://guildedwow.com", "fr")).toBe("https://guildedwow.com/leaderboards/dungeon-runs.json?lang=fr");
    expect(dungeonRunsUrl("https://guildedwow.com", "en", { season: "s1", dungeon: 329, wing: "strat live" })).toBe("https://guildedwow.com/leaderboards/dungeon-runs.json?lang=en&season=s1&dungeon=329&wing=strat+live");
    expect(dungeonRunsUrl("https://guildedwow.com", "en", { dungeon: 329, wing: null })).toBe("https://guildedwow.com/leaderboards/dungeon-runs.json?lang=en&dungeon=329");
  });

  it("reads what a score means, with or without an example", async () => {
    const body = { season: "Season 2", intro: "Each dungeon has a target time.", formula: "Score = …", scale: { min: 50, target: 200, max: 400 }, steps: [{ label: "Right on the target", points: 200 }, {}],
      example: { runId: "r", dungeon: "Scholomance", points: 300, pace: "10:00 faster than the target", durationSec: 1, targetSec: 2 }, best: ["Level 60: your best 8 routes count"], targets: [{ bracket: "Level 60", dungeons: [{ name: "Scholomance", levels: "58–60", targetSec: 3400 }] }] };
    const asked: string[] = []; vi.stubGlobal("fetch", vi.fn(async (url: string) => { asked.push(url); return new Response(JSON.stringify(body), { status: 200 }); }));
    expect(await fetchScoring("https://guildedwow.com", "fr")).toMatchObject({ steps: [{ label: "Right on the target", points: 200 }], example: { points: 300 }, targets: [{ bracket: "Level 60" }] });
    expect(asked[0]).toBe("https://guildedwow.com/leaderboards/scoring.json?lang=fr");
    expect(parseScoring({ formula: "x", example: null })).toMatchObject({ example: null, scale: { min: 50, target: 200, max: 400 }, steps: [], best: [], targets: [] });
    expect(() => parseScoring({})).toThrow();
  });

  it("writes a place and a score's spot on the bar like the website", () => {
    expect([placeWords(1, 1132, "en"), placeWords(2, 40, "en"), placeWords(12, 40, "en"), placeWords(23, 40, "en")]).toEqual(["1st of 1,132", "2nd of 40", "12th of 40", "23rd of 40"]);
    expect([placeWords(1, 1132, "fr"), placeWords(3, 40, "fr")]).toEqual(["1er sur 1\u00a0132", "3e sur 40"]);
    expect([scalePercent(50), scalePercent(200), scalePercent(400), scalePercent(900)]).toEqual([0, 42.9, 100, 100]);
  });

  it("reads the runs a player's score adds up and the easiest next points, and neither from an older server", () => {
    const row = { key: "60", name: "Level 60", rank: 1, points: 646, of: 1132 };
    const standing = parseStanding({ season: "Season 2", player: { brackets: [{ ...row, counted: [{ runId: "a", dungeon: "Scholomance", points: 342, durationSec: 1700 }, { points: 3 }] }], runs: [], next: "Most within reach: Maraudon." } })!;
    expect(standing.brackets[0]!.counted).toEqual([{ runId: "a", dungeon: "Scholomance", points: 342, durationSec: 1700 }]);
    expect(standing.next).toBe("Most within reach: Maraudon.");
    const older = parseStanding({ season: "Season 2", player: { brackets: [row], runs: [] } })!;
    expect(older.brackets[0]).toEqual(row);
    expect(older.next).toBeUndefined();
  });
});
