import { describe, expect, it, vi } from "vitest";
import { createGuildRecapLookup, publicRecap, recapSection } from "../src/services/guild-page-recap.js";
import { guildPageJson, renderGuildPage, type GuildPageView } from "../src/services/guild-page.js";
import { clearLeaderboardCaches } from "../src/services/leaderboard-cache-hooks.js";
import { NOBODY_HIDDEN, type HiddenIdentity } from "../src/services/profile-privacy.js";
import type { GuildStats } from "../src/services/guild-stats.js";
import { EMPTY_EXTRAS, type WeeklyRecapExtras } from "../src/services/weekly-recap-data.js";
import type { WeeklyReport } from "../src/services/weekly-report.js";

const stats = (over: Partial<GuildStats> = {}): GuildStats => ({
  since: new Date("2026-12-15T15:00:00Z"), raids: 0, averageRaiders: 0, bossKills: 0, lootCount: 0, gpSpent: 0, epAwarded: 0,
  newMembers: 0, applications: 0, topAttendance: [], topLoot: [], ...over
});

const extras = (over: Partial<WeeklyRecapExtras> = {}): WeeklyRecapExtras => ({
  ...EMPTY_EXTRAS,
  raids: [{ instanceId: 249, name: "Onyxia's Lair", size: 40, total: 1, killed: 1, kills: [{ boss: "Onyxia", first: true, durationSec: 312 }], tries: [] },
    { instanceId: 409, name: "Molten Core", size: 40, total: 10, killed: 2, kills: [{ boss: "Lucifron", first: false, durationSec: 95 }, { boss: "Magmadar", first: false, durationSec: null }],
      tries: [{ boss: "Gehennas", wipes: 3, bestPct: 0.12 }] }],
  previousRaidBosses: 1,
  newSixties: [{ name: "Daisuke", className: "Warrior" }, { name: "Hidey", className: "Mage" }],
  joined: ["Newcomer"],
  pvp: { duels: 7, topDueler: { name: "Duelist", wins: 4 }, bgPlayed: 3, bgWon: 2 },
  records: [{ kind: "boss", label: "Bazzalan", valueSec: 41, previousSec: 55, dungeonName: "Gouffre de Ragefeu", instanceId: 389 },
    { kind: "clear", valueSec: 1300, previousSec: 1420, dungeonName: "Gouffre de Ragefeu", instanceId: 389 }],
  ...over
});

const report = (over: Partial<WeeklyReport> = {}): WeeklyReport => ({
  weekStart: new Date("2026-12-15T15:00:00Z"), weekEnd: new Date("2026-12-22T15:00:00Z"),
  guild: stats({ raids: 2, bossKills: 5, newMembers: 4 }), previous: stats({ raids: 1 }),
  cores: [{ name: "Secret Core", raids: 2, attendancePct: 90, bossKills: 5, loot: 3, gp: 120, perfect: ["DiscordPerson"] }],
  dungeons: { runs: 12, completed: 10, previousCompleted: 6, firsts: [], records: ["DiscordPerson (Ragefire Chasm)"],
    fastest: [{ dungeon: "The Deadmines", durationSec: 1900, players: ["Daisuke", "Hidey", "Farf"] }, { dungeon: "Ragefire Chasm", durationSec: 1300, players: ["Daisuke"] }],
    topPoints: [{ name: "DiscordPerson (Daisuke)", points: 300, runs: 4 }], marathon: null },
  raiderOfWeek: { name: "RaiderDiscordName", ep: 200, raids: 2 }, dungeonHero: { name: "DiscordPerson (Daisuke)", points: 300 },
  extras: extras(),
  ...over
});

const hidden: HiddenIdentity = { users: new Set(["u1"]), keys: new Set(["hidey|"]), firsts: new Set(), names: new Set(["hidey"]), blankRealm: new Set() };

const page = (over: Partial<GuildPageView> = {}): GuildPageView => ({
  slug: "quebec-gold", name: "Quebec Gold", language: "en", indexable: true, intro: null, sections: [], cores: [], recruitment: null, ...over
});

describe("weekly recap on the guild page: data", () => {
  it("keeps the week's figures, raid progress, fastest clears and records, without Discord names", () => {
    const recap = publicRecap(report(), NOBODY_HIDDEN, true)!;
    expect(recap.weekStart).toBe("2026-12-15T15:00:00.000Z");
    expect(recap.figures).toMatchObject({ raids: 2, bossKills: 3, previousBossKills: 1, dungeonClears: 10, previousDungeonClears: 6, newSixties: 2, newMembers: 1, duels: 7, battlegrounds: 3, battlegroundsWon: 2 });
    expect(recap.raids.map((raid) => raid.name)).toEqual(["Onyxia's Lair", "Molten Core"]);
    expect(recap.fastest.map((row) => row.dungeon)).toEqual(["Ragefire Chasm", "The Deadmines"]);
    expect(recap.records.map((row) => [row.kind, row.dungeon, row.boss])).toEqual([["clear", "Ragefire Chasm", null], ["boss", "Ragefire Chasm", "Bazzalan"]]);
    const text = JSON.stringify(recap);
    for (const discordName of ["DiscordPerson", "RaiderDiscordName", "Secret Core", "Duelist"]) expect(text).not.toContain(discordName);
  });

  it("leaves hidden members out and shows no character names when the guild does not publish its runs", () => {
    const shown = publicRecap(report(), hidden, true)!;
    expect(shown.fastest.find((row) => row.dungeon === "The Deadmines")!.players).toEqual(["Daisuke", "Farf"]);
    expect(shown.sixties.map((row) => row.name)).toEqual(["Daisuke"]);
    const closed = publicRecap(report(), NOBODY_HIDDEN, false)!;
    expect(closed.fastest.every((row) => row.players.length === 0)).toBe(true);
    expect(closed.sixties).toEqual([]);
    expect(closed.figures.newSixties).toBe(2);
  });

  it("is absent on a quiet week and uses the records read beside the report when its own post holds them", () => {
    const quiet = report({ guild: stats(), dungeons: { runs: 0, completed: 0, fastest: [], firsts: [], records: [], topPoints: [] }, extras: EMPTY_EXTRAS });
    expect(publicRecap(quiet, NOBODY_HIDDEN, true)).toBeNull();
    const withPost = report({ extras: extras({ records: null }) });
    expect(publicRecap(withPost, NOBODY_HIDDEN, true)!.records).toEqual([]);
    expect(publicRecap(withPost, NOBODY_HIDDEN, true, [{ kind: "first", dungeonName: "The Deadmines" }])!.records).toEqual([{ kind: "first", dungeon: "The Deadmines", boss: null, valueSec: null, previousSec: null }]);
  });
});

