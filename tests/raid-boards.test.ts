/* eslint-disable @typescript-eslint/no-explicit-any -- minimal in-memory database fakes */
import { describe, expect, it, vi } from "vitest";
import { buildPerRaidBoards, classesText, cleanComposition, fightLength, perRaidEmbedFields, perRaidJson, rolesText } from "../src/services/raid-boards.js";
import { applyRaidKills, bossAllowed, buildRaidBoard, checkRaidKill, difficultyName, knownBossCounts, parseRaidKills, publicBoardKills, RAID_CATALOG,
  bossProgress, firstsByRaid, newestKills, raidBoardBody, raidBoardJson, singleRaidBody, type BoardGuild, type BoardKill, type RaidKillUpload } from "../src/services/raid-progress.js";
import { exportRaidKills, raidComposition } from "../companion/lua-export-content.mjs";

vi.mock("../src/database.js", () => ({ prisma: {} }));

const NOW = new Date("2026-12-12T12:00:00Z");
const at = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);
const COMP = { classes: { WARRIOR: 2, PRIEST: 3, MAGE: 5 }, roles: { TANK: 2, HEALER: 3, DPS: 5 } };
const upload = (over: Record<string, unknown> = {}): RaidKillUpload => parseRaidKills([{ ref: "RK-1", instanceId: 3052, instance: "Barrow Deeps", encounterId: 3491, boss: "Chillhowl", difficultyId: 3,
  groupSize: 10, guildCount: 9, guildNames: ["Alice", "Bea"], at: at("2026-12-10T10:00:00Z"), ...over }])[0]!;

describe("raid group composition", () => {
  it("keeps known classes and roles with believable counts, and nothing else", () => {
    expect(cleanComposition(COMP)).toEqual(COMP);
    expect(cleanComposition({ classes: { WARRIOR: 2, HACKER: 3, MAGE: 0, ROGUE: 1.5, PRIEST: "3" }, roles: { TANK: 41, HEALER: 2, BOSS: 1 } }))
      .toEqual({ classes: { WARRIOR: 2 }, roles: { HEALER: 2 } });
    // A group is at most 40 players: counts past that are dropped.
    expect(cleanComposition({ classes: { WARRIOR: 30, MAGE: 30 }, roles: {} })).toEqual({ classes: { WARRIOR: 30 }, roles: {} });
    for (const bad of [null, "x", [], { classes: [] }, { classes: { HACKER: 1 }, roles: { X: 1 } }]) expect(cleanComposition(bad)).toBeUndefined();
  });
  it("is read from an upload when present, and a broken one never drops the kill", () => {
    expect(upload({ comp: COMP }).comp).toEqual(COMP);
    const broken = upload({ comp: { classes: "lots" } });
    expect(broken).toBeDefined();
    expect(broken.comp).toBeUndefined();
    expect(upload().comp).toBeUndefined();
  });
  it("is whitelisted by the companion export the same way", () => {
    expect(raidComposition({ classes: { WARRIOR: 2, HACKER: 1 }, roles: { TANK: 2, BOSS: 1 } })).toEqual({ classes: { WARRIOR: 2 }, roles: { TANK: 2 } });
    expect(raidComposition({ classes: {}, roles: {} })).toBeNull();
    const rows = exportRaidKills({ raidProgress: { kills: {
      a: { ref: "RK-1", instanceId: 3052, instance: "Barrow Deeps", encounterId: 3491, boss: "Chillhowl", difficultyId: 3, groupSize: 10, guildCount: 9, guildNames: ["Alice"], at: 1800000000, comp: COMP },
      b: { ref: "RK-2", instanceId: 3052, instance: "Barrow Deeps", encounterId: 3486, boss: "Elder Tangleclaw", difficultyId: 3, groupSize: 10, guildCount: 9, guildNames: ["Alice"], at: 1800000100 } } } });
    expect(rows.find((row: any) => row.ref === "RK-1")!.comp).toEqual(COMP);
    expect(rows.find((row: any) => row.ref === "RK-2")).not.toHaveProperty("comp");
  });
  it("reads as roles and classes in both languages", () => {
    expect(rolesText(COMP, "en")).toBe("2 tanks, 3 healers, 5 damage");
    expect(rolesText({ classes: {}, roles: { TANK: 1, HEALER: 1 } }, "fr")).toBe("1 tank, 1 heal");
    expect(classesText(COMP, "en")).toBe("Mage 5, Priest 3, Warrior 2");
    expect(classesText(COMP, "fr")).toBe("Mage 5, Prêtre 3, Guerrier 2");
    expect(rolesText(null, "en")).toBeNull();
    expect(fightLength(245)).toBe("4:05");
    expect(fightLength(3729)).toBe("1:02:09");
    expect(fightLength(null)).toBeNull();
  });
});

