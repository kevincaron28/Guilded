/* eslint-disable @typescript-eslint/no-explicit-any -- minimal in-memory database fakes */
import { describe, expect, it, vi } from "vitest";
import { applyRaidKills, applyRaidLockouts, applyRaidPulls, guildLockouts, lockoutText, parseRaidLockouts, parseRaidPulls, raidInstanceOf, bossAllowed, buildRaidBoard, checkRaidKill, DEVICE_KILLS_PER_GUILD_PER_DAY, killCode, knownNamesIn, parseRaidKills, plainText, publicBoardKills, RAID_CATALOG, raidBoardBody, raidBoardJson, RAIDS_OPEN_AT,
  setRaidKillVoid, unknownRaidBosses, type BoardGuild, type BoardKill, type RaidKillUpload } from "../src/services/raid-progress.js";
import { exportRaidKills, exportRaidLockouts, exportRaidPulls } from "../companion/lua-export-content.mjs";

const NOW = new Date("2026-12-10T12:00:00Z");
const at = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);
const kill = (over: Partial<RaidKillUpload> = {}): RaidKillUpload => ({ ref: "RK-1", instanceId: 9001, instance: "Test Raid", encounterId: 1, boss: "Boss One", difficultyId: 14, groupSize: 10, guildCount: 9,
  guildNames: ["Alice", "Bea"], at: at("2026-12-10T10:00:00Z"), ...over });

describe("raid kill checks", () => {
  it("accepts a guild raid and refuses pugs, future and stale kills", () => {
    expect(checkRaidKill(kill(), NOW, "member").ok).toBe(true);
    expect(checkRaidKill(kill({ guildCount: 3 }), NOW, "member")).toEqual({ ok: false, reason: "not-guild-raid" });
    expect(checkRaidKill(kill({ guildCount: 11 }), NOW, "member")).toEqual({ ok: false, reason: "not-guild-raid" });
    expect(checkRaidKill(kill({ at: at("2026-12-11T10:00:00Z") }), NOW, "member")).toEqual({ ok: false, reason: "future" });
    expect(checkRaidKill(kill({ at: at("2027-01-01T10:00:00Z") }), new Date("2027-03-01T00:00:00Z"), "member")).toEqual({ ok: false, reason: "old" });
  });
  it("lets an unsigned device speak only for a kill its own character was in", () => {
    expect(checkRaidKill(kill(), NOW, "device", new Set(["alice"])).ok).toBe(true);
    expect(checkRaidKill(kill(), NOW, "device", new Set(["stranger"]))).toEqual({ ok: false, reason: "reporter-not-in-kill" });
  });
  it("drops malformed rows one by one", () => {
    expect(parseRaidKills([kill(), { ref: "x" }, null, kill({ ref: "RK-2" })])).toHaveLength(2);
  });
});

