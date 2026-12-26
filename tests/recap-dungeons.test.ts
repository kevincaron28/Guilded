import { describe, expect, it } from "vitest";
import { publicRecap, recapSection } from "../src/services/guild-page-recap.js";
import { guildPageStats } from "../src/services/guild-public-stats.js";
import { NOBODY_HIDDEN } from "../src/services/profile-privacy.js";
import type { LeaderRun } from "../src/services/public-leaderboard.js";
import { publicRules } from "../src/services/public-score.js";
import { recapDungeonName, recapRecords, wholeRun, type RecapHighlightRow } from "../src/services/recap-dungeons.js";
import { weeklyReport } from "../src/services/weekly-report.js";
import { characterKey } from "../companion/character-identity.mjs";

// Roadmap WS7: the guild page's recap of 15-22 December 2026 showed Dire Maul in 4:01 and Blackmaw Hold in 4:42. Both are real runs of
// 21 December: the first killed 1 of Dire Maul North's 2 bosses, the second 1 of Blackmaw Hold's 5. The other runs here are made up.

const NOW = new Date("2026-12-23T12:00:00Z");
const END = new Date("2026-12-21T20:00:00Z");
const kill = (id: number, name: string) => ({ id, name, success: true, kind: "boss", at: Math.floor(END.getTime() / 1000) - 5 });
const NORTH = [kill(366, "Captain Kromcrush"), kill(368, "King Gordok")];
const EAST = [kill(343, "Zevrim Thornhoof"), kill(344, "Hydrospawn"), kill(345, "Lethtendris"), kill(346, "Alzzin the Wildshaper")];
const BLACKMAW = [kill(3315, "Withermaw"), kill(3316, "Impaan the Imprisoner"), kill(3327, "Elder Shaman Bloodmane"), kill(3322, "Bonesnout the Unbroken"), kill(3334, "Varrox Bleakhoof")];
const RAGEFIRE = [kill(430, "Oggleflint"), kill(431, "Taragaman the Hungerer"), kill(433, "Bazzalan")];

const run = (runRef: string, instanceId: number, dungeonName: string, durationSec: number, encounters: unknown[], names: string[], over: { level?: number; completedBy?: string } = {}) => ({
  runRef, instanceId, dungeonName, difficultyId: 0, state: "COMPLETED", durationSec, completedBy: over.completedBy ?? "final boss",
  startedAt: new Date(END.getTime() - durationSec * 1000), endedAt: END, createdAt: END, reviewedAt: null,
  competitionData: { encounters, players: names.map((name) => ({ name, level: over.level ?? 60, minLevel: over.level ?? 60 })) },
  players: names.map((character) => ({ character, memberId: null, inGuild: true, presentSec: durationSec }))
});

const none = async () => [];
const report = (runs: unknown[], highlights: RecapHighlightRow[] = [], gameEdition = "forever") => weeklyReport({
  guild: { findUnique: async () => ({ gameEdition }) },
  raid: { findMany: none, findFirst: async () => null }, lootAward: { findMany: none }, epgpTransaction: { aggregate: async () => ({ _sum: { epAmount: 0 } }), findMany: none },
  member: { count: async () => 0, findFirst: async () => null }, application: { count: async () => 0 }, dungeonPointTransaction: { findMany: none },
  dungeonRun: { findMany: async () => runs }, dungeonHighlight: { findMany: async () => highlights },
  officialSeason: { findMany: async () => [{ number: 1, name: "Season 1", startsAt: new Date("2026-11-04T23:00:00Z"), rules: null }, { number: 2, name: "Season 2", startsAt: new Date("2026-12-09T23:00:00Z"), rules: null }] }
} as never, "g1", NOW);

describe("weekly recap: fastest clears are full clears", () => {
  const skipped = [
    run("dm-skip", 429, "Dire Maul", 241, [NORTH[1]], ["Ostid", "Asdfg", "Cctv", "Villain"]),
    run("bh-skip", 2974, "Blackmaw Hold", 282, [BLACKMAW[4]], ["Shawir", "Elgrone", "Im", "Kop", "Moving"])
  ];

  it("leaves out the real 4:01 Dire Maul and 4:42 Blackmaw Hold runs, and still counts them as clears", async () => {
    const week = await report(skipped);
    expect(week.dungeons.fastest).toEqual([]);
    expect(week.dungeons.completed).toBe(2);
  });

  it("shows the week's best full clear instead, one row per wing", async () => {
    const week = await report([...skipped,
      run("bh-full", 2974, "Repaire des Noiregueules", 2110, BLACKMAW, ["Shawir", "Kop"]),
      run("bh-slow", 2974, "Blackmaw Hold", 2700, BLACKMAW, ["Im"]),
      run("bh-hand", 2974, "Blackmaw Hold", 60, BLACKMAW, ["Im"], { completedBy: "manual" })
    ]);
    expect(week.dungeons.fastest).toEqual([{ dungeon: "Blackmaw Hold", durationSec: 2110, players: ["Kop", "Shawir"] }]);
    const html = recapSection(publicRecap(week, NOBODY_HIDDEN, true)!, "en", (text) => text);
    expect(html).toContain('<td>Blackmaw Hold</td><td class="num">35:10</td>');
    expect(html).not.toContain("4:42");
    expect(html).not.toContain("4:01");
  });

  it("leaves out a level 60 carry through a low dungeon the season rates, like the record beside it", async () => {
    const runs = [run("rfc-carry", 389, "Ragefire Chasm", 420, RAGEFIRE, ["Big", "Small"]), run("rfc", 389, "Ragefire Chasm", 1300, RAGEFIRE, ["Kev", "Amy"], { level: 16 })];
    const times = async (edition: string) => (await report(runs, [], edition)).dungeons.fastest.map((row) => [row.dungeon, row.durationSec]);
    expect(await times("forever")).toEqual([["Ragefire Chasm", 1300]]);
    // The seasons rate WoW Forever only.
    expect(await times("classic-era")).toEqual([["Ragefire Chasm", 420]]);
  });

  it("tells a whole run from a skip, names the wing, and lets a run it cannot judge pass", () => {
    const north = { instanceId: 429, dungeonName: "Hache-tripes", completedBy: "final boss", competitionData: { encounters: NORTH } };
    expect(wholeRun(north)).toBe(true);
    expect(wholeRun({ ...north, competitionData: { encounters: [NORTH[1]] } })).toBe(false);
    expect(recapDungeonName(north)).toBe("Dire Maul: North");
    expect(recapDungeonName({ ...north, competitionData: { encounters: EAST } })).toBe("Dire Maul: East");
    expect(recapDungeonName({ ...north, competitionData: null })).toBe("Dire Maul");
    expect(wholeRun({ ...north, competitionData: null })).toBe(true);
    expect(wholeRun({ completedBy: null })).toBe(true);
  });
});