function fakeDb() {
  const rows: any[] = [];
  const db = {
    guildRosterEntry: { findMany: async () => ["alice", "bea", "cara"].map((nameKey) => ({ nameKey })) },
    character: { findMany: async () => [] },
    raidKill: {
      count: async () => rows.length,
      findFirst: async ({ where }: any) => rows.find((r) => r.guildId === where.guildId && r.encounterId === where.encounterId && r.killedAt >= where.killedAt.gte && r.killedAt <= where.killedAt.lte) ?? null,
      update: async ({ where, data }: any) => {
        const r = rows.find((x) => x.id === where.id)!;
        for (const [field, value] of Object.entries(data)) r[field] = (value as any)?.increment !== undefined ? r[field] + (value as any).increment : value;
      },
      create: async ({ data }: any) => { rows.push({ id: `kill${rows.length}`, reporters: 1, valid: true, composition: null, ...data }); }
    }
  };
  return { db: db as any, rows };
}

describe("storing the fight length and the group", () => {
  it("stores them with the kill, and a later report fills in what an older addon left out without replacing anything", async () => {
    const { db, rows } = fakeDb();
    await applyRaidKills(db, { guildId: "g", trust: "member", kills: [upload()], now: NOW });
    expect(rows[0]).toMatchObject({ durationSec: null, composition: null });
    await applyRaidKills(db, { guildId: "g", trust: "member", kills: [upload({ at: at("2026-12-10T10:00:20Z"), durationSec: 245, comp: COMP })], now: NOW });
    expect(rows[0]).toMatchObject({ durationSec: 245, composition: COMP, reporters: 2 });
    await applyRaidKills(db, { guildId: "g", trust: "member", kills: [upload({ at: at("2026-12-10T10:00:40Z"), durationSec: 999, comp: { classes: { ROGUE: 10 }, roles: {} } })], now: NOW });
    expect(rows[0]).toMatchObject({ durationSec: 245, composition: COMP });
    expect(rows).toHaveLength(1);
  });
  it("lets an unsigned device fill in only a device kill", async () => {
    const { db, rows } = fakeDb();
    await applyRaidKills(db, { guildId: "g", trust: "member", kills: [upload()], now: NOW });
    await applyRaidKills(db, { guildId: "g", trust: "device", reporterKeys: new Set(["alice"]), kills: [upload({ guildNames: ["Alice", "Bea", "Cara"], durationSec: 300, comp: COMP })], now: NOW });
    expect(rows[0]).toMatchObject({ durationSec: null, composition: null });
  });
});

