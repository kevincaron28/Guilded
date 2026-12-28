import { describe, expect, it, vi } from "vitest";
import { importDungeonRuns, replaceableCopy } from "../src/services/dungeon-import.js";
import { storeDeviceRuns } from "../src/services/companion-device.js";
import { witnessTables } from "./helpers/witness-tables.js";
import { provisionalSeasonRules } from "../src/services/dungeon-bracket-season.js";
import { KEYSTONE_RUN_REASON } from "../src/services/dungeon-rules.js";
import { RUN_TRUST } from "../src/services/run-trust.js";

// 28 December 2026: a run first stored from a poor copy (refused by a check, or unfinished) used to swallow a guildmate's good copy for
// good. The good copy now upgrades the stored one in place, signed in or not, and its points and card come once.
type Row = Record<string, unknown> & { players: { character: string; memberId: string | null }[] };
const season = { id: "s1", startsAt: new Date("2026-11-04T23:00:00Z"), endsAt: null, status: "ACTIVE", name: "Season 1", ratingRules: provisionalSeasonRules().rules };
const start = Math.floor(new Date("2026-11-08T20:00:00Z").getTime() / 1000), now = new Date("2026-11-09T12:00:00Z");
const kev = [{ name: "Kev Gold", realm: "Forever", memberId: "m-kev" }];
const run = (id: string, over: Record<string, unknown> = {}) => ({ id, protocolVersion: 1, state: "COMPLETED", instanceId: 90, name: "Gnomeregan", difficultyId: 0,
  startedAt: start, endedAt: start + 2700, reporters: 1, completedBy: "final boss", encounters: [],
  players: ["Kev Gold", "Bob Silver", "Amy Iron"].map((character) => ({ character, realm: "Forever", deaths: 0, presentSec: 2700, inGuild: true, level: 30, minLevel: 30 })), ...over });
function fake() {
  const points: { memberId: string; amount: number; runId: string }[] = [], badges: Record<string, unknown>[] = [];
  const runs: Row[] = [], receipts: Record<string, unknown>[] = [], trust = witnessTables(["kev gold", "bob silver"], [1]);
  const has = (r: Row, w: Record<string, unknown>) => Object.entries(w).every(([k, v]) => {
    if (["guildId", "NOT", "id", "players", "seasonId"].includes(k)) return true;
    const c = v as { in?: unknown[]; gte?: Date; lte?: Date; lt?: Date; not?: unknown } | null;
    if (c && typeof c === "object") { if (c.in) return c.in.includes(r[k]); const at = r[k] as Date; return (!c.gte || at >= c.gte) && (!c.lte || at <= c.lte) && (!c.lt || at < c.lt); }
    return r[k] === v; });
  const tx = {
    guild: { findUnique: async () => ({ gameEdition: "forever" }) }, character: { findMany: async () => [] }, guildSettings: { findUnique: async () => null },
    dungeonSeason: { findFirst: async () => season, findMany: async () => [], create: async () => season, update: vi.fn() },
    dungeonRun: {
      groupBy: async () => [], findFirst: async () => null,
      findUnique: async ({ where }: { where: { id?: string; guildId_runRef?: { runRef: string } } }) => runs.find((r) => where.id ? r["id"] === where.id : r["runRef"] === where.guildId_runRef!.runRef) ?? null,
      findMany: async ({ where }: { where: Record<string, unknown> }) => runs.filter((r) => has(r, where)),
      updateMany: async () => ({ count: 1 }),
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> & { players?: { create?: Row["players"] } } }) => { const r = runs.find((x) => x["id"] === where.id)!; const { players, ...rest } = data; Object.assign(r, rest); if (players?.create) r.players = players.create; return r; },
      create: async ({ data }: { data: Record<string, unknown> & { players: { create: Row["players"] } } }) => { const r = { ...data, id: `r${runs.length + 1}`, players: data.players.create } as Row; runs.push(r); return r; }
    },
    dungeonRunReceipt: { findMany: async () => [], createMany: async ({ data }: { data: Record<string, unknown>[] }) => { receipts.push(...data); return { count: data.length }; }, updateMany: async () => ({ count: 0 }), update: async () => ({}) },
    ...trust.tables,
    dungeonAchievement: { findMany: async () => badges, create: async ({ data }: { data: Record<string, unknown> }) => { badges.push(data); return data; } },
    dungeonPointTransaction: { findMany: async ({ where }: { where: { runId?: string } }) => points.filter((row) => !where.runId || row.runId === where.runId), create: async ({ data }: { data: (typeof points)[number] }) => { points.push(data); return data; } }
  };
  return { tx: tx as never, runs, receipts, points, badges, witnesses: trust.witnesses };
}
const counted = (runs: Row[]) => runs.filter((r) => r["state"] === "COMPLETED" && r["valid"] === true).length;

