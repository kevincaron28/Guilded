import { describe, expect, it, vi } from "vitest";

vi.mock("../src/database.js", () => ({ prisma: {} }));
vi.mock("../src/services/guild.js", () => ({ createGuildService: () => ({}) }));
import { editionClasses, editionLevelCap, editionName, LEVEL_CAP_VALUES } from "../src/services/edition-facts.js";
import { hallCard, hallEmbed, hallKeyFor, hallSummaryEmbed, nearLevel, nextEntry, normalizeClass, orderRace, raceBoardEmbed, raceCard, RACE_BOARD_TITLES, type HallRecord, type RaceBoardData, type RaceRow } from "../src/services/race-board.js";
import { dailyRecapCard, dailyRecapEmbed, type DailyRecap } from "../src/services/daily-recap.js";
import { EMPTY_EXTRAS } from "../src/services/weekly-recap-data.js";
import { applyRaidLockouts, guildLockouts, lockoutsOf, parseRaidLockouts, raidInstanceOf } from "../src/services/raid-progress.js";
import { loadSheetTables, TABLES } from "../src/services/sheet-sync.js";
import { serverStatsCard } from "../src/services/stats-card.js";
import { statsBody } from "../src/services/stats-page.js";
import type { StatSnapshot } from "../src/services/stat-snapshots.js";
import { recapSection, type GuildPageRecap } from "../src/services/guild-page-recap.js";

// AN3: the boards and cards of a guild that plays another WoW version (docs/plans/OTHER_WOW_VERSIONS.md, stage S2c).

const seen = new Date("2026-12-01T00:00:00Z"), done = new Date("2026-12-20T00:00:00Z");
const row = (name: string, level: number, over: Partial<RaceRow> = {}): RaceRow => ({ key: name.toLowerCase(), name, className: "Mage", race: "Human", level, reachedMaxAt: null, firstSeenAt: seen, professions: "", lastSeenAt: null, memberDiscordId: null, ...over } as RaceRow);
const board = (edition: string, rows: RaceRow[], finished: number): RaceBoardData => ({ rows, total: rows.length, finished, edition });
const entry = { id: "e1", name: "Aldor", className: "Druid", race: "Tauren", order: 1, reachedAt: done, firstSeenAt: seen, sinceLaunchKnown: false, professions: "" } as unknown as HallRecord;

describe("what each WoW version has", () => {
  it("knows the level cap, the name and the classes", () => {
    expect(["forever", "classic-era", "classic-tbc", "classic-mists", "retail"].map(editionLevelCap)).toEqual([60, 60, 70, 90, 90]);
    expect([editionLevelCap(null), editionLevelCap("nope")]).toEqual([60, 60]);
    expect(LEVEL_CAP_VALUES).toEqual([60, 70, 90]);
    expect(editionName("forever")).toBe("WoW Forever");
    expect(editionName("retail")).not.toBe(editionName("classic-mists"));
    expect(["classic-tbc", "classic-mists", "retail"].map(e => editionClasses(e).length)).toEqual([9, 11, 13]);
    expect([normalizeClass("monk"), normalizeClass("monk", "classic-mists"), normalizeClass("evoker", "classic-mists"), normalizeClass("evoker", "retail")]).toEqual([null, "Monk", null, "Evoker"]);
  });
});

