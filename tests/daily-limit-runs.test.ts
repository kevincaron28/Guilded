import { describe, expect, it, vi } from "vitest";
import { storeDeviceRuns } from "../src/services/companion-device.js";
import { countDailyLimitRuns } from "../src/services/daily-limit-runs.js";
import { LIMIT_REASON } from "../src/services/run-trust.js";
import { provisionalSeasonRules } from "../src/services/dungeon-bracket-season.js";
import { Prisma } from "../src/generated/prisma/client.js";
import { witnessTables } from "./helpers/witness-tables.js";

// 28 December 2026: 12 runs of the live bot had waited since 14 to 23 December on "Daily limit for this PC: the rest are counted tomorrow".
const season = { id: "s1", startsAt: new Date("2026-11-04T23:00:00Z"), endsAt: null, status: "ACTIVE", name: "Season 1", ratingRules: provisionalSeasonRules().rules };
const start = Math.floor(new Date("2026-11-08T20:00:00Z").getTime() / 1000);
const now = new Date("2026-11-09T12:00:00Z"), later = (hours: number) => new Date(now.getTime() + hours * 3_600_000);
const run = (id: string, shift = 0) => ({ id, protocolVersion: 1, state: "COMPLETED", instanceId: 90, name: "Gnomeregan", difficultyId: 0, startedAt: start + shift, endedAt: start + shift + 2700, reporters: 1, completedBy: "final boss", encounters: [],
  players: ["Kev", "Bob", "Amy"].map((character) => ({ character, realm: "Forever", deaths: 0, presentSec: 2700, inGuild: true, level: 30, minLevel: 30 })) });

type Row = Record<string, unknown>;
function world(over: { revokedAt?: Date; tokenHash?: string } = {}) {
  const runs: Row[] = [], trust = witnessTables(["kev"], [1]), w = trust.tables.dungeonRunWitness;
  // The filters of the pass itself, on top of the helper's plain ones: "not null" and one row per PC.
  const findMany = async ({ where, distinct, take, orderBy }: { where: Row; distinct?: string[]; take?: number; orderBy?: unknown }) => {
    const { payload, flags, ...plain } = where;
    const absent = (value: unknown) => value === undefined || value === null || value === Prisma.DbNull;
    let rows = (await w.findMany({ where: plain })).filter((row) => (!payload || !absent(row["payload"])) && (!flags || !absent(row["flags"])));
    if (orderBy) rows = [...rows].sort((a, b) => (a["endedAt"] as Date).getTime() - (b["endedAt"] as Date).getTime());
    if (distinct) rows = rows.filter((row, index) => rows.findIndex((other) => other["deviceId"] === row["deviceId"]) === index);
    return rows.slice(0, take);
  };
  const db: Row = {
    guild: { findUnique: async () => ({ gameEdition: "forever", discordId: "d" }) }, character: { findMany: async () => [] }, guildSettings: { findUnique: async () => ({ dungeonLeaderboardChannelId: null }) },
    dungeonSeason: { findFirst: async () => season, create: async () => season, update: vi.fn() },
    dungeonRun: { groupBy: async () => [], aggregate: async () => ({ _min: { durationSec: null }, _count: { _all: 0 } }), updateMany: async () => ({ count: 1 }),
      findUnique: async ({ where }: { where: { guildId_runRef: { runRef: string } } }) => runs.find((row) => row["runRef"] === where.guildId_runRef.runRef) ?? null,
      findMany: async ({ where }: { where: { runRef?: { in: string[] } } }) => runs.filter((row) => where.runRef?.in.includes(row["runRef"] as string)),
      create: async ({ data }: { data: Row & { players: { create: Row[] } } }) => { const row = { ...data, id: `run-${runs.length + 1}`, players: data.players.create.map((player) => ({ ...player, member: null })) }; runs.push(row); return row; } },
    ...trust.tables, dungeonRunWitness: { ...w, findMany },
    companionDevice: { findUnique: async () => ({ excludedGuilds: [], createdAt: new Date("2026-01-01T00:00:00Z"), tokenHash: over.tokenHash ?? "hash", revokedAt: over.revokedAt ?? null, characters: [{ nameKey: "kev", wowId: null }] }) },
    dungeonAchievement: { findMany: async () => [], create: async () => ({}) }, dungeonPointTransaction: { create: async ({ data }: { data: unknown }) => data }
  };
  db["$transaction"] = async (work: (tx: unknown) => unknown) => work(db);
  for (let i = 0; i < 20; i++) trust.witnesses.push({ guildId: "g1", deviceId: "d1", runRef: `old-${i}`, status: "stored", trust: "device", decidedAt: now });
  const send = (runsSent: unknown[]) => storeDeviceRuns(db as never, "g1", runsSent, now, { deviceId: "d1", characterKeys: ["kev"] });
  const refs = () => runs.map((row) => row["runRef"]);
  const row = (ref: string) => trust.witnesses.find((item) => item["runRef"] === ref)!;
  return { db: db as never, send, refs, row, witnesses: trust.witnesses };
}