const refused = run("QG-20261108-200000-Bob", { recorder: "Bob" }); // an older addon's first name only
const unfinished = run("QG-1-Bob", { state: "ABANDONED", completedBy: undefined, endReason: "left" });
const device = { deviceId: "d1", characterKeys: ["kev gold"] };

describe("a good copy of a run counts although a poor copy was stored first", () => {
  it("signed in: the first copy was refused by a check", async () => {
    const f = fake();
    await importDungeonRuns(f.tx, "g1", [refused], [], "u", null, now);
    expect(f.runs[0]).toMatchObject({ valid: false, invalidReason: "recorder was not in the run" });
    const second = await importDungeonRuns(f.tx, "g1", [run("QG-20261108-200001-Kev", { recorder: "Kev Gold" })], [], "u", null, now);
    expect(counted(f.runs)).toBe(1);
    expect(f.runs).toHaveLength(1);
    // The one result the card is posted from, and what the public boards check again.
    expect(second.results).toHaveLength(1);
    expect(second.results[0]).toMatchObject({ valid: true, state: "COMPLETED" });
    expect(f.runs[0]).toMatchObject({ recorder: "Kev Gold", invalidReason: null });
  });
  it("the same, when both addons share the run id (a group adopts one id)", async () => {
    const f = fake();
    await importDungeonRuns(f.tx, "g1", [refused], [], "u", null, now);
    await importDungeonRuns(f.tx, "g1", [run("QG-20261108-200000-Bob", { recorder: "Bob Silver" })], [], "u", null, now);
    expect(counted(f.runs)).toBe(1);
  });
  it("signed in: the first copy was unfinished", async () => {
    const f = fake();
    await importDungeonRuns(f.tx, "g1", [unfinished], [], "u", null, now);
    await importDungeonRuns(f.tx, "g1", [run("QG-2-Kev")], [], "u", null, now);
    expect(counted(f.runs)).toBe(1);
  });
  it.each([["unfinished", unfinished], ["refused by a check", refused]])("not signed in: the first copy was %s", async (_name, first) => {
    const f = fake();
    await importDungeonRuns(f.tx, "g1", [first], [], "u", null, now);
    const result = await storeDeviceRuns(f.tx, "g1", [run("QG-2-Kev")], now, device);
    expect(counted(f.runs)).toBe(1);
    expect(f.runs).toHaveLength(1);
    expect(result.stored).toBe(1);
    // The same upload again changes nothing.
    expect((await storeDeviceRuns(f.tx, "g1", [run("QG-2-Kev")], now, device)).stored).toBe(0);
  });
  it("points, achievements and the card come once, whatever copies follow", async () => {
    const f = fake();
    const cards: number[] = [];
    const send = async (raw: unknown) => { cards.push((await importDungeonRuns(f.tx, "g1", [raw], kev, "u", null, now)).results.filter((row) => row.valid && row.state === "COMPLETED").length); };
    await send(refused);
    expect(f.points).toEqual([]);
    const good = run("QG-20261108-200001-Kev", { recorder: "Kev Gold" });
    await send(good);
    const earned = f.points.length, badges = f.badges.length;
    expect(earned).toBeGreaterThan(0);
    for (const raw of [good, refused, run("QG-20261108-200000-Bob", { recorder: "Bob Silver" }), run("QG-20261108-200003-Amy", { recorder: "Amy Iron" })]) await send(raw);
    await storeDeviceRuns(f.tx, "g1", [run("QG-20261108-200004-Kev")], now, device);
    expect(f.points).toHaveLength(earned);
    expect(f.badges).toHaveLength(badges);
    expect(cards).toEqual([0, 1, 0, 0, 0, 0]);
    expect(f.runs).toHaveLength(1);
  });
});