describe("the raid catalog (research of 4 December 2026)", () => {
  it("knows Barrow Deeps' eight bosses, its secret ninth and Onyxia, and refuses another boss id in them", () => {
    expect(Object.keys(RAID_CATALOG[3052]!.bosses)).toHaveLength(9);
    expect(RAID_CATALOG[3052]!.bosses[3490]!.en).toBe("Sonya Darkhallow");
    expect(RAID_CATALOG[249]!.bosses[1084]!.en).toBe("Onyxia");
    expect(bossAllowed(3052, 3492)).toBe(false);
    expect(checkRaidKill(upload({ encounterId: 3492 }), NOW, "member")).toEqual({ ok: false, reason: "unknown-boss" });
    expect(checkRaidKill(upload(), NOW, "member").ok).toBe(true);
  });
  it("takes a kill of Umbrinoth (3488), Barrow Deeps' secret boss, and shows it on the public board", () => {
    expect(checkRaidKill(upload({ encounterId: 3488, boss: "Umbrinoth" }), NOW, "member").ok).toBe(true);
    const kill: BoardKill = { guildId: "a", instanceId: 3052, instanceName: "x", encounterId: 3488, bossName: "x", difficultyId: 0, difficultyName: null, killedAt: NOW, reporters: 1 };
    expect(publicBoardKills([kill], [])[0]).toMatchObject({ instanceName: "Barrow Deeps", bossName: "Umbrinoth" });
  });
  it("lists Hyjal Summit's thirteen bosses, so its kills reach the public board without an approval", () => {
    expect(Object.keys(RAID_CATALOG[2981]!.bosses)).toHaveLength(13);
    expect([3337, 3343, 3344].map((id) => RAID_CATALOG[2981]!.bosses[id]!.en)).toEqual(["Bandalar", "Tracker Stillwind", "Ancient of Decay"]);
    const kill: BoardKill = { guildId: "a", instanceId: 2981, instanceName: "x", encounterId: 3349, bossName: "x", difficultyId: 0, difficultyName: null, killedAt: NOW, reporters: 1 };
    expect(publicBoardKills([kill], [])[0]).toMatchObject({ bossName: "The Wild King", difficultyName: "20 players" });
  });
  it("keeps a raid it does not know yet off the public board until the owner approves the boss", () => {
    expect(RAID_CATALOG[9001]).toBeUndefined();
    expect(bossAllowed(9001, 1)).toBe(true);
    const kill: BoardKill = { guildId: "a", instanceId: 9001, instanceName: "x", encounterId: 1, bossName: "x", difficultyId: 0, difficultyName: null, killedAt: NOW, reporters: 1 };
    expect(publicBoardKills([kill], [])).toHaveLength(0);
    expect(publicBoardKills([kill], [{ instanceId: 9001, encounterId: 1, instanceName: "New Raid", bossName: "First Boss" }])[0]).toMatchObject({ bossName: "First Boss" });
  });
  it("names an unknown difficulty by the raid's size", () => {
    expect(difficultyName(9, 2981, "en")).toBe("40 players");
    expect(difficultyName(201, 2981, "en")).toBe("20 players");
    expect(difficultyName(201, 2981, "fr")).toBe("20 joueurs");
    expect(difficultyName(201, 9001, "en")).toBeNull();
  });
  it("counts the bosses a full clear takes from the catalog and the approvals, without the secret boss", () => {
    const counts = knownBossCounts([{ instanceId: 9001, encounterId: 1 }, { instanceId: 9001, encounterId: 2 }, { instanceId: 3052, encounterId: 3491 }, { instanceId: 3052, encounterId: 3488 }]);
    expect(counts.get(3052)).toBe(8);
    expect(counts.get(249)).toBe(1);
    expect(counts.get(2981)).toBe(13);
    expect(counts.get(9001)).toBe(2);
  });
});

