import { describe, expect, it } from "vitest";
import { createLeaderboardPages, HUB_PODIUM_MIN, oneReportMark, type LeaderRun, type LeaderboardStore } from "../src/services/public-leaderboard.js";
import { loadPvpData, zoneStats, type PvpData, type PvpWorldRow } from "../src/services/leaderboard-pvp.js";
import { zoneNamesById } from "../src/services/pvp-zones.js";
import { weekKeyOf } from "../src/services/world-pvp.js";
import { levelBoardBody, levelBoardJson, loadReachedAt, withReachedDates, type LevelRow } from "../src/services/public-levels.js";
import { createWebApp, type WebResponse } from "../src/services/web-app.js";
import { memoryWebStore } from "./helpers/memory-web-store.js";

// Code queue item 3 (audit 3 Dec 2026, docs/plans/AUDIT_2026-12-03_LEADERBOARDS.md): the "1 report" mark, reached-60 dates, folded quiet
// duel and PvP cards on the overview, and named unknown PvP zones.

const NOW = new Date("2026-12-10T20:00:00Z");
const week = weekKeyOf(NOW);
const t = (en: string, fr: string) => en || fr;
const tFr = (_en: string, fr: string) => fr;

describe("the 1 report mark", () => {
  it("marks a record that rests on one upload, in English and French, and nothing for an agreed run", () => {
    expect(oneReportMark({ t }, { confirmations: 1 })).toContain(">1 report<");
    expect(oneReportMark({ t: tFr }, { confirmations: 1 })).toContain(">1 rapport<");
    expect(oneReportMark({ t }, { confirmations: 2 })).toBe("");
    expect(oneReportMark({ t }, { confirmations: 5 })).toBe("");
  });
});

describe("PvP zones outside the catalogue", () => {
  it("names a zone from the zone tables, else Unknown zone (id), never Map id", () => {
    expect(zoneNamesById(1434).en).toBe("Stranglethorn Vale");
    expect(zoneNamesById(2548)).toEqual({ en: "Riverglades", fr: "Riverglades" });
    expect(zoneNamesById(99_999)).toEqual({ en: "Unknown zone (99999)", fr: "Zone inconnue (99999)" });
  });

  it("shows an unknown map id as Unknown zone in the zone list, in both languages", async () => {
    const weekRows = [{ memberId: "d", guildId: "g1", kills: 0, deaths: 2, defends: 0, helped: 0 }];
    const total = weekRows.map((r) => ({ memberId: r.memberId, guildId: r.guildId, _sum: { kills: 0, deaths: 2, defends: 0, helped: 0 } }));
    const database = { worldPvpWeek: { findMany: async () => weekRows, groupBy: async () => total }, battlegroundReport: { findMany: async () => [] }, guildHelpCall: { findMany: async () => [] },
      character: { findMany: async () => [{ memberId: "d", name: "Lebowski", displayName: null, realm: "", className: "Priest", level: 43 }] },
      worldPvpEvent: { groupBy: async () => [{ memberId: "d", guildId: "g1", mapId: 99_999, kind: "death", weekKey: week, _count: { _all: 2 } }], findMany: async () => [] } };
    const loaded = await loadPvpData(database as never, ["g1"], "forever", NOW);
    const zone = zoneStats(loaded, { className: null, band: null, period: "week", mode: null }).find((z) => z.deaths === 2);
    expect(zone?.en).toBe("Unknown zone (99999)");
    expect(zone?.fr).toBe("Zone inconnue (99999)");
    expect(JSON.stringify(loaded)).not.toContain("Map 99999");
  });
});