describe("what a good copy never brings back", () => {
  it.each(["COMPLETED", "ABANDONED"])("a run an officer removed (stored %s) stays removed, signed in or not", async (state) => {
    const f = fake();
    await importDungeonRuns(f.tx, "g1", [run("QG-1-Bob", { state, ...(state === "ABANDONED" ? { completedBy: undefined } : {}) })], [], "u", null, now);
    Object.assign(f.runs[0]!, { valid: false, invalidReason: "officer: boosted" });
    await importDungeonRuns(f.tx, "g1", [run("QG-1-Bob"), run("QG-2-Kev")], [], "u", null, now);
    await storeDeviceRuns(f.tx, "g1", [run("QG-1-Bob"), run("QG-3-Kev")], now, device);
    expect(f.runs).toHaveLength(1);
    expect(f.runs[0]).toMatchObject({ valid: false, invalidReason: "officer: boosted" });
  });
  it("a copy that is refused itself replaces nothing", async () => {
    const f = fake();
    await importDungeonRuns(f.tx, "g1", [refused], [], "u", null, now);
    await importDungeonRuns(f.tx, "g1", [run("QG-2-Kev", { recorder: "Kev" })], [], "u", null, now);
    await storeDeviceRuns(f.tx, "g1", [run("QG-3-Kev", { recorder: "Kev" })], now, device);
    expect(f.runs).toHaveLength(1);
    expect(counted(f.runs)).toBe(0);
  });
  it("a copy sent after the season's upload window leaves the refused run refused", async () => {
    const f = fake();
    await importDungeonRuns(f.tx, "g1", [refused], [], "u", null, now);
    const ended = f.tx as unknown as { dungeonSeason: { findFirst: () => Promise<unknown> } };
    ended.dungeonSeason.findFirst = async () => ({ ...season, status: "ENDED", ratingRules: { ...(season.ratingRules as object), evidencePolicy: "current-v2" } });
    await importDungeonRuns(f.tx, "g1", [run("QG-2-Kev")], [], "u", null, now);
    expect(counted(f.runs)).toBe(0);
  });
  it("only a report's own faults are replaceable: not a removal, another WoW edition or a keystone", () => {
    const stored = (invalidReason: string | null, state = "COMPLETED", valid = invalidReason === null) => replaceableCopy({ state, valid, invalidReason });
    expect([stored("recorder was not in the run"), stored("no reporter was in the run"), stored("too short (60s)"), stored("same player listed twice"), stored(null, "ABANDONED")]).toEqual(Array(5).fill(true));
    expect([stored("officer: too short (60s)"), stored("WoW Forever only"), stored(KEYSTONE_RUN_REASON), stored("Mythic+ keystone runs are not supported"), stored("invalid"), stored(null), stored("officer: x", "ABANDONED")]).toEqual(Array(7).fill(false));
  });
});

describe("runs over the daily limit of an unsigned PC", () => {
  it("wait, and are counted when the PC sends them again the next day (a waiting run is never acknowledged, so it does)", async () => {
    const f = fake();
    const many = Array.from({ length: RUN_TRUST.singleStatementRunsPerDevicePerDay + 1 }, (_, i) => run(`QG-${i}-Kev`, { startedAt: start - i * 7200, endedAt: start - i * 7200 + 2700 }));
    const first = await storeDeviceRuns(f.tx, "g1", many, now, device);
    const [waiting] = Object.keys(first.pending ?? {});
    expect(first.pending![waiting!]).toMatch(/counted tomorrow/);
    expect(f.receipts.map((row) => row["runRef"])).not.toContain(waiting);
    await storeDeviceRuns(f.tx, "g1", many.filter((row) => row.id === waiting), new Date(now.getTime() + 25 * 3_600_000), device);
    expect(f.witnesses.filter((row) => row["status"] === "pending")).toEqual([]);
    expect(counted(f.runs)).toBe(many.length);
  });
});