describe("the levelling race of another version", () => {
  it("finishes at that version's cap, not at 60", () => {
    const at59 = nextEntry(null, 59, seen, undefined, 70), at60 = nextEntry(at59, 60, done, undefined, 70);
    expect(at60.reachedMaxAt).toBeNull();
    expect(nextEntry(at60, 70, done, undefined, 70).reachedMaxAt).toEqual(done);
    // A date stored while every race ended at 60 is dropped until the real cap.
    expect(nextEntry({ ...at60, reachedMaxAt: seen }, 61, done, undefined, 70).reachedMaxAt).toBeNull();
  });
  it("orders the finishers first and lists who is near", () => {
    const rows = [row("Sixty", 60, { reachedMaxAt: seen }), row("Cap", 70, { reachedMaxAt: done }), row("Late", 68)];
    expect(orderRace(rows, 70).map(r => r.name)).toEqual(["Cap", "Late", "Sixty"]);
    expect(nearLevel(rows, 61, new Set(), 3, 8, 70).map(r => r.name)).toEqual(["Sixty"]);
  });
  it("draws the version's name and cap in both languages", () => {
    const rows = [row("Cap", 70, { reachedMaxAt: done }), row("Half", 35)], tbc = board("classic-tbc", rows, 1);
    const en = raceCard(tbc, "en"), fr = raceCard(tbc, "fr");
    expect([en.title, fr.title]).toEqual(["Race to 70", "Course au niveau 70"]);
    expect(en.eyebrow).toBe(`Guilded · ${editionName("classic-tbc")}`);
    const embed = JSON.stringify(raceBoardEmbed(tbc, "en").data);
    expect(embed).toContain("Race to 70");
    expect(embed).toContain("**70** ✅");
    expect(embed).toContain("50%");
    expect(embed).not.toMatch(/WoW Forever|\b60\b/);
    expect([en.subtitle, fr.subtitle]).toEqual(["1 of 2 characters at level 70", "1 sur 2 personnages au niveau 70"]);
    expect(JSON.stringify(raceBoardEmbed(tbc, "en", { hall: true }).data)).not.toMatch(/WoW Forever|\b60\b/);
  });
  it("keeps WoW Forever's titles, so its boards are still found", () => {
    for (const title of ["🏁 Race to 60", "🏁 Course au niveau 60", "🏆 Hall of Fame — level 60", "🏆 Temple de la renommée — niveau 60", "🏁 Race to 90", "🏆 Temple de la renommée — niveau 70"]) expect(RACE_BOARD_TITLES).toContain(title);
    expect(raceCard(board("forever", [row("A", 60)], 1), "en")).toMatchObject({ title: "Race to 60", eyebrow: "Guilded · WoW Forever" });
  });
  it("writes the Hall of Fame for that cap, without a time since WoW Forever's launch", () => {
    const text = JSON.stringify([hallCard(entry, "en", null, undefined, "retail"), hallEmbed(entry, "en", "", "", "retail").data, hallEmbed(entry, "fr", "", "", "retail").data, hallSummaryEmbed([entry], "fr", "", "retail").data]);
    expect(text).toContain("Reached level 90");
    expect(text).toContain("déjà niveau 90");
    expect(text).not.toMatch(/WoW Forever|\b60\b/);
  });
  it("finds a name typed with or without its realm", () => {
    const rows = [row("Aldor-Benediction", 80, { key: "aldor-benediction" })];
    expect(hallKeyFor("Aldor-Benediction", rows, "classic-tbc").key).toBe("aldor-benediction");
    expect(hallKeyFor("Nobody", rows, "classic-tbc").key).toBe("nobody");
  });
});

describe("recaps of another version", () => {
  const race = { gained: 12, top: [{ name: "Aldor", className: "Mage", gain: 3, level: 88 }], new60: [{ name: "Bea", className: "Monk" }] };
  it("the daily recap says the race's own level", () => {
    const recap = { day: "2026-12-20", edition: "retail", race, dungeons: null, pvp: null } as unknown as DailyRecap;
    const text = JSON.stringify(dailyRecapCard(recap, "en", "G")) + JSON.stringify(dailyRecapEmbed(recap, "fr").data);
    expect(text).toContain("Race to 90");
    expect(text).toContain("Course au 90");
    expect(text).not.toMatch(/Race to 60|Course au 60/);
  });
  it("the guild page says the level they reached, 60 when none is given", () => {
    const page: GuildPageRecap = { weekStart: seen.toISOString(), weekEnd: done.toISOString(), raids: [], fastest: [], records: [], sixties: [{ name: "Bea", className: "Monk" }],
      figures: { raids: 0, previousRaids: 0, bossKills: 0, previousBossKills: 0, dungeonClears: 0, previousDungeonClears: 0, newSixties: 1, newMembers: 0, duels: 0, battlegrounds: 0, battlegroundsWon: 0 } };
    expect(recapSection(page, "en", t => t)).toContain("level 60s");
    const tbc = recapSection({ ...page, levelCap: 70 }, "en", t => t);
    expect(tbc).toContain("level 70s");
    expect(tbc).not.toContain("level 60s");
    expect(EMPTY_EXTRAS.levelCap).toBeUndefined();
  });
});