describe("one board per raid", () => {
  const guilds = new Map<string, BoardGuild>([["a", { id: "a", name: "Alpha", slug: "alpha" }], ["b", { id: "b", name: "Beta", slug: null }], ["c", { id: "c", name: "Gamma", slug: null }]]);
  const row = (guildId: string, instanceId: number, encounterId: number, iso: string, over: Partial<BoardKill> = {}): BoardKill => ({ guildId, instanceId, instanceName: instanceId === 249 ? "Onyxia's Lair" : "Barrow Deeps",
    encounterId, bossName: `Boss ${encounterId}`, difficultyId: 3, difficultyName: null, killedAt: new Date(iso), reporters: 1, ...over });
  const known = new Map([[3052, 3], [249, 1]]);
  const kills = [
    row("a", 3052, 1, "2026-12-10T00:00:00Z"), row("a", 3052, 2, "2026-12-10T01:00:00Z"), row("a", 3052, 3, "2026-12-11T05:00:00Z", { durationSec: 300 }),
    row("b", 3052, 1, "2026-12-10T00:30:00Z"), row("b", 3052, 2, "2026-12-10T00:40:00Z"), row("b", 3052, 3, "2026-12-10T23:00:00Z", { composition: COMP }),
    row("b", 3052, 3, "2026-12-11T23:00:00Z", { durationSec: 410 }),
    row("c", 3052, 1, "2026-12-09T23:30:00Z"), row("c", 3052, 2, "2026-12-09T23:50:00Z"),
    row("c", 249, 1084, "2026-12-10T03:00:00Z"), row("zzz", 3052, 1, "2026-12-09T23:01:00Z")
  ];
  it("ranks by bosses, then the earlier full clear, then who reached the count first", () => {
    const boards = buildPerRaidBoards(kills, guilds, known);
    expect(boards.map((board) => board.instanceName)).toEqual(["Barrow Deeps", "Onyxia's Lair"]);
    const barrow = boards[0]!;
    expect(barrow.knownBosses).toBe(3);
    expect(barrow.rows.map((r) => [r.guild.name, r.bosses, r.fullClearAt?.toISOString() ?? null])).toEqual([
      ["Beta", 3, "2026-12-10T23:00:00.000Z"], ["Alpha", 3, "2026-12-11T05:00:00.000Z"], ["Gamma", 2, null]]);
    // The first kill's line, with the fight length of a later kill when the first had none.
    const beta = barrow.rows[0]!.kills.find((kill) => kill.encounterId === 3)!;
    expect(beta).toMatchObject({ killedAt: new Date("2026-12-10T23:00:00Z"), durationSec: 410, composition: COMP });
    expect(boards[1]!.rows.map((r) => [r.guild.name, r.fullClearAt !== null])).toEqual([["Gamma", true]]);
  });
  it("never calls a raid cleared while Guilded knows none of its bosses", () => {
    const boards = buildPerRaidBoards([row("a", 7777, 1, "2026-12-10T00:00:00Z")], guilds, new Map());
    expect(boards[0]!.rows[0]!.fullClearAt).toBeNull();
    expect(boards[0]!.knownBosses).toBe(1);
  });
  it("is part of the board, raids.json and the pages, with names escaped", () => {
    const evil = new Map(guilds);
    evil.set("a", { id: "a", name: "<b>Alpha</b>", slug: null });
    const board = buildRaidBoard(kills, evil, known);
    expect(board.raids).toHaveLength(2);
    const json = raidBoardJson(board, NOW) as any;
    expect(json.guilds.length).toBeGreaterThan(0);
    expect(json.raids[0]).toMatchObject({ instanceId: 3052, knownBosses: 3, path: "/leaderboards/raids/3052/" });
    expect(json.raids[0].guilds[0]).toMatchObject({ rank: 1, name: "Beta", bosses: 3, fullClearAt: "2026-12-10T23:00:00.000Z" });
    expect(json.raids[0].guilds[0].kills[2]).toMatchObject({ durationSec: 410, composition: COMP });
    const ctx = { t: (e: string) => e, lang: "en" as const, now: NOW };
    const main = raidBoardBody(board, ctx);
    expect(main).toContain("By raid");
    expect(main).toMatch(/href="[^"]*\/leaderboards\/raids\/3052\/"/u);
    expect(main).not.toContain("<b>Alpha</b>");
    const page = singleRaidBody(board.raids[0]!, ctx);
    for (const part of ["Barrow Deeps", "6:50", "2 tanks, 3 healers, 5 damage", "Mage 5, Priest 3, Warrior 2", "3/3"]) expect(page).toContain(part);
    expect(page).not.toContain("<b>Alpha</b>");
    const fr = singleRaidBody(board.raids[0]!, { t: (_e: string, f: string) => f, lang: "fr", now: NOW });
    expect(fr).toContain("Prêtre 3");
    expect(fr).toMatch(/href="[^"]*leaderboards\/raids\/\?lang=fr"/u);
    expect(perRaidJson([])).toEqual([]);
  });
  it("shows newest kills, progress bars and first kills by raid (phone page review 20)", () => {
    const board = buildRaidBoard(kills, guilds, known);
    expect(newestKills(board).map((kill) => [kill.guild.name, kill.encounterId])).toEqual([["Alpha", 3], ["Beta", 3], ["Gamma", 1084], ["Alpha", 2], ["Beta", 2]]);
    expect(newestKills(board, 2)).toHaveLength(2);
    const groups = firstsByRaid(board.firsts);
    expect(groups.map((group) => [group.instanceId, group.firsts.length])).toEqual([[3052, 3], [249, 1]]);
    expect(groups[0]!.firsts.map((first) => first.encounterId)).toEqual([1, 2, 3]);
    const t = (e: string) => e;
    expect(bossProgress(2, 3, t)).toContain('aria-valuenow="2"');
    expect(bossProgress(2, 3, t)).toContain("width:67%");
    expect(bossProgress(5, 3, t)).toContain("width:100%");
    expect(bossProgress(2, 0, t)).toBe("2");
    const main = raidBoardBody(board, { t, lang: "en" as const, now: NOW });
    expect(main).toContain("Newest kills");
    expect(main.indexOf("Newest kills")).toBeLessThan(main.indexOf("By raid"));
    expect(main).toContain('role="progressbar"');
    expect(main).toContain("3 firsts");
    // Other guilds killed these bosses earlier: the board only knows the guilds that use Guilded (24 Dec 2026).
    expect(main).not.toMatch(/world first|worldwide/i);
    expect(main).toContain('aria-current="page"');
    const fr = raidBoardBody(board, { t: (_e: string, f: string) => f, lang: "fr" as const, now: NOW });
    expect(fr).toContain("Dernières victoires");
    expect(fr).toContain("3 premières");
    expect(fr).not.toMatch(/mondiale/i);
  });
  it("finds a guild on the raids board, keeping its place (website pick WP3)", () => {
    const board = buildRaidBoard(kills, guilds, known);
    const t = (e: string) => e;
    const all = raidBoardBody(board, { t, lang: "en" as const, now: NOW });
    expect(all).toContain('name="q"');
    expect(all).not.toContain("Clear search");
    const found = raidBoardBody(board, { t, lang: "en" as const, now: NOW }, "alp");
    expect(found).toContain("1 match for “alp”");
    expect(found.slice(0, found.indexOf("First kills on Guilded"))).not.toContain(">Beta</a>");
    expect(found).not.toContain("Newest kills");
    expect(found).toMatch(/<tr><td>2<\/td><td><a href="[^"]*">Alpha<\/a>/u);
  });
  it("fits Discord's field limits and shows the caller's guild with its bosses", () => {
    const boards = buildPerRaidBoards(kills, guilds, known);
    const fields = perRaidEmbedFields(boards, "en", { ownGuildId: "c", top: 1 });
    expect(fields).toHaveLength(2);
    expect(fields[0]!.name).toBe("Barrow Deeps · 3 guilds");
    expect(fields[0]!.value).toContain("1. **Beta** 3/3 · cleared <t:");
    expect(fields[0]!.value).toContain("3. **Gamma** 2/3");
    expect(fields[0]!.value).toContain("__Your guild__");
    expect(fields[0]!.value).toContain("• Boss 1 · <t:");
    const many = Array.from({ length: 60 }, (_, i) => row(`g${i}`, 3052, 1, "2026-12-10T00:00:00Z"));
    const crowd = new Map(Array.from({ length: 60 }, (_, i) => [`g${i}`, { id: `g${i}`, name: `Guild with a long name number ${i} **bold**`, slug: null }]));
    const [big] = perRaidEmbedFields(buildPerRaidBoards(many, crowd, known), "fr", { top: 60 });
    expect(big!.value.length).toBeLessThanOrEqual(1024);
    expect(big!.value).not.toContain("**bold**");
    expect(big!.name).toContain("60 guildes");
  });
  it("builds the /leaderboard raids embed, with the opening date before any kill", async () => {
    const { raidBoardEmbed } = await import("../src/commands/raid-board.js");
    const empty = raidBoardEmbed(buildRaidBoard([], guilds), "en", new Date("2026-12-01T00:00:00Z"), { siteUrl: "https://guilded.example" }).toJSON();
    expect(empty.description).toContain("Raids open <t:");
    expect(empty.url).toBe("https://guilded.example/leaderboards/raids/");
    const full = raidBoardEmbed(buildRaidBoard(kills, guilds, known), "fr", NOW, { ownGuildId: "a" }).toJSON();
    expect(full.title).toBe("Progression en raid");
    expect(full.fields).toHaveLength(2);
    expect(full.fields![0]!.value).toContain("__Ta guilde__");
  }, 30_000);
});

