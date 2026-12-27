import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, getJsonBounded } from "./api";
import { fetchBoards, fetchDuels, fetchCharacterSheet, parseBoards, parseCharacterSheet, parseDuels, parseSeasons, shortBracket } from "./publicApi";

afterEach(() => (vi.unstubAllGlobals(), vi.useRealTimers()));
const answer = (body: unknown, status = 200) => vi.fn().mockImplementation(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));

describe("public boards and duels", () => {
  it("reads the seasons the server lists and ignores malformed ones", () => {
    expect(parseSeasons([{ id: "s1", label: "Season 1" }, { id: "s2" }, { label: "no id" }, null, "x"])).toEqual([{ id: "s1", label: "Season 1" }, { id: "s2", label: "s2" }]);
    expect(parseSeasons(undefined)).toEqual([]);
  });
  it("keeps the season fields of the boards and works with an older server that sends none", () => {
    const boards = parseBoards({ season: "Season 1", seasonId: "season-1", seasons: [{ id: "season-1", label: "Season 1" }], brackets: [{ key: "60", name: "Level 60", characters: [], guilds: [] }] });
    expect(boards).toMatchObject({ season: "Season 1", seasonId: "season-1", seasons: [{ id: "season-1", label: "Season 1" }] });
    expect(parseBoards({ season: "S", brackets: [] })).toMatchObject({ seasonId: "", seasons: [] });
  });
  it("asks the server for the chosen season", async () => {
    const fetchMock = answer({ season: "S", brackets: [] });
    vi.stubGlobal("fetch", fetchMock);
    await fetchBoards("https://guildedwow.com", "fr", "season-1");
    expect(String(fetchMock.mock.calls[0]![0])).toBe("https://guildedwow.com/leaderboards/boards.json?lang=fr&limit=50&dungeons=1&season=season-1");
    await fetchBoards("https://guildedwow.com", "en");
    expect(String(fetchMock.mock.calls[1]![0])).toBe("https://guildedwow.com/leaderboards/boards.json?lang=en&limit=50&dungeons=1");
  });
  it("reads the duel ladder and asks for a season with ?when=", async () => {
    const body = { season: "2026-12", seasons: [{ id: "2026-12", label: "December 2026" }], duels: 12, players: [
      { rank: 1, name: "Aldric", realm: "Kronos", className: "Warrior", level: 60, guild: "QG", rating: 1620, ranked: true, wins: 9, losses: 3, winRate: 0.75, streak: 2 }, { name: "" }, { rank: null, name: "Newbie", rating: 1500, ranked: false }
    ] };
    expect(parseDuels(body).players.map((p) => [p.rank, p.name, p.ranked])).toEqual([[1, "Aldric", true], [null, "Newbie", false]]);
    const fetchMock = answer(body);
    vi.stubGlobal("fetch", fetchMock);
    expect((await fetchDuels("https://guildedwow.com", "en", "2026-11"))?.duels).toBe(12);
    expect(String(fetchMock.mock.calls[0]![0])).toBe("https://guildedwow.com/leaderboards/duels.json?lang=en&when=2026-11");
  });
  it("returns null while the ladder is closed (404) and throws for other failures", async () => {
    vi.stubGlobal("fetch", answer({ error: "not found" }, 404));
    expect(await fetchDuels("https://guildedwow.com", "en")).toBeNull();
    vi.stubGlobal("fetch", answer({ error: "down" }, 503));
    await expect(fetchDuels("https://guildedwow.com", "en")).rejects.toBeInstanceOf(ApiError);
  });
});

describe("bounded public requests", () => {
  it("turns an error status or a body that is not JSON into an ApiError", async () => {
    vi.stubGlobal("fetch", answer("nope", 500));
    await expect(getJsonBounded("https://x/y.json")).rejects.toMatchObject({ status: 500 });
    vi.stubGlobal("fetch", answer("<html>", 200));
    await expect(getJsonBounded("https://x/y.json")).rejects.toMatchObject({ status: 502 });
    vi.stubGlobal("fetch", answer({ ok: true }));
    expect(await getJsonBounded("https://x/y.json")).toEqual({ ok: true });
  });
  it("gives up on a stalled connection instead of spinning forever", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => { init.signal?.addEventListener("abort", () => reject(new Error("aborted"))); })));
    const pending = expect(getJsonBounded("https://x/y.json")).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(15_001);
    await pending;
  });
});

describe("shortBracket", () => {
  it("keeps the level range for the one-line picker", () => {
    expect(shortBracket("Levels 15–29")).toBe("15–29");
    expect(shortBracket("Niveaux 45–59")).toBe("45–59");
    expect(shortBracket("Level 60")).toBe("60");
    expect(shortBracket("Endgame")).toBe("Endgame");
  });
});

