/* eslint-disable @typescript-eslint/no-explicit-any -- in-memory stand-ins for the few Prisma calls each piece makes */
import { describe, expect, it, vi } from "vitest";
import { duelReporterExcluded, recordGlobalDuels, type ExternalDuelInput } from "../src/services/duel-global.js";
import { BOARD_HIDE_USER, NOBODY_HIDDEN, isHiddenPlayer, loadHiddenIdentity } from "../src/services/profile-privacy.js";
import { publicRunId, setBoardHide, setDuelReporterExcluded, setPublicRunVoid } from "../src/services/public-board-admin.js";
import { levelBoardBody, levelBoardJson, mergeLevelRows } from "../src/services/public-levels.js";
import { prismaLeaderboardStore } from "../src/services/public-leaderboard.js";
import { prismaPublicRunStore } from "../src/services/public-runs.js";
import { hubTabs } from "../src/services/leaderboard-hub.js";

// Board proof relax (2 December 2026, docs/plans/BOARD_PROOF_RELAX_2026-12-02.md): each relaxed gate, and each protection that stays.

const NOW = new Date("2026-12-10T12:00:00Z");
const at = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);
const rec = (over: Partial<ExternalDuelInput> = {}): ExternalDuelInput => ({ winner: "Aldric", winnerRealm: "Kronos", loser: "Brenna", loserRealm: "Kronos", at: at("2026-12-09T10:00:00Z"), reason: "knockout", side: "winner", ...over });
const carried = (carrier: string, author: string) => ({ reporterKey: `install:carried|${carrier}|${author}`, carried: true });

/** recordGlobalDuels' Prisma calls over arrays (the same shape as tests/duel-global.test.ts). */
function duelTx(excludedKeys: string[] = []) {
  const duels: any[] = [];
  const excluded = new Set(excludedKeys);
  let n = 0;
  const reports = () => duels.flatMap((d) => d.reports.map((r: any) => ({ ...r, duel: d })));
  const tx = {
    publicDuelExclusion: {
      findUnique: async ({ where }: any) => excluded.has(where.deviceId) ? { deviceId: where.deviceId } : null,
      findFirst: async ({ where }: any) => (where.deviceId.in as string[]).some((key) => excluded.has(key)) ? { deviceId: "x" } : null
    },
    duelChallenge: { findFirst: async () => null },
    publicDuelReport: {
      findFirst: async () => null,
      count: async ({ where }: any) => typeof where.reporterKey === "object"
        ? reports().filter((r) => r.reporterKey.startsWith(where.reporterKey.startsWith) && r.reportedAt >= where.reportedAt.gte && r.duel.held === where.duel.held).length
        : where.duel?.held !== undefined ? reports().filter((r) => r.deviceId === where.deviceId && r.duel.held === where.duel.held).length
          : reports().filter((r) => r.reporterKey === where.reporterKey && r.dayKey === where.dayKey && r.duel.counted === where.duel.counted).length,
      createMany: async () => ({ count: 0 })
    },
    publicDuel: {
      findFirst: async ({ where }: any) => duels.find((d) => d.winnerKey === where.winnerKey && d.loserKey === where.loserKey && d.endedAt >= where.endedAt.gte && d.endedAt <= where.endedAt.lte) ?? null,
      count: async ({ where }: any) => duels.filter((d) => d.pairKey === where.pairKey && d.dayKey === where.dayKey && d.counted === where.counted).length,
      create: async ({ data }: any) => { const { reports: r, ...rest } = data; duels.push({ ...rest, id: `d${++n}`, reports: r.create.map((x: any) => ({ reportedAt: NOW, ...x })) }); return null; },
      update: async () => null
    }
  };
  return { tx: tx as never, duels };
}