describe("reached-60 dates on the race to 60", () => {
  const guild = { id: "g1", name: "Quebec Gold", slug: "quebec-gold" };
  const row = (name: string, level: number, source: LevelRow["source"] = "confirmed"): LevelRow => ({ name, realm: "", level, className: "Mage", guild, source });
  const early = new Date("2026-11-20T10:00:00Z"), late = new Date("2026-11-28T10:00:00Z");

  it("dates the level 60 rows Guilded saw and orders them by arrival, never dating Blizzard's first-name rows", () => {
    const rows = [row("Zed", 60), row("Amy", 60), row("Bob", 60), row("Kev", 60, "armory"), row("Low", 42)];
    const reached = new Map([["g1|zed", early], ["g1|bob", late], ["g1|kev", early], ["g1|low", early]]);
    const out = withReachedDates(rows, reached, "forever");
    expect(out.map((r) => r.name)).toEqual(["Zed", "Bob", "Amy", "Kev", "Low"]);
    expect(out[0]!.reachedAt).toEqual(early);
    expect(out.find((r) => r.name === "Kev")!.reachedAt).toBeUndefined();
    expect(out.find((r) => r.name === "Low")!.reachedAt).toBeUndefined();
    expect(withReachedDates(rows, new Map(), "forever")).toBe(rows);
  });

  it("shows the Reached 60 column and the JSON field only when a date is known", () => {
    const board = { rows: withReachedDates([row("Zed", 60), row("Amy", 59)], new Map([["g1|zed", early]]), "forever"), builtAt: NOW };
    const html = levelBoardBody(board, { t, lang: "en" }, { className: null, guild: null });
    expect(html).toContain("<th>Reached 60</th>");
    expect(html).toContain(`<time datetime="${early.toISOString()}">`);
    expect(levelBoardBody(board, { t: tFr, lang: "fr" }, { className: null, guild: null })).toContain("<th>60 atteint le</th>");
    const json = levelBoardJson(board) as { characters: { name: string; reached60At?: string }[] };
    expect(json.characters[0]).toMatchObject({ name: "Zed", reached60At: early.toISOString() });
    expect(json.characters[1]!.reached60At).toBeUndefined();
    const none = levelBoardBody({ rows: [row("Amy", 59)], builtAt: NOW }, { t, lang: "en" }, { className: null, guild: null });
    expect(none).not.toContain("Reached 60");
  });

  it("reads the Hall of Fame first, then the race board, skips removed entries and survives a failed read", async () => {
    const calls: unknown[] = [];
    const db = {
      levelRaceEntry: { findMany: async (args: unknown) => { calls.push(args); return [{ guildId: "g1", nameKey: "zed", reachedMaxAt: late }, { guildId: "g1", nameKey: "amy", reachedMaxAt: late }]; } },
      raceHallEntry: { findMany: async (args: unknown) => { calls.push(args); return [{ guildId: "g1", nameKey: "zed", reachedAt: early }]; } }
    };
    const map = await loadReachedAt(db as never, ["g1"]);
    expect(map.get("g1|zed")).toEqual(early);
    expect(map.get("g1|amy")).toEqual(late);
    expect(JSON.stringify(calls)).toContain('"removed":false');
    const broken = { raceHallEntry: { findMany: async () => { throw new Error("down"); } } };
    expect((await loadReachedAt(broken as never, ["g1"])).size).toBe(0);
    expect((await loadReachedAt({}, ["g1"])).size).toBe(0);
  });
});

describe("the overview folds quiet duel and PvP cards", () => {
  const person = (name: string, kills: number): PvpWorldRow => ({ key: name.toLowerCase(), name, short: name, realm: "Doomhowl", className: "Rogue", level: 60, guildId: "g1", kills, deaths: 1, defends: 0, helped: 0 });
  const pvp = (rows: PvpWorldRow[]): PvpData => ({ weekKey: week, week: rows, total: rows, games: [], calls: [] });
  const run: LeaderRun = {
    runId: "r1", instanceId: 389, dungeonName: "Ragefire Chasm", durationSec: 1500, endedAt: new Date("2026-12-09T20:00:00Z"), deaths: 0, bracket: "15-29", season: "2026-Q4", confirmations: 1, routeKey: null, difficultyId: 0,
    evidence: { startedAt: new Date("2026-12-09T19:30:00Z"), completedBy: "final boss", encounters: [] },
    players: [{ character: "Dara", realm: "Doomhowl", className: "Rogue", role: "DPS", level: 20, minLevel: 20, presentSec: 1500 }]
  };
  const hub = async (data: PvpData) => {
    const store: LeaderboardStore = {
      async runs() { return [run]; }, async characterRuns() { return []; }, async guilds() { return [{ id: "g1", name: "Quebec Gold", publicSlug: "quebec-gold" }]; },
      async guildRuns() { return [run]; }, async guildRoster() { return ["dara"]; }, async globalDuelRows() { return []; }, async pvp() { return data; }
    };
    const pages = createLeaderboardPages({ store, personal: null, now: () => NOW });
    const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => NOW });
    const url = new URL("/leaderboards/?lang=en", "https://guildedwow.com");
    return ((await app.respond({ method: "GET", path: url.pathname, query: url.searchParams, headers: {} })) as WebResponse).body as string;
  };

  it("folds a duel ladder with no podium and a PvP week with too few players into one line of links", async () => {
    const body = await hub(pvp([person("Dara", 3)]));
    expect(HUB_PODIUM_MIN).toBe(3);
    expect(body).toContain("Just getting started:");
    expect(body).not.toContain("PvP this week");
    expect(body).not.toContain("Latest duels");
    expect(body).not.toContain("No duel yet");
    expect(body).toMatch(/hub-folded[^]*\/leaderboards\/duels\/[^]*\/leaderboards\/pvp\//);
  });

  it("shows the PvP card once its podium is full", async () => {
    const body = await hub(pvp([person("Dara", 5), person("Corvin", 4), person("Edda", 3)]));
    expect(body).toContain("PvP this week");
    expect(body).toContain("Just getting started:");
    expect(body).not.toMatch(/hub-folded[^<]*(?:<a[^>]*>[^<]*<\/a>[^<]*)*<a href="[^"]*\/leaderboards\/pvp\//);
  });

  it("marks a record broken this week that rests on one report", async () => {
    const body = await hub(pvp([]));
    expect(body).toMatch(/Records broken this week[^]*1 report/);
  });
});