describe("weekly recap on the guild page: page", () => {
  it("draws the big figures, raid bars, fastest clears and records in English", () => {
    const html = recapSection(publicRecap(report(), NOBODY_HIDDEN, true)!, "en", (text) => text.replace(/</g, "&lt;"));
    expect(html).toContain("The guild's week");
    expect(html).toContain("December 15 to December 22");
    expect(html).toContain('<p class="recap-value">1/1</p><p>Onyxia\'s Lair</p>');
    expect(html).toContain("+2 vs last week");
    expect(html).toContain("dungeon clears");
    expect(html).toContain('aria-label="2 of 10 bosses"');
    expect(html).toContain('style="width:20%"');
    expect(html).toContain("Onyxia <span class=\"tag\">killed · 5:12 · first time for the guild</span>");
    expect(html).toContain("Gehennas <span class=\"tag\">3 wipes · best 12%</span>");
    expect(html).toContain("<td>Daisuke, Hidey, Farf</td>");
    expect(html).toContain("Fastest Bazzalan kill · Ragefire Chasm <strong>0:41</strong>");
    expect(html).toContain("Daisuke <span class=\"tag\">Warrior</span>");
  });

  it("writes French labels and keeps dungeon, boss and raid names in English", () => {
    const html = recapSection(publicRecap(report(), NOBODY_HIDDEN, false)!, "fr", (text) => text);
    expect(html).toContain("La semaine de la guilde");
    expect(html).toContain("Progression en raid");
    expect(html).toContain("2/10 boss cette semaine");
    expect(html).toContain("Molten Core");
    expect(html).toContain("Kill le plus rapide de Bazzalan · Ragefire Chasm");
    expect(html).toContain("donjons terminés");
    expect(html).not.toContain("<th>Groupe</th>");
  });

  it("sits on the guild page and in its phone JSON, escaped, only when there is a week to show", () => {
    const recap = publicRecap(report({ extras: extras({ raids: [{ instanceId: 1, name: "<b>Raid</b>", size: null, total: null, killed: 1, kills: [{ boss: "Boss", first: false, durationSec: null }], tries: [] }] }) }), NOBODY_HIDDEN, true)!;
    const html = renderGuildPage(page({ recap }));
    expect(html).toContain("The guild's week");
    expect(html).toContain("&lt;b&gt;Raid&lt;/b&gt;");
    expect(html).toContain(".recap-figures{");
    expect(renderGuildPage(page())).not.toContain("recap-figures");
    expect(guildPageJson(page({ recap })).recap).toEqual(recap);
    expect(guildPageJson(page()).recap).toBeNull();
  });
});

describe("weekly recap on the guild page: cache", () => {
  it("reads the week once per guild within the hour, again after it and after a privacy change", async () => {
    let now = 0;
    const load = vi.fn(async () => report({ extras: extras({ records: null }) }));
    const records = vi.fn(async () => [{ kind: "first" as const, dungeonName: "The Deadmines" }]);
    const lookup = createGuildRecapLookup({ report: load, records, hidden: async () => hidden }, { ttlMs: 1_000, now: () => now });
    const first = await lookup.get("g1", true);
    expect(first!.records).toHaveLength(1);
    expect(first!.sixties.map((row) => row.name)).toEqual(["Daisuke"]);
    await lookup.get("g1", true);
    expect(load).toHaveBeenCalledTimes(1);
    expect(records).toHaveBeenCalledWith("g1", new Date("2026-12-15T15:00:00Z"), new Date("2026-12-22T15:00:00Z"));
    now = 1_000;
    await lookup.get("g1", true);
    expect(load).toHaveBeenCalledTimes(2);
    clearLeaderboardCaches();
    await lookup.get("g1", true);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("forgets a failed read so the next visit tries again", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("db down")).mockResolvedValue(report());
    const lookup = createGuildRecapLookup({ report: load, hidden: async () => NOBODY_HIDDEN });
    await expect(lookup.get("g1", false)).rejects.toThrow("db down");
    expect(await lookup.get("g1", false)).not.toBeNull();
    expect(load).toHaveBeenCalledTimes(2);
  });
});