describe("server statistics of another version", () => {
  it("count and name the characters at the version's own cap", () => {
    const day = { day: "2026-12-24", discordMembers: 9, activeMembers: 3, linkedMembers: 4, rosterSize: 12, onlinePeak: 2, level60: 5, messages: 0, voiceMinutes: 0, raids: 0, dungeonRuns: 0, levelBands: { "60": 8 }, classCounts: {} } as StatSnapshot;
    expect(serverStatsCard([day], "G", "en", 70)!.stats).toContainEqual({ label: "Level 70", value: "5" });
    expect(statsBody([day], en => en, 70)).toContain("5 at level 70");
    expect(statsBody([day], en => en, 70)).toContain("Level 60+");
    expect(statsBody([day], en => en)).toContain("5 at level 60");
  });
});

describe("raid lockouts of another version", () => {
  const NOW = new Date("2026-12-10T12:00:00Z"), sec = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);
  const fake = (gameEdition: string) => {
    const stored: Record<string, unknown>[] = [];
    return { guild: { findUnique: async () => ({ gameEdition }) }, guildRosterEntry: { findMany: async () => [{ nameKey: "alice" }] }, character: { findMany: async () => [] },
      raidLockout: { findFirst: async () => null, deleteMany: async () => ({ count: 0 }), create: async ({ data }: { data: Record<string, unknown> }) => { stored.push(data); }, findMany: async () => stored },
      $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops) } as never;
  };
  const upload = () => parseRaidLockouts([{ character: "Alice", at: sec("2026-12-10T10:00:00Z"), rows: [{ instanceId: 532, instance: "Karazhan", killed: 4, total: 11, resetAt: sec("2026-12-15T15:00:00Z") }] }]);
  it("keeps the raids of the guild's own version, and still only Forever's own on WoW Forever", async () => {
    const tbc = fake("classic-tbc"), forever = fake("forever");
    await applyRaidLockouts(tbc, { guildId: "g", trust: "member", lockouts: upload(), now: NOW });
    await applyRaidLockouts(forever, { guildId: "g", trust: "member", lockouts: upload(), now: NOW });
    expect((await guildLockouts(tbc, "g", NOW)).get("alice")).toMatchObject([{ instanceId: 532, killed: 4 }]);
    expect((await guildLockouts(forever, "g", NOW)).get("alice")).toEqual([]);
  });
  it("finds a character written with its realm, and never guesses a raid from the group's size", () => {
    const map = new Map([["alice", 1]]);
    expect([lockoutsOf(map, "Alice"), lockoutsOf(map, "Alice-Benediction"), lockoutsOf(map, "Bea-Benediction")]).toEqual([1, 1, undefined]);
    expect(raidInstanceOf("Tuesday raid", 10)).toBe(3052);
    expect(raidInstanceOf("Tuesday raid", 10, "classic-tbc")).toBeNull();
  });
});

describe("the raid sheet of another version", () => {
  it("lists the bosses the core killed, not WoW Forever's raids", async () => {
    const none = { findMany: async () => [] };
    const db = { guild: { findUnique: async () => ({ gameEdition: "classic-tbc" }) }, guildSettings: { findUnique: async () => null },
      raidCore: { findMany: async () => [{ id: "k", name: "Kara team", raidSize: 10, weeklySchedule: null, schedule: null, archivedAt: null, members: [] }] },
      raid: none, inspectedCharacterSnapshot: none, characterAttunement: none, lootAward: none, wishlistEntry: none, raidBossKnown: none, raidPull: none, raidLockout: none,
      raidKill: { findMany: async () => ["2026-12-10", "2026-12-17"].map(day => ({ instanceId: 532, instanceName: "Karazhan", encounterId: 652, bossName: "Attumen the Huntsman", killedAt: new Date(`${day}T02:30:00Z`), members: [] })) } };
    const tables = await loadSheetTables(db as never, "g", new Date("2026-12-20T12:00:00Z"));
    const bosses = tables.find(t => t.spec === TABLES.bosses)!.rows;
    expect(bosses).toHaveLength(1);
    expect(bosses[0]).toMatchObject({ "Raid Core": "Kara team", "Raid Instance": "Karazhan", "Boss Name": "Attumen the Huntsman", Status: "Killed", Kills: 2, "First Kill Date": "2026-12-09" });
  });
});