describe("per-raid page wiring", () => {
  it("the Worker forwards a raid's own page to the bot", async () => {
    const worker = (await import("../worker/index.mjs")).default;
    const upstream = vi.fn(async () => new Response("ok", { headers: { "content-type": "text/html" } }));
    vi.stubGlobal("fetch", upstream);
    try {
      await worker.fetch(new Request("https://guilded.kcaron.top/forever/leaderboards/raids/3052/", { headers: { accept: "text/html" } }), { ASSETS: { fetch: vi.fn(async () => new Response("website")) } });
      expect(String((upstream.mock.calls.at(-1) as unknown[])[0])).toContain("/leaderboards/raids/3052/");
    } finally { vi.unstubAllGlobals(); }
  });
});

describe("raid speed (Warcraft Logs style, 10 Dec 2026)", () => {
  it("takes the 5th fastest guild as the reference once five guilds have a time, never below a quarter of the median", async () => {
    const { raidSpeedReference, raidSpeedPoints } = await import("../src/services/raid-boards.js");
    expect(raidSpeedReference([])).toBeNull();
    expect(raidSpeedReference([300, 200])).toBe(200);
    expect(raidSpeedReference([1, 200, 210, 220, 230, 240])).toBe(230);
    expect(raidSpeedReference([1, 400, 400])).toBe(100);
    expect(raidSpeedPoints(200, 200)).toBe(100);
    expect(raidSpeedPoints(100, 200)).toBe(150);
    expect(raidSpeedPoints(10_000, 200)).toBe(20);
  });

  it("scores each guild's best time and keeps progression as the ranking", async () => {
    const { buildPerRaidBoards } = await import("../src/services/raid-boards.js");
    const at = (h: number) => new Date(Date.UTC(2026, 11, 10, h));
    const kill = (guildId: string, encounterId: number, h: number, durationSec: number) =>
      ({ guildId, instanceId: 3052, instanceName: "Barrow Deeps", encounterId, bossName: `Boss ${encounterId}`, killedAt: at(h), durationSec, reporters: 1 });
    const guilds = new Map([["a", { name: "Alpha" }], ["b", { name: "Beta" }]]);
    const [board] = buildPerRaidBoards([
      kill("a", 1, 1, 300), kill("a", 1, 5, 150), kill("a", 2, 2, 200),
      kill("b", 1, 3, 150), kill("b", 2, 4, 100)
    ], guilds, new Map([[3052, 2]]));
    const [alpha, beta] = board!.rows;
    expect(alpha!.guild.name).toBe("Alpha");
    expect(alpha!.kills[0]).toMatchObject({ durationSec: 300, bestSec: 150, speed: 100 });
    expect(alpha!.kills[1]).toMatchObject({ bestSec: 200, speed: 50 });
    expect(alpha!.speed).toBe(75);
    expect(beta!.speed).toBe(100);
  });
});