describe("raid board", () => {
  const guilds = new Map<string, BoardGuild>([["a", { id: "a", name: "Alpha", slug: "alpha" }], ["b", { id: "b", name: "Beta", slug: null }]]);
  const row = (guildId: string, encounterId: number, iso: string, reporters = 1): BoardKill => ({ guildId, instanceId: 9001, instanceName: "Test Raid", encounterId, bossName: `Boss ${encounterId}`,
    difficultyId: 14, difficultyName: "Normal", killedAt: new Date(iso), reporters });
  it("ranks by bosses, then the earlier last kill, and finds the first kill of each boss", () => {
    const board = buildRaidBoard([row("a", 1, "2026-12-09T20:00:00Z"), row("a", 2, "2026-12-10T20:00:00Z"), row("b", 1, "2026-12-09T19:00:00Z"), row("b", 2, "2026-12-10T19:00:00Z"),
      row("b", 2, "2026-12-11T19:00:00Z"), row("zzz", 3, "2026-12-09T10:00:00Z")], guilds);
    expect(board.rows.map((r) => [r.guild.name, r.bosses])).toEqual([["Beta", 2], ["Alpha", 2]]);
    expect(board.firsts.map((f) => [f.encounterId, f.guild.name])).toEqual([[1, "Beta"], [2, "Beta"]]);
    expect(board.rows[0]!.worldFirsts).toBe(2);
    expect(board.totalKills).toBe(5);
  });
  it("shows the Raids open 9 December empty state before and after the opening, in both languages", () => {
    const empty = buildRaidBoard([], guilds);
    const en = raidBoardBody(empty, { t: (e) => e, lang: "en", now: new Date("2026-11-20T00:00:00Z") });
    expect(en).toContain("Raids open 9 December");
    const fr = raidBoardBody(empty, { t: (_e, f) => f, lang: "fr", now: new Date("2026-11-20T00:00:00Z") });
    expect(fr).toContain("Les raids ouvrent le 9 décembre");
    expect(raidBoardBody(empty, { t: (e) => e, lang: "en", now: NOW })).toContain("No raid kill is on the board yet");
    // The launch page: a countdown, the three raids, the steps, and no promise that kills show by themselves.
    expect(en).toContain("20 days to go.");
    for (const part of ["Barrow Deeps", "Hyjal Summit", "Onyxia&#39;s Lair", "confirms each boss by hand", 'href="/download/"']) expect(en).toContain(part);
    expect(fr).toContain('href="/fr/download/"');
    expect(en).not.toContain("by themselves");
    // Marketing plan step 10: the call to action sits right under the title, before the board.
    expect(en.indexOf('class="join-strip"')).toBeGreaterThan(en.indexOf("<h1>"));
    expect(en.indexOf('class="join-strip"')).toBeLessThan(en.indexOf("Raids open 9 December"));
    expect(fr).toContain("Mettez votre guilde sur ce classement");
    expect(raidBoardJson(empty, new Date("2026-11-20T00:00:00Z"))).toMatchObject({ open: false, opensAt: RAIDS_OPEN_AT.toISOString(), guilds: [], firsts: [] });
  });
  it("renders escaped names", () => {
    const evil = new Map<string, BoardGuild>([["a", { id: "a", name: "<b>x</b>", slug: null }]]);
    expect(raidBoardBody(buildRaidBoard([row("a", 1, "2026-12-09T20:00:00Z")], evil), { t: (e) => e, lang: "en", now: NOW })).not.toContain("<b>x</b>");
  });
});

function fakeDb(roster: string[] = ["alice", "bea", "cara"], linked: string[] = []) {
  const rows: any[] = [];
  const db = {
    guildRosterEntry: { findMany: async () => roster.map((nameKey) => ({ nameKey })) },
    character: { findMany: async () => linked.map((name) => ({ name })) },
    raidKill: {
      count: async ({ where }: any) => rows.filter((r) => !where.trust || r.trust === where.trust).length,
      findFirst: async ({ where }: any) => rows.find((r) => r.guildId === where.guildId && r.encounterId === where.encounterId && r.killedAt >= where.killedAt.gte && r.killedAt <= where.killedAt.lte) ?? null,
      findMany: async ({ where }: any) => rows.filter((r) => (!where.guildId || r.guildId === where.guildId) && (!where.id?.endsWith || r.id.endsWith(where.id.endsWith))).slice(0, 2),
      update: async ({ where, data }: any) => {
        const r = rows.find((x) => x.id === where.id)!;
        for (const [field, value] of Object.entries(data)) r[field] = (value as any)?.increment !== undefined ? r[field] + (value as any).increment : value;
      },
      create: async ({ data }: any) => { rows.push({ id: `kill000${rows.length}abcdef`, reporters: 1, valid: true, ...data }); }
    },
    raidKillRefusal: {
      upsert: async ({ where, create, update }: any) => {
        const id = where.guildId_instanceId_encounterId_reason;
        const found = refusals.find((r) => r.guildId === id.guildId && r.instanceId === id.instanceId && r.encounterId === id.encounterId && r.reason === id.reason);
        if (found) { found.count += update.count.increment; found.lastAt = update.lastAt; } else refusals.push({ ...create });
      }
    },
    raidPull: {
      findUnique: async ({ where }: any) => { const id = where.guildId_instanceId_encounterId_difficultyId; return pulls.find((p) => p.guildId === id.guildId && p.instanceId === id.instanceId && p.encounterId === id.encounterId && p.difficultyId === id.difficultyId) ?? null; },
      upsert: async ({ where, create, update }: any) => {
        const id = where.guildId_instanceId_encounterId_difficultyId;
        const found = pulls.find((p) => p.guildId === id.guildId && p.instanceId === id.instanceId && p.encounterId === id.encounterId && p.difficultyId === id.difficultyId);
        if (found) Object.assign(found, update); else pulls.push({ ...create });
      }
    },
    raidLockout: {
      findFirst: async ({ where }: any) => lockouts.find((l) => l.guildId === where.guildId && l.characterKey === where.characterKey && l.seenAt > where.seenAt.gt) ?? null,
      deleteMany: async ({ where }: any) => { for (let i = lockouts.length - 1; i >= 0; i -= 1) { const l = lockouts[i]; if (l.guildId === where.guildId && (where.characterKey ? l.characterKey === where.characterKey : l.resetAt < where.resetAt.lt)) lockouts.splice(i, 1); } return { count: 0 }; },
      create: async ({ data }: any) => { lockouts.push({ ...data }); },
      findMany: async ({ where }: any) => lockouts.filter((l) => l.guildId === where.guildId && l.resetAt > where.resetAt.gt)
    },
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops)
  };
  const refusals: any[] = [], pulls: any[] = [], lockouts: any[] = [];
  return { db: db as any, rows, refusals, pulls, lockouts };
}

