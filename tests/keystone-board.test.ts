import { describe, expect, it } from "vitest";
import { keyLabel, keyPoints, keystoneCard, keystoneEmbed, keystoneLine, keystoneSection, loadKeystoneBoard, publicKeystones, rankKeystones, type KeystoneRun } from "../src/services/keystone-board.js";
import { KEYSTONE_RUN_REASON, validateRun, type DungeonRunInput } from "../src/services/dungeon-rules.js";
import { rateRun } from "../src/services/public-score.js";
import { NOBODY_HIDDEN } from "../src/services/profile-privacy.js";

// AN5: a Retail guild's boards from the Mythic+ keystones the addon records (src/services/keystone-board.ts).

const NOW = new Date("2026-12-24T12:00:00Z"), minutes = (n: number) => n * 60_000;
const person = (name: string, className = "Mage") => ({ name, className, memberId: null });
const run = (over: Partial<KeystoneRun> = {}): KeystoneRun => ({ id: "r", mapId: 500, dungeon: "Alpha Halls", level: 10, onTime: true, durationMs: minutes(25), timeLimitSec: 1800, endedAt: NOW, players: [person("Aldor-Area52")], ...over });

describe("key points", () => {
  it("are ten a level in time, two levels lower over the timer, and never below zero", () => {
    expect([keyPoints({ level: 12, onTime: true }), keyPoints({ level: 12, onTime: false }), keyPoints({ level: 1, onTime: false })]).toEqual([120, 100, 0]);
    expect([keyLabel({ level: 12, onTime: true }), keyLabel({ level: 12, onTime: false })]).toEqual(["+12", "+12*"]);
  });
  it("count each dungeon once, by the best key", () => {
    const { rows, bests } = rankKeystones([run(), run({ level: 12, endedAt: new Date(NOW.getTime() - minutes(60)) }), run({ mapId: 501, dungeon: "Beta Keep", level: 11, onTime: false, durationMs: minutes(40) }),
      run({ mapId: 501, dungeon: "Beta Keep", level: 10, durationMs: minutes(20), players: [person("Bea-Area52", "Druid")] })]);
    expect(rows.map((row) => [row.name, row.points, row.dungeons, row.best.level])).toEqual([["Aldor-Area52", 120 + 90, 2, 12], ["Bea-Area52", 100, 1, 10]]);
    // The best key of a dungeon is the one worth most: +10 in time beats +11 over the timer.
    expect(bests.map((best) => [best.dungeon, best.level, best.onTime])).toEqual([["Alpha Halls", 12, true], ["Beta Keep", 10, true]]);
  });
  it("count a key once when several guildmates report it, with everybody who was there", () => {
    const board = rankKeystones([run(), run({ id: "copy", endedAt: new Date(NOW.getTime() + 40_000), players: [person("Aldor-Area52"), person("Bea-Area52")] })]);
    expect([board.runs, board.rows.length, board.rows[0]!.points]).toEqual([1, 2, 100]);
    // The same key again an hour later is another run.
    expect(rankKeystones([run(), run({ endedAt: new Date(NOW.getTime() + minutes(60)) })]).runs).toBe(2);
  });
});

const challenge = { mapId: 500, level: 14, affixIds: [9], durationMs: minutes(28), timeLimitSec: 1800, onTime: true, practiceRun: false, eligibleForScore: true };
const input = (over: Record<string, unknown> = {}): DungeonRunInput => ({ id: "QG-1", protocolVersion: 1, gameEdition: "retail", state: "COMPLETED", instanceId: 2660, name: "Alpha Halls", difficultyId: 8, reporters: 1,
  startedAt: NOW.getTime() / 1000 - 1800, endedAt: NOW.getTime() / 1000 - 60, recorder: "Aldor-Area52", challenge, players: [{ character: "Aldor", realm: "Area52", inGuild: true, presentSec: 1700 }], ...over } as unknown as DungeonRunInput);

describe("what the bot does with an uploaded keystone", () => {
  it("keeps a Retail one for the board and never scores it", () => {
    expect(validateRun(input({ recorder: undefined }), NOW)).toEqual({ ok: false, reason: KEYSTONE_RUN_REASON });
    expect(rateRun({ challenge } as never).score).toBeNull();
  });
  it("still checks it like any run, and refuses the rest", () => {
    expect(validateRun(input({ recorder: "Stranger-Area52" }), NOW).reason).toBe("recorder was not in the run");
    expect(validateRun(input({ recorder: undefined, startedAt: NOW.getTime() / 1000 + 9_000 }), NOW).reason).toBe("timestamp in the future");
    expect(validateRun(input({ challenge: undefined }), NOW).reason).toBe("WoW Forever only");
    expect(validateRun(input({ gameEdition: "forever", recorder: undefined }), NOW).reason).toBe("Mythic+ keystone runs are not supported");
  });
});