describe("a raid's secret boss (Umbrinoth, 31 December 2026)", () => {
  const guilds = new Map<string, BoardGuild>([["a", { id: "a", name: "Alpha", slug: null }], ["b", { id: "b", name: "Beta", slug: null }]]);
  const eight = Object.keys(RAID_CATALOG[3052]!.bosses).map(Number).filter((id) => id !== 3488);
  const at = (hour: number) => new Date(Date.UTC(2026, 11, 10, hour));
  const kill = (guildId: string, encounterId: number, hour: number): BoardKill => ({ guildId, instanceId: 3052, instanceName: "Barrow Deeps", encounterId, bossName: RAID_CATALOG[3052]!.bosses[encounterId]!.en,
    difficultyId: 175, difficultyName: null, killedAt: at(hour), reporters: 1 });
  const board = buildRaidBoard([...eight.map((id, i) => kill("a", id, i)), ...eight.map((id, i) => kill("b", id, i + 1)), kill("b", 3488, 12)], guilds, knownBossCounts([]));
  const raid = board.raids[0]!;

  it("ranks the guild that killed him first, and eight bosses still clear the raid", () => {
    expect(raid.knownBosses).toBe(8);
    expect(raid.rows.map((row) => [row.guild.name, row.bosses])).toEqual([["Beta", 9], ["Alpha", 8]]);
    // The clear is the eighth boss, not the secret one that fell hours later.
    expect(raid.rows.map((row) => row.fullClearAt)).toEqual([at(8), at(7)]);
  });
  it("shows 9/9 for that guild, 8/8 for the others, and names him as the secret boss", () => {
    const html = singleRaidBody(raid, { t: (en: string) => en, lang: "en", now: NOW });
    expect(html).toContain("9/9<div");
    expect(html).toContain("8/8<div");
    expect(html).not.toContain("9/8");
    expect(html).toContain('Umbrinoth <span class="muted">(secret boss)</span>');
  });
});