describe("applying kills", () => {
  it("stores a kill once, counts another member's report as a witness, and is idempotent", async () => {
    const { db, rows } = fakeDb();
    expect(await applyRaidKills(db, { guildId: "g", trust: "member", kills: [kill()], now: NOW })).toMatchObject({ stored: 1 });
    expect(await applyRaidKills(db, { guildId: "g", trust: "member", kills: [kill()], now: NOW })).toMatchObject({ stored: 0, confirmed: 0 });
    expect(await applyRaidKills(db, { guildId: "g", trust: "member", kills: [kill({ at: at("2026-12-10T10:00:20Z") })], now: NOW })).toMatchObject({ confirmed: 1 });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.reporters).toBe(2);
  });
  it("refuses a pug raid", async () => {
    const { db, rows } = fakeDb();
    expect(await applyRaidKills(db, { guildId: "g", trust: "member", kills: [kill({ guildCount: 3 })], now: NOW })).toMatchObject({ stored: 0, refused: 1 });
    expect(rows).toHaveLength(0);
  });
});

// Audit 2 December 2026, finding #1: forged raid kills (a device key alone could invent kills for any guild, with its own text).
describe("forged raid kills", () => {
  it("refuses kills before the raids open, whatever the clock says", () => {
    expect(checkRaidKill(kill({ at: at("2026-12-09T22:59:59Z") }), NOW, "member")).toEqual({ ok: false, reason: "before-open" });
    expect(checkRaidKill(kill({ at: at("2026-12-09T23:00:00Z") }), NOW, "member").ok).toBe(true);
  });
  it("refuses a boss a known raid does not list", () => {
    expect(bossAllowed(9001, 1, {})).toBe(true);
    const catalog = { 9001: { name: { en: "Test Raid", fr: "Raid test" }, bosses: { 1: { en: "Boss One", fr: "Boss un" } } } };
    expect(bossAllowed(9001, 1, catalog)).toBe(true);
    expect(bossAllowed(9001, 2, catalog)).toBe(false);
    RAID_CATALOG[9001] = catalog[9001];
    try {
      expect(checkRaidKill(kill({ encounterId: 2 }), NOW, "member")).toEqual({ ok: false, reason: "unknown-boss" });
      expect(checkRaidKill(kill(), NOW, "member").ok).toBe(true);
    } finally { delete RAID_CATALOG[9001]; }
  });
  it("refuses a kill that names none of the guild's own characters, even from a paired member", async () => {
    const { db, rows } = fakeDb();
    const result = await applyRaidKills(db, { guildId: "g", trust: "member", kills: [kill({ guildNames: ["Mallory", "Trudy"] })], now: NOW });
    expect(result).toMatchObject({ stored: 0, refused: 1, reasons: { "no-known-member": 1 } });
    expect(rows).toHaveLength(0);
  });
  it("matches linked characters and a first name against the roster's full name", async () => {
    const { db } = fakeDb(["alice stormwind"], ["Bea"]);
    expect(await applyRaidKills(db, { guildId: "g", trust: "member", kills: [kill({ guildNames: ["Alice"] })], now: NOW })).toMatchObject({ stored: 1 });
    expect(await applyRaidKills(db, { guildId: "g", trust: "member", kills: [kill({ ref: "RK-2", encounterId: 2, guildNames: ["Bea"] })], now: NOW })).toMatchObject({ stored: 1 });
    expect(knownNamesIn({ guildNames: ["Alice", "Bea Brightwater", "Zed"] }, new Set(["alice stormwind", "bea"]))).toEqual(["alice", "bea brightwater"]);
    // A first name shared by two full names on the roster matches neither.
    expect(knownNamesIn({ guildNames: ["Alice"] }, new Set(["alice stormwind", "alice dawn"]))).toEqual([]);
  });
  it("refuses an unsigned device that names its own invented character, or too few of the guild's", async () => {
    const { db, rows } = fakeDb();
    // The attacker's own character is in the kill but not in the guild.
    expect(await applyRaidKills(db, { guildId: "g", trust: "device", reporterKeys: new Set(["mallory"]), kills: [kill({ guildNames: ["Mallory", "Alice", "Bea", "Cara"] })], now: NOW }))
      .toMatchObject({ stored: 0, reasons: { "no-known-member": 1 } });
    // A real member's name as the device's own, but only two of the guild's characters.
    expect(await applyRaidKills(db, { guildId: "g", trust: "device", reporterKeys: new Set(["alice"]), kills: [kill({ guildNames: ["Alice", "Bea", "Mallory"] })], now: NOW }))
      .toMatchObject({ stored: 0, reasons: { "no-known-member": 1 } });
    // Its own character absent from the kill.
    expect(await applyRaidKills(db, { guildId: "g", trust: "device", reporterKeys: new Set(["dora"]), kills: [kill({ guildNames: ["Alice", "Bea", "Cara"] })], now: NOW }))
      .toMatchObject({ stored: 0, reasons: { "reporter-not-in-kill": 1 } });
    expect(rows).toHaveLength(0);
  });
  it("stores a believable device kill as a device kill, never raising the confirmed count, and a member's report makes it a member kill", async () => {
    const { db, rows } = fakeDb();
    const names = ["Alice", "Bea", "Cara"];
    expect(await applyRaidKills(db, { guildId: "g", trust: "device", reporterKeys: new Set(["alice"]), kills: [kill({ guildNames: names })], now: NOW })).toMatchObject({ stored: 1 });
    expect(rows[0]).toMatchObject({ trust: "device", reporters: 1 });
    expect(await applyRaidKills(db, { guildId: "g", trust: "device", reporterKeys: new Set(["bea"]), kills: [kill({ guildNames: names, at: at("2026-12-10T10:00:30Z") })], now: NOW })).toMatchObject({ confirmed: 0 });
    expect(rows[0]!.reporters).toBe(1);
    expect(await applyRaidKills(db, { guildId: "g", trust: "member", kills: [kill({ guildNames: names })], now: NOW })).toMatchObject({ confirmed: 1 });
    expect(rows[0]).toMatchObject({ trust: "member", reporters: 2 });
  });
  it("gives device kills their own daily room, so forged ones cannot block real ones", async () => {
    const { db, rows } = fakeDb();
    const flood = Array.from({ length: DEVICE_KILLS_PER_GUILD_PER_DAY + 5 }, (_, i) => kill({ ref: `RK-${i}`, encounterId: 100 + i, guildNames: ["Alice", "Bea", "Cara"] }));
    const device = await applyRaidKills(db, { guildId: "g", trust: "device", reporterKeys: new Set(["alice"]), kills: flood, now: NOW });
    expect(device).toMatchObject({ stored: DEVICE_KILLS_PER_GUILD_PER_DAY, reasons: { room: 5 } });
    expect(await applyRaidKills(db, { guildId: "g", trust: "member", kills: [kill({ encounterId: 1 })], now: NOW })).toMatchObject({ stored: 1 });
    expect(rows.filter((r) => r.trust === "member")).toHaveLength(1);
  });
  it("cleans every text an upload sends", () => {
    expect(plainText("<script>alert(1)</script>", 60)).toBe("script alert(1) /script");
    expect(plainText("@everyone [win](https://evil.example/x) discord.gg/abc", 60)).toBe("everyone win (");
    expect(plainText("Ony\u0000xia\u202E\u200B **bold** `code` |cffff0000red|r", 60)).toBe("Ony xia bold code cffff0000red r");
    const [row] = parseRaidKills([{ ...kill(), boss: "<img src=x onerror=alert(1)>", difficulty: "@here", guildNames: ["<b>Alice</b>", "@@@"] }]);
    expect(row!.boss).not.toMatch(/[<>]/u);
    expect(row!.difficulty).toBe("here");
    expect(row!.guildNames).toEqual(["b Alice /b"]);
  });
});