describe("relaxed: a duel a signed-in member's companion carried counts at once", () => {
  it("is stored counted and not held, like the author's own report", async () => {
    const { tx, duels } = duelTx();
    const out = await recordGlobalDuels(tx, carried("member:m1", "aldric-kronos"), [rec()], NOW);
    expect(out).toMatchObject({ recorded: 1, counted: 1, held: 0 });
    expect(duels[0]).toMatchObject({ held: false, counted: true, holdFlags: [] });
  });
  it("kept: a bare device's carry stays held until the other side's own report (audit finding #3)", async () => {
    const { tx, duels } = duelTx();
    await recordGlobalDuels(tx, carried("device:abc", "aldric-kronos"), [rec()], NOW);
    expect(duels[0]).toMatchObject({ held: true, counted: false, holdFlags: ["c"] });
  });
  it("kept: past the carrier's daily allowance a member's carry is held again", async () => {
    vi.stubEnv("RUN_INTEGRITY_CONFIG", JSON.stringify({ carriedConfirmationsPerDay: 1 }));
    try {
      const { tx, duels } = duelTx();
      await recordGlobalDuels(tx, carried("member:m1", "aldric-kronos"), [rec()], NOW);
      await recordGlobalDuels(tx, carried("member:m1", "aldric-kronos"), [rec({ loser: "Cedric", at: at("2026-12-09T11:00:00Z") })], NOW);
      expect(duels.map((d) => d.held)).toEqual([false, true]);
    } finally { vi.unstubAllEnvs(); }
  });
  it("kept: the owner's exclusion of a member also refuses the duels that member carries", async () => {
    const { tx, duels } = duelTx(["member:m1"]);
    const out = await recordGlobalDuels(tx, carried("member:m1", "aldric-kronos"), [rec()], NOW);
    expect(out).toMatchObject({ excluded: true, recorded: 0 });
    expect(duels).toHaveLength(0);
    expect((await recordGlobalDuels(duelTx(["member:m1"]).tx, { reporterKey: "member:m1" }, [rec()], NOW)).excluded).toBe(true);
  });
  it("matches an excluded reporter, a carrier and a device carrier by its id", () => {
    const out = new Set(["member:m1", "dev-9"]);
    expect(duelReporterExcluded(out, "member:m1")).toBe(true);
    expect(duelReporterExcluded(out, "install:carried|member:m1|aldric-kronos")).toBe(true);
    expect(duelReporterExcluded(out, "install:carried|device:dev-9|aldric-kronos")).toBe(true);
    expect(duelReporterExcluded(out, "install:carried|member:m2|aldric-kronos")).toBe(false);
    expect(duelReporterExcluded(new Set(), "member:m1")).toBe(false);
  });
});

describe("kept: the owner excludes a duel reporter", () => {
  it("stores a member key or the single PC whose code ends with the text, and lifts it", async () => {
    const rows = new Map<string, string>();
    const db = {
      publicDuelExclusion: { upsert: async ({ where, create }: any) => rows.set(where.deviceId, create.note), deleteMany: async ({ where }: any) => ({ count: rows.delete(where.deviceId) ? 1 : 0 }) },
      companionDevice: { findMany: async ({ where }: any) => ["cmdevice1abc", "cmdevice2xyz"].filter((id) => id.endsWith(where.id.endsWith)).map((id) => ({ id })) }
    } as never;
    expect(await setDuelReporterExcluded(db, "member:cm123456", true)).toBe("member:cm123456");
    expect(await setDuelReporterExcluded(db, "1abc", true)).toBe("cmdevice1abc");
    expect(await setDuelReporterExcluded(db, "zzzz", true)).toBeNull();
    expect([...rows.keys()]).toEqual(["member:cm123456", "cmdevice1abc"]);
    await setDuelReporterExcluded(db, "1abc", false);
    expect([...rows.keys()]).toEqual(["member:cm123456"]);
  });
});

/** setBoardHide's and setPublicRunVoid's Prisma calls. */
function adminDb(input: { roster?: string[]; linked?: string[]; runs?: any[] } = {}) {
  const hides: any[] = [];
  const runs = input.runs ?? [];
  const db = {
    publicBoardHide: {
      findUnique: async ({ where }: any) => hides.find((h) => h.nameKey === where.nameKey_realmKey.nameKey && h.realmKey === where.nameKey_realmKey.realmKey) ?? null,
      create: async ({ data }: any) => { hides.push({ id: `h${hides.length}`, ...data }); return null; },
      delete: async ({ where }: any) => { hides.splice(hides.findIndex((h) => h.id === where.id), 1); return null; },
      findMany: async () => hides.map((h) => ({ name: h.name, realmKey: h.realmKey }))
    },
    // Names are "<guild id>:<name>": every roster belongs to one server.
    character: { findFirst: async ({ where }: any) => (input.linked ?? []).some((entry) => entry.toLowerCase() === `${where.member.guildId}:${where.name.equals.toLowerCase()}`) ? { id: "c" } : null, findMany: async () => [] },
    guildRosterEntry: { findFirst: async ({ where }: any) => (input.roster ?? []).some((entry) => entry.toLowerCase() === `${where.guildId}:${where.nameKey}`) ? { id: "r" } : null },
    publicRun: {
      findUnique: async ({ where }: any) => runs.find((r) => r.id === where.id) ?? null,
      update: async ({ where, data }: any) => { Object.assign(runs.find((r) => r.id === where.id), data); return null; }
    },
    publicProfileHidden: { findMany: async () => [] },
    webCharacter: { findMany: async () => [] },
    deviceCharacter: { findMany: async () => [] }
  };
  return { db: db as never, hides, runs };
}