describe("weekly recap: records and firsts", () => {
  const row = (kind: string, instanceId: number, dungeonName: string, valueSec: number, previousSec: number | null, encounters: unknown[], label: string | null = null): RecapHighlightRow =>
    ({ kind, label, valueSec, previousSec, dungeonName, instanceId, difficultyId: 0, run: { completedBy: "final boss", competitionData: { encounters } } });
  const ARMORY = [kill(448, "Herod")];
  const MAIN = [kill(472, "The Unforgiven"), kill(474, "Timmy the Cruel"), kill(475, "Cannon Master Willey"), kill(476, "Malor the Zealous"), kill(477, "Archivist Galford"), kill(478, "Balnazzar")];
  // The recap's own order that week (upload order), with the two sides of Stratholme under one name and one Armory record twice.
  const week = [
    row("boss", 229, "Blackrock Spire", 27, 33, [kill(267, "Highlord Omokk"), kill(275, "Overlord Wyrmthalak")], "Highlord Omokk"),
    row("clear", 329, "Stratholme", 1655, 1770, MAIN),
    row("clear", 189, "Scarlet Monastery: Armory", 716, 770, ARMORY),
    row("clear", 189, "Scarlet Monastery: Armory", 619, 716, ARMORY),
    row("clear", 429, "Dire Maul", 241, 1736, [NORTH[1]])
  ];

  it("lists each record once, in order, with its wing, and never one from a run that skipped bosses", () => {
    const records = recapRecords(week);
    expect(records.map((item) => [item.kind, item.routeKey, item.valueSec, item.previousSec])).toEqual([
      ["clear", "189:armory", 619, 770], ["clear", "329:main", 1655, 1770], ["boss", "229:lower", 27, 33]
    ]);
  });

  it("keeps the two sides of a shared map apart and rows stored without their run as they are", () => {
    const sides = recapRecords([row("clear", 429, "Dire Maul", 2000, 2100, NORTH), row("clear", 429, "Dire Maul", 2900, 3000, EAST)]);
    expect(sides.map((item) => item.routeKey)).toEqual(["429:east", "429:north"]);
    expect(recapRecords([{ kind: "clear", label: null, valueSec: 600, previousSec: 700, dungeonName: "Deadmines", instanceId: 36 }]))
      .toEqual([{ kind: "clear", dungeonName: "Deadmines", instanceId: 36, valueSec: 600, previousSec: 700 }]);
  });

  it("prints them on the guild page with the wing's name", async () => {
    const html = recapSection(publicRecap(await report([], week), NOBODY_HIDDEN, true)!, "en", (text) => text);
    expect(html).toContain("Guild record · Scarlet Monastery: Armory <strong>10:19</strong> <span class=\"tag\">(was 12:50)</span>");
    expect(html).toContain("Guild record · Stratholme: Main Gate <strong>27:35</strong>");
    expect(html).toContain("Fastest Highlord Omokk kill · Lower Blackrock Spire <strong>0:27</strong>");
    expect(html).not.toContain("11:56</strong>");
    expect(html).not.toContain("Dire Maul");
  });
});

describe("leaderboard guild page", () => {
  it("gives a dungeon with no target the best full clear as its time, not the 4:42 skip run", () => {
    const player = { character: "Shawir", realm: "Doomhowl", className: "Druid", role: "HEALER", level: 60 };
    const leader = (runId: string, durationSec: number, encounters: unknown[]): LeaderRun => ({
      runId, instanceId: 2974, dungeonName: "Blackmaw Hold", durationSec, endedAt: END, deaths: 0, bracket: "60", season: "2026-Q4", confirmations: 1, routeKey: "2974", difficultyId: 0,
      evidence: { startedAt: new Date(END.getTime() - durationSec * 1000), completedBy: "final boss", encounters }, players: [{ ...player, minLevel: 60, presentSec: durationSec }]
    });
    const runs = [leader("skip", 282, [BLACKMAW[4]]), leader("full", 2110, BLACKMAW)];
    const roster = [characterKey("Shawir", "Doomhowl", "forever")];
    const season = { ...publicRules(), evidencePolicy: "current-v1" as const };
    expect(guildPageStats(runs, roster, season, runs).dungeons[0]).toMatchObject({ runs: 2, bestSec: 2110, bestRunId: "full", record: false });
    expect(guildPageStats(runs.slice(0, 1), roster, season, runs).dungeons[0]).toMatchObject({ bestSec: 282, record: false });
  });
});