describe("the public raid board", () => {
  const raw = (over: Partial<BoardKill> = {}): BoardKill => ({ guildId: "a", instanceId: 9001, instanceName: "Forged <Raid>", encounterId: 1, bossName: "Buy gold at evil.example",
    difficultyId: 9, difficultyName: "visit evil", killedAt: new Date("2026-12-10T10:00:00Z"), reporters: 1, ...over });
  it("shows only known bosses, under the known names, never the uploaded text", () => {
    const approved = [{ instanceId: 9001, encounterId: 1, instanceName: "Hyjal Summit", bossName: "First Boss" }];
    const shown = publicBoardKills([raw(), raw({ encounterId: 2 }), raw({ instanceId: 9002 })], approved, {});
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ instanceName: "Hyjal Summit", bossName: "First Boss", difficultyName: "40 players" });
    expect(publicBoardKills([raw({ difficultyId: 77 })], approved, {})[0]!.difficultyName).toBeNull();
    expect(publicBoardKills([raw()], [], {})).toHaveLength(0);
    const catalog = { 9001: { name: { en: "Barrow Deeps", fr: "Profondeurs" }, bosses: { 1: { en: "Catalog Boss", fr: "Boss" } } } };
    expect(publicBoardKills([raw()], [], catalog)[0]).toMatchObject({ instanceName: "Barrow Deeps", bossName: "Catalog Boss" });
  });
  it("lists the bosses members killed that nobody approved yet", async () => {
    const rows = [{ instanceId: 9001, encounterId: 1, instanceName: "R", bossName: "B1", guildId: "a" }, { instanceId: 9001, encounterId: 1, instanceName: "R", bossName: "B1", guildId: "b" },
      { instanceId: 9001, encounterId: 2, instanceName: "R", bossName: "B2", guildId: "a" }];
    const db = { raidKill: { findMany: vi.fn(async () => rows) }, raidBossKnown: { findMany: vi.fn(async () => [{ instanceId: 9001, encounterId: 2 }]) } };
    expect(await unknownRaidBosses(db as any)).toEqual([{ instanceId: 9001, encounterId: 1, instanceName: "R", bossName: "B1", guilds: 2 }]);
    expect((db.raidKill.findMany.mock.calls[0] as any[])[0].where).toMatchObject({ valid: true, trust: "member" });
  });
});