describe("kept: officers and the owner take a name off every public page", () => {
  it("an officer hides only a name of their own roster; the owner hides any name", async () => {
    const { db, hides } = adminDb({ roster: ["g1:kev caron"] });
    expect(await setBoardHide(db, { name: "Someone Else", guildId: "g1", actorId: "u1", reason: "x" })).toEqual({ ok: false, reason: "not-on-roster" });
    expect(await setBoardHide(db, { name: "Kev Caron", guildId: "g1", actorId: "u1", reason: "forged runs" })).toMatchObject({ ok: true, changed: true });
    expect(await setBoardHide(db, { name: "Someone Else", guildId: null, actorId: "owner", reason: "spam" })).toMatchObject({ ok: true, changed: true });
    expect(hides.map((h) => [h.nameKey, h.guildId])).toEqual([["kev caron", "g1"], ["someone else", null]]);
  });
  it("an officer cannot show a name the owner or another server hid", async () => {
    const { db } = adminDb({ roster: ["g1:kev caron"] });
    await setBoardHide(db, { name: "Kev Caron", guildId: null, actorId: "owner" });
    expect(await setBoardHide(db, { name: "Kev Caron", guildId: "g1", actorId: "u1", show: true })).toEqual({ ok: false, reason: "not-yours" });
    expect(await setBoardHide(db, { name: "Kev Caron", guildId: null, actorId: "owner", show: true })).toMatchObject({ ok: true, changed: true });
  });
  it("a hidden name reads like a hidden profile on every public page (no Discord id needed)", async () => {
    const { db } = adminDb({ roster: ["g1:kev caron"] });
    expect(await loadHiddenIdentity(db)).toBe(NOBODY_HIDDEN);
    await setBoardHide(db, { name: "Kev Caron", guildId: "g1", actorId: "u1" });
    const hidden = await loadHiddenIdentity(db);
    expect(hidden.users.has(BOARD_HIDE_USER)).toBe(true);
    expect(isHiddenPlayer(hidden, "Kev Caron", "Kronos")).toBe(true);
    expect(isHiddenPlayer(hidden, "Kev", "Kronos")).toBe(true);
    expect(isHiddenPlayer(hidden, "Brenna Stone", "Kronos")).toBe(false);
  });
});

describe("kept: officers and the owner void a public dungeon run", () => {
  const run = () => ({ id: "cmrun0001", status: "ACCEPTED", dungeonName: "The Deadmines", endedAt: NOW, players: [{ character: "Kev Caron" }, { character: "Stranger Danger" }], uploads: [{ uploaderKey: "device:x" }] });
  it("reads the run id from the page address or the bare id", () => {
    expect(publicRunId("https://guildedwow.com/forever/leaderboards/run/cmrun0001/?lang=fr")).toBe("cmrun0001");
    expect(publicRunId("cmrun0001")).toBe("cmrun0001");
    expect(publicRunId("??")).toBeNull();
  });
  it("an officer voids a run with a player of their roster, not another server's run; the owner voids any run; restore brings it back", async () => {
    const { db, runs } = adminDb({ roster: ["g1:kev caron"], runs: [run()] });
    expect(await setPublicRunVoid(db, { run: "cmrun0001", guildId: "g2" })).toEqual({ ok: false, reason: "not-yours" });
    const other = adminDb({ roster: [], runs: [run()] });
    expect(await setPublicRunVoid(other.db, { run: "cmrun0001", guildId: "g9" })).toEqual({ ok: false, reason: "not-yours" });
    expect(await setPublicRunVoid(db, { run: "/leaderboards/run/cmrun0001", guildId: "g1" })).toMatchObject({ ok: true, changed: true });
    expect(runs[0].status).toBe("VOIDED");
    expect(await setPublicRunVoid(db, { run: "cmrun0001", guildId: null })).toMatchObject({ ok: true, changed: false });
    expect(await setPublicRunVoid(db, { run: "cmrun0001", guildId: null, restore: true })).toMatchObject({ ok: true, changed: true });
    expect(runs[0].status).toBe("ACCEPTED");
  });
  it("restore never turns a disputed run into an accepted one", async () => {
    const { db, runs } = adminDb({ runs: [{ ...run(), status: "DISPUTED" }] });
    expect(await setPublicRunVoid(db, { run: "cmrun0001", guildId: null, restore: true })).toMatchObject({ ok: true, changed: false });
    expect(runs[0].status).toBe("DISPUTED");
  });
});