describe("armory character sheet", () => {
  const body = { sheet: { name: "Aldric Stone", level: 60, className: "Paladin", figure: "/leaderboards/character/x/figure.webp", fetchedAt: "2026-12-10T00:00:00Z",
    gear: [{ slot: "HEAD", itemId: 1, name: "Helm", quality: "EPIC", enchants: ["+8 Stats", 5], level: 66, iconUrl: "/i/1.jpg" }, { slot: "BOGUS", name: "x" }, { slot: "NECK", name: "" }, { slot: "BACK", itemId: 2, name: "Cloak", quality: "weird" }],
    specs: [{ name: "Holy", points: 31, talents: [{ name: "Divine Favor", rank: 1, spellId: 5 }, { rank: 2 }] }, { points: 3 }],
    stats: [{ key: "armor", value: 3000 }, { key: "nope", value: 1 }, { key: "dodge", value: "x" }], professions: [{ name: "Mining", skill: 300, max: 300 }, {}], pvp: { honorableKills: 12, rank: null } } };
  it("keeps good rows, drops malformed ones and unwraps the sheet", () => {
    const s = parseCharacterSheet(body)!;
    expect(s.gear.map((g) => [g.slot, g.quality])).toEqual([["HEAD", "EPIC"], ["BACK", "COMMON"]]);
    expect(s.gear[0]!.enchants).toEqual(["+8 Stats"]);
    expect(s.specs).toEqual([{ name: "Holy", points: 31, talents: [{ name: "Divine Favor", rank: 1, spellId: 5 }] }]);
    expect(s.stats).toEqual([{ key: "armor", value: 3000 }]);
    expect(s.professions).toHaveLength(1);
    expect(s.pvp).toEqual({ honorableKills: 12, rank: null });
    expect(s.figure).toBe("/leaderboards/character/x/figure.webp");
  });
  it("is null for nothing and for a foreign figure address", () => {
    expect(parseCharacterSheet({ sheet: null })).toBeNull();
    expect(parseCharacterSheet("x")).toBeNull();
    expect(parseCharacterSheet({ name: "A", figure: "//evil.example/x.webp" })!.figure).toBeNull();
  });
  it("answers null on 404", async () => {
    vi.stubGlobal("fetch", answer({ sheet: null }, 404));
    expect(await fetchCharacterSheet("https://guildedwow.com", "Aldric Stone")).toBeNull();
  });
});

describe("(10.0) role grade boards", () => {
  it("reads the website's roles.json and colours grades like the website", async () => {
    const { parseRoleBoard, gradeColor } = await import("./publicApi");
    const board = parseRoleBoard({ role: "tank", rules: { minCohort: 20, minDungeons: 3 }, players: [{ rank: 1, name: "Aye", class: "WARRIOR", guild: "Quebec Gold", grade: 87.5, best: 99, dungeons: 4 }, { rank: 2 }] });
    expect(board).toEqual({ role: "tank", minCohort: 20, minDungeons: 3, players: [{ rank: 1, name: "Aye", className: "WARRIOR", guild: "Quebec Gold", grade: 87.5, best: 99, dungeons: 4 }] });
    expect(parseRoleBoard({ role: "x", players: [] }).role).toBe("dps");
    // (27 December 2026) Role grades are beta: the site's line in both languages, or none when it sends no complete one.
    expect(parseRoleBoard({ role: "dps", players: [], betaNote: { en: "Beta: soon tuned.", fr: "Bêta : bientôt ajusté." } }).betaNote).toEqual({ en: "Beta: soon tuned.", fr: "Bêta : bientôt ajusté." });
    expect(parseRoleBoard({ role: "dps", players: [], betaNote: { en: "Beta only" } }).betaNote).toBeUndefined();
    expect(() => parseRoleBoard(null)).toThrow();
    expect([100, 99.5, 96, 80, 60, 30, 3].map(gradeColor)).toEqual(["#e5cc80", "#e268a8", "#ff8000", "#a335ee", "#0070ff", "#1eff00", "#9d9d9d"]);
  });
});

describe("each dungeon's board (page review 18)", () => {
  it("reads the dungeons part and nothing from an older server", async () => {
    const { parseBoards } = await import("./publicApi");
    expect(parseBoards({ season: "S1", brackets: [] }).dungeons).toBeUndefined();
    const boards = parseBoards({ season: "S1", brackets: [], dungeons: [
      { instanceId: 36, name: "The Deadmines", runs: 12, bestSec: 1500, fastest: [{ runId: "r1", durationSec: 1500, endedAt: "2026-12-20T00:00:00Z", players: [{ name: "Aelira", className: "Priest" }, { bad: 1 }] }, { durationSec: 3 }] },
      { name: "No id" }
    ] });
    expect(boards.dungeons).toEqual([{ instanceId: 36, name: "The Deadmines", runs: 12, bestSec: 1500, fastest: [{ runId: "r1", durationSec: 1500, endedAt: "2026-12-20T00:00:00Z", players: [{ name: "Aelira", className: "Priest" }] }] }]);
  });
});