describe("voiding a raid kill", () => {
  async function seeded() {
    const { db, rows } = fakeDb();
    await applyRaidKills(db, { guildId: "g", trust: "member", kills: [kill()], now: NOW });
    rows.push({ ...rows[0], id: "otherguildkill9", guildId: "other" });
    return { db, rows };
  }
  it("voids and restores by code, records who and why, and an officer reaches only their own guild", async () => {
    const { db, rows } = await seeded();
    const code = killCode(rows[0]!.id);
    expect(await setRaidKillVoid(db, { code: "dkill9", guildId: "g", actorId: "officer" })).toEqual({ ok: false, reason: "none" });
    const done = await setRaidKillVoid(db, { code, guildId: "g", actorId: "officer", reason: "fake <b>kill</b>", now: NOW });
    expect(done.ok).toBe(true);
    expect(rows[0]).toMatchObject({ valid: false, voidedBy: "officer", voidReason: "fake b kill /b", voidedAt: NOW });
    expect(await setRaidKillVoid(db, { code, guildId: "g", actorId: "officer" })).toEqual({ ok: false, reason: "unchanged" });
    // A resent upload of a voided kill changes nothing.
    expect(await applyRaidKills(db, { guildId: "g", trust: "member", kills: [kill()], now: NOW })).toMatchObject({ stored: 0, confirmed: 0 });
    expect(rows[0]!.valid).toBe(false);
    expect(await setRaidKillVoid(db, { code, guildId: "g", actorId: "officer", restore: true })).toMatchObject({ ok: true });
    expect(rows[0]).toMatchObject({ valid: true, voidedBy: null, voidReason: null });
  });
  it("lets the owner void any guild's kill, and refuses codes that are too short or ambiguous", async () => {
    const { db, rows } = await seeded();
    expect(await setRaidKillVoid(db, { code: "dkill9", guildId: null, actorId: "owner", reason: "forged" })).toMatchObject({ ok: true, kill: { guildId: "other" } });
    expect(rows[1]!.valid).toBe(false);
    expect(await setRaidKillVoid(db, { code: "abc", guildId: null, actorId: "owner" })).toEqual({ ok: false, reason: "none" });
    expect(await setRaidKillVoid(db, { code: "ill9xx", guildId: null, actorId: "owner" })).toEqual({ ok: false, reason: "none" });
    rows.push({ ...rows[0], id: "zzzz00abcdef" });
    expect(await setRaidKillVoid(db, { code: "abcdef", guildId: null, actorId: "owner" })).toEqual({ ok: false, reason: "ambiguous" });
  });
});