describe("relaxed: the guild's in-game roster counts for the guild's public scores", () => {
  it("adds roster names nobody linked, without hidden or board-hidden names", async () => {
    const database = {
      character: { findMany: async () => [{ name: "Kev Caron", realm: "", gameEdition: "forever" }] },
      guildRosterEntry: { findMany: async () => [{ name: "Addon Only" }, { name: "Kev Caron" }, { name: "Hidden Name" }] },
      publicProfileHidden: { findMany: async () => [] },
      webCharacter: { findMany: async () => [] },
      deviceCharacter: { findMany: async () => [] },
      publicBoardHide: { findMany: async () => [{ name: "Hidden Name", realmKey: "" }] }
    } as never;
    const store = prismaLeaderboardStore(database, () => true, { hideProfiles: true });
    expect((await store.guildRoster!("g1")).sort()).toEqual(["addon only", "kev caron"]);
  });
});

describe("relaxed: the public level board (race to 60)", () => {
  const guilds = [{ id: "g1", name: "Quebec Gold", slug: "quebec-gold" }];
  const base = { guilds, linked: [], roster: [], device: [], armory: [], hidden: NOBODY_HIDDEN };
  it("shows confirmed, reported and Blizzard rows, the strongest source winning for a name seen twice", () => {
    const rows = mergeLevelRows({ ...base,
      linked: [{ guildId: "g1", name: "Kev Caron", realm: "", level: 60, className: "Warrior", trust: "confirmed" }, { guildId: "g1", name: "New Link", realm: "", level: 40, className: "Mage", trust: "reported" }],
      roster: [{ guildId: "g1", name: "Kev Caron", level: 59, className: "WARRIOR", wowId: 11n }, { guildId: "g1", name: "Addon Only", level: 55, className: "PRIEST", wowId: 12n }],
      device: [{ guildId: "g1", name: "Pc Only", realm: "", level: 30, className: "ROGUE" }],
      armory: [{ guildId: "g1", name: "Kev", level: 60, classId: 1, wowId: 11n }, { guildId: "g1", name: "Addon", level: 55, classId: 5, wowId: 99n }, { guildId: "g1", name: "Blizzonly", level: 20, classId: 8, wowId: 13n }]
    });
    expect(rows.map((row) => [row.name, row.level, row.source, row.className])).toEqual([
      ["Kev Caron", 60, "confirmed", "Warrior"], ["Addon Only", 55, "reported", "Priest"], ["New Link", 40, "reported", "Mage"], ["Pc Only", 30, "reported", "Rogue"], ["Blizzonly", 20, "armory", "Mage"]
    ]);
  });
  it("kept: hidden profiles, board-hidden names, unknown guilds and impossible levels never show", () => {
    const hidden = { ...NOBODY_HIDDEN, users: new Set([BOARD_HIDE_USER]), keys: new Set(["secret person|"]), names: new Set(["secret person"]), blankRealm: new Set(["secret person"]) };
    const rows = mergeLevelRows({ ...base, hidden,
      roster: [{ guildId: "g1", name: "Secret Person", level: 50, className: null, wowId: null }, { guildId: "g9", name: "Other Guild", level: 50, className: null, wowId: null },
        { guildId: "g1", name: "Too High", level: 70, className: null, wowId: null }, { guildId: "g1", name: "Unknown Level", level: null, className: null, wowId: null }, { guildId: "g1", name: "Fine", level: 12, className: null, wowId: null }] });
    expect(rows.map((row) => row.name)).toEqual(["Fine"]);
  });
  it("marks reported and Blizzard rows on the page and in the JSON", () => {
    const rows = mergeLevelRows({ ...base,
      linked: [{ guildId: "g1", name: "Kev Caron", realm: "", level: 60, className: "Warrior", trust: "confirmed" }],
      roster: [{ guildId: "g1", name: "Addon Only", level: 55, className: "PRIEST", wowId: null }],
      armory: [{ guildId: "g1", name: "Blizzonly", level: 20, classId: 8, wowId: 13n }] });
    const board = { rows, builtAt: NOW };
    const t = (en: string, fr: string) => (fr ? en : en);
    const html = levelBoardBody(board, { t, lang: "en" }, { className: null, guild: null, armory: true });
    expect(html).toContain('<td class="wrap">Kev Caron<span class="sub">');
    expect(html).toContain("Addon Only <span class=\"tag\"");
    expect(html).toContain(">reported</span>");
    expect(html).toContain(">Armory</span>");
    expect(html).toContain("/leaderboards/guild/quebec-gold");
    const fr = levelBoardBody(board, { t: (_en: string, frText: string) => frText, lang: "fr" }, { className: null, guild: null });
    expect(fr).toContain(">signalé</span>");
    expect((levelBoardJson(board, { className: null, guild: null, armory: true })["characters"] as { source: string }[]).map((row) => row.source)).toEqual(["confirmed", "reported", "armory"]);
    expect((levelBoardJson(board)["characters"] as { source: string }[]).map((row) => row.source)).toEqual(["confirmed", "reported"]);
  });
  it("puts Guilded players first, filters before paging, counts everyone and searches by name", () => {
    const guild = guilds[0]!;
    const many = [
      ...Array.from({ length: 6_000 }, (_, i) => ({ name: `Blizz${i}`, realm: "", level: 60, className: "Mage", guild, source: "armory" as const })),
      ...Array.from({ length: 150 }, (_, i) => ({ name: `Player ${String(i).padStart(3, "0")}`, realm: "", level: i < 40 ? 60 : 30, className: "Warrior", guild, source: "reported" as const }))
    ];
    const board = { rows: many, builtAt: NOW };
    const t = (en: string) => en;
    const first = levelBoardBody(board, { t, lang: "en" }, { className: null, guild: null });
    expect(first).toContain("<b>150</b> characters");
    expect(first).toContain("<b>40</b> at level 60");
    expect(first).toContain("Page 1 of 2");
    expect(first).not.toContain("Blizz0");
    const second = levelBoardBody(board, { t, lang: "en" }, { className: null, guild: null, page: 2 });
    expect(second).toContain("<tr><td>101</td>");
    expect(second.match(/<tr><td>/g)).toHaveLength(50);
    const all = levelBoardBody(board, { t, lang: "en" }, { className: null, guild: null, armory: true });
    expect(all).toContain("<b>6,150</b> characters");
    expect(all.indexOf("Player 000")).toBeGreaterThan(-1);
    expect(all).not.toContain("Blizz0<");
    expect(all).toContain("source=armory&page=2");
    // A name far past any earlier cap is still found.
    const found = levelBoardBody(board, { t, lang: "en" }, { className: null, guild: null, armory: true, q: "blizz5999" });
    expect(found).toContain("Blizz5999");
    expect(found).toContain("<b>1</b> characters");
  });
  it("has its own tab on every leaderboard page", () => {
    expect(hubTabs((en) => en, "en", "levels")).toMatch(/href="[^"]*\/leaderboards\/levels\/[^"]*" class="on" aria-current="page">(?:<img [^>]*>)?Race to 60</);
  });
});

describe("kept: no later upload brings a voided run back", () => {
  const relayStore = (status: string) => {
    const deleted: string[] = [];
    const tx = {
      $executeRaw: async () => 0,
      publicRunUpload: { findMany: async () => [{ uploaderKey: "relay:a" }] },
      publicRun: { findUnique: async () => ({ status }), delete: async ({ where }: any) => { deleted.push(where.id); return null; } }
    };
    const database = { $transaction: async (work: (client: unknown) => unknown) => work(tx) };
    return { store: prismaPublicRunStore(database as never), deleted };
  };
  it("a first-hand report never replaces a voided relay-only run (it would come back fresh)", async () => {
    const voided = relayStore("VOIDED");
    expect(await voided.store.discardRelayRun!("cmrun0001")).toBe(false);
    expect(voided.deleted).toEqual([]);
    const accepted = relayStore("ACCEPTED");
    expect(await accepted.store.discardRelayRun!("cmrun0001")).toBe(true);
    expect(accepted.deleted).toEqual(["cmrun0001"]);
  });
});