describe("runs over a PC's daily limit", () => {
  it("are counted the next day without that PC sending them again", async () => {
    const w = world();
    expect(await w.send([run("QG-X")])).toMatchObject({ stored: 0, pending: { "QG-X": LIMIT_REASON } });
    expect(await countDailyLimitRuns(w.db, { now: later(2) })).toBe(0); // still the same day
    expect(w.refs()).toEqual([]);
    const onStored = vi.fn();
    expect(await countDailyLimitRuns(w.db, { now: later(25), onStored })).toBe(1);
    expect(w.refs()).toEqual(["QG-X"]);
    expect(w.row("QG-X")).toMatchObject({ status: "stored", trust: "device" });
    expect(onStored).toHaveBeenCalledWith(expect.objectContaining({ guildId: "g1", deviceId: "d1" }));
    expect(await countDailyLimitRuns(w.db, { now: later(26) })).toBe(0);
  });

  it("fill a day up to the limit, oldest first", async () => {
    const w = world();
    await w.send([run("new", 20_000), run("old", 0)]);
    for (let i = 0; i < 19; i++) w.witnesses.push({ guildId: "g1", deviceId: "d1", runRef: `next-${i}`, status: "stored", trust: "device", decidedAt: later(25) });
    expect(await countDailyLimitRuns(w.db, { now: later(25) })).toBe(1);
    expect(w.refs()).toEqual(["old"]);
    expect(w.row("new")).toMatchObject({ status: "pending", reason: LIMIT_REASON });
  });

  it("leave a switched-off PC, a server the bot no longer serves and runs from before this pass alone", async () => {
    const off = world({ revokedAt: now });
    await off.send([run("run-a")]);
    expect(await countDailyLimitRuns(off.db, { now: later(25) })).toBe(0);
    const w = world();
    await w.send([run("run-a")]);
    expect(await countDailyLimitRuns(w.db, { now: later(25), eligible: () => false })).toBe(0);
    w.row("run-a")["flags"] = null; // left waiting by an older bot: only on request
    expect(await countDailyLimitRuns(w.db, { now: later(25) })).toBe(0);
    expect(await countDailyLimitRuns(w.db, { now: later(25), unchecked: true })).toBe(1);
  });

  it("keep what the upload's own checks found: a run they would hold is held, not counted", async () => {
    process.env["RUN_INTEGRITY_CONFIG"] = JSON.stringify({ defaultWeight: 1, holdScore: 1, requireSeal: true });
    try {
      const w = world();
      await w.send([run("run-a")]);
      expect(w.row("run-a")["flags"]).toEqual([expect.objectContaining({ code: "signature" })]);
      expect(await countDailyLimitRuns(w.db, { now: later(25) })).toBe(0);
      expect(w.row("run-a")).toMatchObject({ status: "held" });
      expect(w.refs()).toEqual([]);
    } finally { delete process.env["RUN_INTEGRITY_CONFIG"]; }
  });
});