describe("companion export", () => {
  it("whitelists the addon's kills and drops malformed rows", () => {
    const rows = exportRaidKills({ raidProgress: { kills: {
      a: { ref: "RK-1", instanceId: 9001, instance: "Test Raid", encounterId: 1, boss: "B|oss", difficultyId: 14, groupSize: 10, guildCount: 9, guildNames: ["Alice"], at: 1800000000, durationSec: 300, extra: "x" },
      b: { ref: "bad" } } } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).not.toHaveProperty("extra");
    expect(rows[0]!.boss).toBe("B oss");
  });
});

describe("raid board wiring", () => {
  it("is in the hub tabs and the Worker forwards its page and JSON to the bot", async () => {
    const { hubTabs } = await import("../src/services/leaderboard-hub.js");
    expect(hubTabs((e: string) => e, "en", "raids")).toContain("/leaderboards/raids/");
    const worker = (await import("../worker/index.mjs")).default;
    const upstream = vi.fn(async () => new Response("ok", { headers: { "content-type": "text/html" } }));
    vi.stubGlobal("fetch", upstream);
    for (const path of ["/forever/leaderboards/raids/", "/forever/leaderboards/raids.json"]) {
      await worker.fetch(new Request(`https://guilded.kcaron.top${path}`, { headers: { accept: "text/html" } }), { ASSETS: { fetch: vi.fn(async () => new Response("website")) } });
      expect(String((upstream.mock.calls.at(-1) as unknown[])[0])).toContain(path.replace("/forever", ""));
    }
    vi.unstubAllGlobals();
  });
  it("is a static sitemap page", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("scripts/build-site.mjs", "utf8")).toContain('"leaderboards/raids/"');
  });
});