describe("the raid pages' boss list, figures and links (WS12)", () => {
  const T0 = Date.UTC(2026, 11, 10);
  const guilds = new Map<string, BoardGuild>([["a", { id: "a", name: "Alpha <One>", slug: "alpha" }], ["b", { id: "b", name: "Beta", slug: null }]]);
  const kill = (guildId: string, encounterId: number, hour: number, durationSec: number | null = null): BoardKill => ({ guildId, instanceId: 3052, instanceName: "Barrow Deeps", encounterId, bossName: encounterId === 3491 ? "Chillhowl" : "Elder Tangleclaw", difficultyId: 3, difficultyName: null, killedAt: new Date(T0 + hour * 3_600_000), reporters: 1, durationSec });
  const board = buildRaidBoard([kill("a", 3491, 2, 300), kill("b", 3491, 1, 420), kill("a", 3491, 170, 250), kill("a", 3486, 3)], guilds, new Map([[3052, 8]]));
  const ctx = (lang: "en" | "fr") => ({ t: (en: string, fr: string) => lang === "fr" ? fr : en, lang, now: new Date("2026-12-20T00:00:00Z") });

  it("counts every kill of a boss, the guilds that did it, the first one and the fastest", () => {
    expect(board.raids[0]!.bossCounts).toEqual([
      { encounterId: 3491, bossName: "Chillhowl", kills: 3, guilds: 2, first: { guild: guilds.get("b"), killedAt: new Date(T0 + 3_600_000) }, bestSec: 250 },
      { encounterId: 3486, bossName: "Elder Tangleclaw", kills: 1, guilds: 1, first: { guild: guilds.get("a"), killedAt: new Date(T0 + 3 * 3_600_000) }, bestSec: null }
    ]);
  });
  it("lists every known boss of the raid, the ones still standing last, with guild names escaped", () => {
    const html = singleRaidBody(board.raids[0]!, ctx("en")), list = html.slice(html.indexOf('id="bosses"'), html.indexOf('id="guild-kills"'));
    // The eight, and the secret ninth.
    expect(list.match(/<tr><td>/g)).toHaveLength(9);
    expect(list.indexOf("Chillhowl")).toBeLessThan(list.indexOf("Amethrax"));
    expect(list).toContain("Not killed yet");
    expect(html).toContain("<dd>2/8</dd>");
    expect(html).not.toContain("Alpha <One>");
    expect(singleRaidBody(board.raids[0]!, ctx("fr"))).toContain("Pas encore tué");
  });
  it.each(["en", "fr"] as const)("links only to parts that are on the page (%s)", (lang) => {
    for (const html of [raidBoardBody(board, ctx(lang)), singleRaidBody(board.raids[0]!, ctx(lang))]) {
      const nav = /<nav class="page-parts"[\s\S]*?<\/nav>/.exec(html)![0], targets = [...nav.matchAll(/href="#([^"]+)"/g)].map((match) => match[1]!);
      expect(targets.length).toBeGreaterThan(2);
      for (const target of targets) expect(html.split(` id="${target}"`)).toHaveLength(2);
    }
  });
  it("a guild search shows its results first, without the figures", () => {
    expect(raidBoardBody(board, ctx("en"), "beta")).not.toContain('<dl class="raid-stats">');
  });
  it("Onyxia's Lair keeps its English name in French", () => {
    expect(RAID_CATALOG[249]!.name.fr).toBe("Onyxia's Lair");
  });
});