const stored = (over: Record<string, unknown> = {}) => ({ id: "1", dungeonName: "Alpha Halls", endedAt: NOW, durationSec: 1700, competitionData: { challenge }, players: [{ character: "Aldor-Area52", class: "Mage", memberId: null, presentSec: 1700, inGuild: true }], ...over });
const fake = (rows: unknown[], season: unknown = null) => { const seen: Record<string, any>[] = []; return { seen, db: { dungeonRun: { findMany: async (query: Record<string, any>) => { seen.push(query["where"]); return rows; } }, officialSeason: { findFirst: async () => season } } as never }; }; // eslint-disable-line @typescript-eslint/no-explicit-any

describe("the board of a guild", () => {
  it("reads only finished keys that count, of guild members who stayed", async () => {
    const { db, seen } = fake([stored(), stored({ id: "2", competitionData: { challenge: { ...challenge, mapId: 501, practiceRun: true } } }), stored({ id: "3", competitionData: {} }),
      stored({ id: "4", competitionData: { challenge: { ...challenge, mapId: 502 } }, players: [{ character: "Pug-Illidan", class: null, memberId: null, presentSec: 1700, inGuild: false }, { character: "Late-Area52", class: null, memberId: null, presentSec: 200, inGuild: true }] })]);
    const board = await loadKeystoneBoard(db, "g", "season", NOW);
    expect(board.rows.map((row) => [row.name, row.points])).toEqual([["Aldor-Area52", 140]]);
    // An officer's removal rewrites the reason ("officer: ..."), so such a run is not read.
    expect(seen[0]).toMatchObject({ guildId: "g", state: "COMPLETED", valid: false, invalidReason: { in: [KEYSTONE_RUN_REASON, "WoW Forever only"] } });
    expect(seen[0]!["endedAt"].gte).toEqual(new Date("2026-10-01T12:00:00Z"));
  });
  it("starts with the Retail season when the calendar has one, or with the raid week", async () => {
    const start = new Date("2026-12-01T15:00:00Z"), { db, seen } = fake([stored()], { number: 2, name: "Midnight Season 2", startsAt: start });
    expect(await loadKeystoneBoard(db, "g", "season", NOW)).toMatchObject({ since: start, season: "Midnight Season 2" });
    await loadKeystoneBoard(db, "g", "week", NOW);
    expect(seen[1]!["endedAt"].gte).toEqual(new Date("2026-12-22T15:00:00Z"));
  });
  it("hides a member who hides their profile from the public page", async () => {
    const { db } = fake([stored()]);
    expect((await publicKeystones(db, "g", async () => NOBODY_HIDDEN, NOW)).rows).toHaveLength(1);
    const hidden = { ...NOBODY_HIDDEN, users: new Set(["u"]), keys: new Set(["aldor|area52"]) };
    const board = await publicKeystones(db, "g", async () => hidden, NOW);
    expect([board.rows, board.bests[0]!.players]).toEqual([[], []]);
  });
});

describe("what players see", () => {
  const board = { ...rankKeystones([run({ level: 12 }), run({ mapId: 501, dungeon: "Beta <Keep>", level: 11, onTime: false, durationMs: minutes(65) })]), since: NOW, season: null };
  it("the picture and the words, in both languages", () => {
    expect(keystoneCard(board, "fr", "season", NOW)).toMatchObject({ title: "Mythique+", subtitle: "1 personnage · 2 clés terminées" });
    const en = JSON.stringify(keystoneEmbed(board, "en").data);
    expect(en).toContain("**210** · +12 Alpha Halls");
    expect(en).toContain("+11\\\\*");
    expect(en).toContain("1:05:00 / 30:00");
    expect(en).toContain("not the game's Mythic+ rating");
    expect(JSON.stringify(keystoneEmbed({ ...board, rows: [], bests: [], runs: 0 }, "fr").data)).toContain("Aucune clé terminée");
  });
  it("the history line and the public page, escaped", () => {
    expect(keystoneLine({ challenge }, "en")).toBe("+14 · 28:00 / 30:00 · in time");
    expect(keystoneLine({ challenge: { ...challenge, onTime: false } }, "fr")).toBe("+14 · 28:00 / 30:00 · hors délai");
    expect(keystoneLine({}, "en")).toBeNull();
    const html = keystoneSection({ ...board, rows: board.rows.map((row) => ({ ...row, best: { ...row.best, dungeon: "Beta <Keep>" } })) }, "en", (text) => text.replace(/</g, "&lt;"));
    expect(html).toContain("Beta &lt;Keep>");
    expect(html).not.toContain("<Keep>");
  });
});