describe("refusals, pulls and lockouts (10 Dec 2026)", () => {
  it("keeps why kills were refused, counted per boss and reason", async () => {
    const { db, refusals } = fakeDb();
    await applyRaidKills(db, { guildId: "g", trust: "member", kills: [kill({ guildCount: 3 }), kill({ ref: "RK-x", guildCount: 3 })], now: NOW });
    expect(refusals).toHaveLength(1);
    expect(refusals[0]).toMatchObject({ guildId: "g", reason: "not-guild-raid", count: 2 });
    await applyRaidKills(db, { guildId: "g", trust: "member", kills: [kill({ guildCount: 3 })], now: NOW });
    expect(refusals[0].count).toBe(3);
  });
  it("stores a guild's wipes as the most any report saw, the longest pull and the lowest boss health", async () => {
    const { db, pulls } = fakeDb();
    const base = { instanceId: 3052, instance: "Barrow Deeps", encounterId: 3491, boss: "x", difficultyId: 3, groupSize: 10, guildCount: 8, guildNames: ["Alice", "Bea"],
      firstAt: at("2026-12-10T09:00:00Z"), lastAt: at("2026-12-10T10:00:00Z") };
    expect(await applyRaidPulls(db, { guildId: "g", trust: "member", pulls: parseRaidPulls([{ ...base, wipes: 4, longestSec: 200, bestPct: 0.3 }]), now: NOW })).toBe(1);
    await applyRaidPulls(db, { guildId: "g", trust: "member", pulls: parseRaidPulls([{ ...base, wipes: 3, longestSec: 260, bestPct: 0.45 }]), now: NOW });
    expect(pulls[0]).toMatchObject({ wipes: 4, longestSec: 260, bestPct: 0.3, bossName: "Chillhowl" });
    // Not a guild raid, or nobody the guild knows: not stored.
    expect(await applyRaidPulls(db, { guildId: "g", trust: "member", pulls: parseRaidPulls([{ ...base, encounterId: 3486, wipes: 2, guildCount: 2 }]), now: NOW })).toBe(0);
    expect(await applyRaidPulls(db, { guildId: "g", trust: "member", pulls: parseRaidPulls([{ ...base, encounterId: 3486, wipes: 2, guildNames: ["Mallory"] }]), now: NOW })).toBe(0);
  });
  it("replaces a guild character's lockouts, keeps only known raids, and a device only for its own characters", async () => {
    const { db } = fakeDb();
    const reset = at("2026-12-15T15:00:00Z");
    const upload = parseRaidLockouts([{ character: "Alice", at: at("2026-12-10T10:00:00Z"), rows: [
      { instanceId: 249, instance: "Onyxia's Lair", killed: 1, total: 1, resetAt: reset }, { instanceId: 409, instance: "Molten Core", killed: 2, total: 10, resetAt: reset }] },
      { character: "Mallory", at: at("2026-12-10T10:00:00Z"), rows: [{ instanceId: 249, instance: "x", killed: 1, total: 1, resetAt: reset }] }]);
    expect(await applyRaidLockouts(db, { guildId: "g", trust: "member", lockouts: upload, now: NOW })).toBe(1);
    const map = await guildLockouts(db, "g", NOW);
    expect(lockoutText(map.get("alice")!)).toBe("Onyxia's Lair 1/1");
    expect(map.has("mallory")).toBe(false);
    // A later report with nothing saved: the character reported, no lockout.
    await applyRaidLockouts(db, { guildId: "g", trust: "member", lockouts: parseRaidLockouts([{ character: "Alice", at: at("2026-12-10T10:30:00Z"), rows: [] }]), now: NOW });
    expect((await guildLockouts(db, "g", NOW)).get("alice")).toEqual([]);
    expect(await applyRaidLockouts(db, { guildId: "g", trust: "device", reporterKeys: new Set(["bea"]), lockouts: upload, now: NOW })).toBe(0);
  });
  it("finds a sign-up's raid from its title or its core's size", () => {
    expect(raidInstanceOf("Ony tonight 20h")).toBe(249);
    expect(raidInstanceOf("Barrow Deeps full clear")).toBe(3052);
    expect(raidInstanceOf("Hyjal prog")).toBe(2981);
    expect(raidInstanceOf("Raid night", 10)).toBe(3052);
    expect(raidInstanceOf("Phony event")).toBeNull();
  });
});

describe("companion export of pulls and lockouts", () => {
  it("exports well-formed pulls and lockouts and drops the rest, and the bot parses them", () => {
    const pulls = exportRaidPulls({ raidProgress: { pulls: {
      a: { instanceId: 249, instance: "Onyxia's Lair", encounterId: 1084, boss: "Onyxia", difficultyId: 9, wipes: 3, longestSec: 240, bestPct: 0.1234, firstAt: at("2026-12-10T09:00:00Z"), lastAt: at("2026-12-10T10:00:00Z"), groupSize: 40, guildCount: 30, guildNames: ["Alice"] },
      b: { instanceId: 249, instance: "x", encounterId: 1084, wipes: 0, firstAt: 1, lastAt: 1, groupSize: 40, guildCount: 30 }
    } } });
    expect(pulls).toHaveLength(1);
    expect(pulls[0]).toMatchObject({ wipes: 3, bestPct: 0.123, longestSec: 240 });
    expect(parseRaidPulls(pulls)).toHaveLength(1);
    const lockouts = exportRaidLockouts({ raidProgress: { lockouts: { Alice: { at: at("2026-12-10T10:00:00Z"), rows: { 1: { instanceId: 249, instance: "Onyxia's Lair", killed: 1, total: 1, resetAt: at("2026-12-15T15:00:00Z") }, 2: { instanceId: 249, killed: 3, total: 1 } } } } } });
    expect(lockouts).toEqual([{ character: "Alice", at: at("2026-12-10T10:00:00Z"), rows: [{ instanceId: 249, instance: "Onyxia's Lair", difficultyId: 0, killed: 1, total: 1, resetAt: at("2026-12-15T15:00:00Z") }] }]);
    expect(parseRaidLockouts(lockouts)[0]!.rows).toHaveLength(1);
  });
});

