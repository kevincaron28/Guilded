import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearGuildMembershipCache } from "../src/services/guild-participants.js";
import { bossTally } from "../src/services/dungeon-boss-scoring.js";
import { importDungeonRuns, medianMeterSec } from "../src/services/dungeon-import.js";
import * as ratingService from "../src/services/dungeon-rating.js";
import { bestEightBetaRules } from "../src/services/dungeon-beta-preset.js";
import { provisionalSeasonRules } from "../src/services/dungeon-bracket-season.js";
import { reviseRules } from "../src/services/dungeon-november-rules.js";
import { novemberRulesFixture, novemberFixtures } from "./fixtures/november-routes.js";

// In-memory stand-in for the few Prisma queries importDungeonRuns makes.
interface StoredPlayer { character: string; memberId: string | null; deaths: number | null }
interface StoredRun {
  id: string; runRef: string; instanceId: number; difficultyId: number; state: string; valid: boolean;
  invalidReason: string | null; startedAt: Date | null; endedAt: Date | null; durationSec: number | null; players: StoredPlayer[]; competitionData?: Record<string, unknown>;
}

function fakeTx(season: { id: string; startsAt?: Date; endsAt?: Date; status?: string; ratingRules?: unknown } = { id: "season-1", startsAt: new Date(0), ratingRules: ratingService.createDungeonRatingRules({}, 3, { "36": { min: 15, max: 25, difficultyId: 1 } }) }) {
  const runs: StoredRun[] = [];
  const points: { memberId: string; amount: number; source: string; runId: string }[] = [];
  const achievements: { memberId: string; key: string; runId: string }[] = [];
  const completedWith = (where: { instanceId?: number; valid?: boolean; state?: string }) => (run: StoredRun) =>
    (where.instanceId === undefined || run.instanceId === where.instanceId) && (where.valid === undefined || run.valid === where.valid)
    && (where.state === undefined || run.state === where.state);
  const tx = {
    officialSeason: { findFirst: async () => null },
    guildSettings: { findUnique: async () => ({ dungeonConfig: { levelBands: { "36": { min: 15, max: 25, difficultyId: 1 } } } }) },
    dungeonSeason: {
      findFirst: async () => null,
      create: async () => season
    },
    dungeonRun: {
      findUnique: async ({ where }: { where: { guildId_runRef: { runRef: string } } }) =>
        runs.find((run) => run.runRef === where.guildId_runRef.runRef) ?? null,
      findMany: async ({ where }: { where: { instanceId?: number; valid?: boolean; state?: string; startedAt?: { gte: Date; lte: Date }; players?: { some: { memberId: string } } } }) =>
        runs.filter(completedWith(where)).filter((run) => {
          if (where.startedAt && !(run.startedAt && run.startedAt >= where.startedAt.gte && run.startedAt <= where.startedAt.lte)) return false;
          if (where.players && !run.players.some((player) => player.memberId === where.players?.some.memberId)) return false;
          return true;
        }),
      findFirst: async ({ where }: { where: { instanceId: number; difficultyId: number; valid: boolean; state: string } }) =>
        runs.filter(completedWith(where)).filter((run) => run.difficultyId === where.difficultyId && run.durationSec !== null)
          .sort((a, b) => (a.durationSec ?? 0) - (b.durationSec ?? 0))[0] ?? null,
      create: async ({ data }: { data: Omit<StoredRun, "id" | "players"> & { players: { create: StoredPlayer[] } } }) => {
        const run = { ...data, id: `run-${runs.length + 1}`, players: data.players.create };
        runs.push(run);
        return run;
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<StoredRun> & { players?: { create: StoredPlayer[] } } }) => {
        const run = runs.find(row => row.id === where.id)!;
        const { players, ...fields } = data;
        Object.assign(run, fields);
        if (players) run.players = players.create;
        return run;
      }
    },
    dungeonAchievement: {
      findMany: async ({ where }: { where: { memberId: { in: string[] } } }) => achievements.filter((row) => where.memberId.in.includes(row.memberId)),
      create: async ({ data }: { data: { memberId: string; key: string; runId: string } }) => { achievements.push(data); return data; }
    },
    dungeonPointTransaction: {
      findMany: async ({ where }: { where: { runId: string } }) => points.filter(row => row.runId === where.runId),
      create: async ({ data }: { data: { memberId: string; amount: number; source: string; runId: string } }) => {
        points.push(data);
        return data;
      }
    }
  };
  return { tx: tx as unknown as Parameters<typeof importDungeonRuns>[0], runs, points, achievements };
}

const characters = ["Kev", "Bob", "Amy", "Zed", "Liz"].map((name) => ({ name, realm: "Forever", memberId: `m-${name.toLowerCase()}` }));
const now = new Date("2026-09-25T23:00:00Z");
const start = Math.floor(new Date("2026-09-25T18:00:00Z").getTime() / 1000);

function run(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id, protocolVersion: 1, state: "COMPLETED", instanceId: 36, name: "Deadmines", difficultyId: 1,
    startedAt: start, endedAt: start + 1500, reporters: 1, completedBy: "final boss",
    players: characters.map((character) => ({ character: character.name, realm: "Forever", deaths: 0, presentSec: 1500, inGuild: true, level: 20, minLevel: 20 })),
    ...overrides
  };
}

const total = (points: { memberId: string; amount: number }[], memberId: string) =>
  points.filter((row) => row.memberId === memberId).reduce((sum, row) => sum + row.amount, 0);

describe("importDungeonRuns", () => {
  it("ignores different saved guild overrides for new awards and preserves old transactions", async () => {
    const first = fakeTx(), second = fakeTx();
    const old = { memberId: "m-kev", amount: 999, source: "rule:completion", runId: "historic" };
    first.points.push({ ...old }); second.points.push({ ...old });
    const stored = { completion: 9999, noDeaths: 9999, weeklyRepeat: [1, 1, 1], dungeonMasterCount: 1,
      levelBands: { "36": { min: 1, max: 100, difficultyId: 1 } }, targets: { "36": 9999 } };
    second.tx.guildSettings.findUnique = vi.fn().mockResolvedValue({ dungeonConfig: stored });
    await importDungeonRuns(first.tx, "g1", [run("shared")], characters, "officer", null, now);
    await importDungeonRuns(second.tx, "g2", [run("shared")], characters, "officer", null, now);
    expect(second.points.map(p => [p.memberId, p.amount, p.source, p.runId])).toEqual(first.points.map(p => [p.memberId, p.amount, p.source, p.runId]));
    expect(second.points[0]).toEqual(old);
    expect(second.achievements.map(a => [a.memberId, a.key])).toEqual(first.achievements.map(a => [a.memberId, a.key]));
    expect(stored.completion).toBe(9999); // no destructive migration of historical settings
  });
  it("retains observed build and timer convention without fabricating metadata for old runs", async () => {
    const { tx, runs } = fakeTx();
    await importDungeonRuns(tx, "g1", [run("metadata", { gameBuild: "12345", startTrigger: "first combat" })], characters, "officer", null, now);
    expect(runs[0]).toMatchObject({ competitionData: { gameBuild: "12345", startTrigger: "first combat" } });
    const legacy = fakeTx();
    await importDungeonRuns(legacy.tx, "g1", [run("legacy")], characters, "officer", null, now);
    expect(legacy.runs[0]).toMatchObject({ competitionData: { gameBuild: null, startTrigger: null } });
  });
  it("keeps the meter's seconds when an unfinished run comes back completed, so its players can be graded", async () => {
    const { tx, runs } = fakeTx();
    const meter = { damage: 1000, healing: 90_000, taken: 500, interrupts: 0, dispels: 2 };
    const players = run("x").players.map((player) => ({ ...player, meter }));
    await importDungeonRuns(tx, "g1", [run("late-boss", { state: "ABANDONED", completedBy: undefined, endReason: "left the dungeon" })], characters, "officer", null, now);
    expect((runs[0] as unknown as { meterSec: number | null }).meterSec).toBeNull();
    await importDungeonRuns(tx, "g1", [run("late-boss", { meterSec: 900, players })], characters, "officer", null, now);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ state: "COMPLETED", meterSec: 900 });
    expect(runs[0]!.players[0]).toMatchObject({ meterHealing: 90_000 });
    expect(medianMeterSec([{ players: [{}] }, { meterSec: 900, players: [{ meter }] }, { meterSec: 1000, players: [{ meter }] }])).toBe(950);
    expect(medianMeterSec([{ meterSec: 900, players: [{}] }])).toBeUndefined();
  });
  it("refuses malformed v5 rules instead of falling back to legacy participation awards", async () => {
    const { tx, points, runs } = fakeTx({ id: "invalid-november", ratingRules: { ...novemberRulesFixture(), competitionLevel: 30 } });
    await expect(importDungeonRuns(tx, "g1", [run("malformed-rules")], characters, "officer", null, now)).rejects.toThrow(/Invalid November rules/);
    expect(points).toEqual([]);
    expect(runs).toEqual([]);
  });
  it("uses v5 route evidence and account weekly awards without changing beta history", async () => {
    const spy = vi.spyOn(ratingService, "dungeonRating").mockResolvedValue([]);
    try {
      const rules = novemberRulesFixture();
      const before = JSON.stringify(rules);
      const { tx, points, runs } = fakeTx({ id: "november", startsAt: new Date(0), ratingRules: rules });
      const routeRun = (id: string, routeIndex: number, offset: number) => {
        const route = novemberFixtures()[routeIndex]!;
        return run(id, { instanceId: route.instanceId, difficultyId: 7,
          startedAt: start + offset, endedAt: start + offset + 1500,
          players: characters.map(c => ({ character: c.name, realm: "Forever", deaths: 0, presentSec: 1500, inGuild: true, level: 60, minLevel: 60 })),
          encounters: [route.requiredEncounters[0]!, route.completion].map(b => ({ id: b.ids[0], name: b.names[0], at: start + offset + 1400, success: true })) });
      };
      const first = await importDungeonRuns(tx, "g1", [routeRun("nov-first", 0, 0)], characters, "officer", null, now);
      expect(first.results[0]?.playerDetails?.[0]).toMatchObject({ points: 75, participationMode: "full" });
      expect(first.results[0]?.playerDetails?.[0]?.unrankedReason).toBeUndefined();
      Object.assign(runs[0]!, { seasonId: "previous-phase" });
      await importDungeonRuns(tx, "g1", [routeRun("nov-second", 0, 3600)], characters, "officer", null, now);
      await importDungeonRuns(tx, "g1", [routeRun("nov-third", 0, 7200)], characters, "officer", null, now);
      expect(total(points, "m-kev")).toBe(100);
      await importDungeonRuns(tx, "g1", [routeRun("nov-north", 1, 10800)], characters, "officer", null, now);
      expect(total(points, "m-kev")).toBe(175);
      const missing = { ...routeRun("nov-missing", 2, 14400), encounters: [{ id: 9004, name: "Fixture final 2", at: start + 14400 + 1400, success: true }] };
      const result = await importDungeonRuns(tx, "g1", [missing], characters, "officer", null, now);
      expect(result.results[0]?.points).toBe(0);
      expect(result.results[0]?.playerDetails?.[0]?.unrankedReason).toBe("Required encounter evidence missing");
      expect(JSON.stringify(rules)).toBe(before);
    } finally { spy.mockRestore(); }
  });
  it("uses v4 frozen leveling participation, keeps weekly repeats across beta phases, and excludes manual runs", async () => {
    const spy = vi.spyOn(ratingService, "dungeonRating").mockResolvedValue([]);
    try {
      const { tx, points, runs } = fakeTx({ id: "best8", startsAt: new Date(0), ratingRules: bestEightBetaRules() });
      const first = await importDungeonRuns(tx, "g1", [run("v4-first", { difficultyId: 0 })], characters, "officer", null, now);
      expect(first.results[0]?.playerDetails?.[0]).toMatchObject({ points: 75, participationMode: "full", unrankedReason: "Level range not configured" });
      Object.assign(runs[0]!, { seasonId: "archived-beta" });
      const again = start + 3600;
      await importDungeonRuns(tx, "g1", [run("v4-second", { difficultyId: 0, startedAt: again, endedAt: again + 1500 })], characters, "officer", null, now);
      expect(total(points, "m-kev")).toBe(100);
      const third = again + 3600;
      const manual = await importDungeonRuns(tx, "g1", [run("v4-manual", { completedBy: "manual", startedAt: third, endedAt: third + 1500 })], characters, "officer", null, now);
      expect(manual.results[0]?.points).toBe(0);
      await importDungeonRuns(tx, "g1", [run("v4-third", { difficultyId: 0, startedAt: third + 3600, endedAt: third + 5100 })], characters, "officer", null, now);
      expect(total(points, "m-kev")).toBe(100);
      expect(points.every(p => ["rule:completion", "rule:weeklyVariety"].includes(p.source))).toBe(true);
    } finally { spy.mockRestore(); }
  });
  it("counts later uploads in the weekly v4 budget without rewriting already earned points", async () => {
    const spy = vi.spyOn(ratingService, "dungeonRating").mockResolvedValue([]);
    try {
      const { tx, points } = fakeTx({ id: "best8", startsAt: new Date(0), ratingRules: bestEightBetaRules() });
      for (const offset of [7200, 3600, 0]) await importDungeonRuns(tx, "g1", [run(`delayed-${offset}`, {
        difficultyId: 0, startedAt: start + offset, endedAt: start + offset + 1500
      })], characters, "officer", null, now);
      expect(total(points, "m-kev")).toBe(100);
    } finally { spy.mockRestore(); }
  });
  it("awards an account once when two of its alts participate, independent of roster order", async () => {
    const alts = [{ name: "Kev", realm: "Forever", memberId: "m-kev" }, { name: "Alt", realm: "Forever", memberId: "m-kev" }];
    const players = [run("alts").players[0]!, { ...run("alts").players[0]!, character: "Alt", presentSec: 1000 }];
    for (const roster of [players, [...players].reverse()]) {
      const { tx, points } = fakeTx();
      const summary = await importDungeonRuns(tx, "g1", [run("alts", { players: roster })], alts, "officer", null, now);
      expect(total(points, "m-kev")).toBe(100);
      expect(summary.results[0]?.playerDetails?.find(p => p.character === "Alt")).toMatchObject({ points: 0, participationRecipient: "Kev" });
      expect(summary.results[0]?.achievements.filter(a => a.key === "firstBlood")).toHaveLength(1);
    }
  });
  it("requires half-run presence and gives manual completions no bonuses", async () => {
    const { tx, points } = fakeTx();
    const players = run("presence").players.map((p, i) => ({ ...p, presentSec: i === 0 ? 749 : i === 1 ? 750 : 1500 }));
    const result = await importDungeonRuns(tx, "g1", [run("presence", { players, completedBy: "manual" })], characters, "officer", null, now);
    expect(total(points, "m-kev")).toBe(0);
    expect(total(points, "m-bob")).toBe(50);
    expect(points.every(p => p.source === "rule:completion")).toBe(true);
    expect(result.results[0]?.achievements).toEqual([]);
  });

  it("rewards helpers only alongside an eligible member and ignores old carry records", async () => {
    const { tx, points } = fakeTx();
    const carryPlayers = run("carry").players.map((p, i) => ({ ...p, level: i === 0 ? 30 : 20, minLevel: i === 0 ? 30 : 20 }));
    const carry = await importDungeonRuns(tx, "g1", [run("carry", { players: carryPlayers, endedAt: start + 600 })], characters, "officer", null, now);
    expect(carry.results[0]?.playerDetails?.[0]).toMatchObject({ participationMode: "helper", points: 50 });
    expect(carry.results[0]?.guildRecord).toBe(false);
    expect(carry.results[0]?.guildRank).toBeUndefined();
    expect(points.every(p => p.source === "rule:completion")).toBe(true);
    expect(points.find(p => p.memberId === "m-kev")).toMatchObject({ amount: 50 });
    const later = start + 3600;
    const fair = await importDungeonRuns(tx, "g1", [run("fair", { startedAt: later, endedAt: later + 1500 })], characters, "officer", null, now);
    expect(fair.results[0]).toMatchObject({ previousGuildBest: null, guildRecord: false, personalRecords: [] });
    const next = later + 3600;
    const record = await importDungeonRuns(tx, "g1", [run("fair-record", { startedAt: next, endedAt: next + 1200 })], characters, "officer", null, now);
    expect(record.results[0]).toMatchObject({ previousGuildBest: 1500, guildRecord: true });

    const alone = fakeTx();
    const overlevel = run("overlevel").players.map(p => ({ ...p, level: 30, minLevel: 30 }));
    const result = await importDungeonRuns(alone.tx, "g1", [run("overlevel", { players: overlevel })], characters, "officer", null, now);
    expect(result.results[0]?.points).toBe(0);
    expect(alone.points).toHaveLength(0);
  });

  it("separates wing history, records and targets and uses frozen season settings", async () => {
    const band = { min: 15, max: 25, difficultyId: 1 };
    const ratingRules = ratingService.createDungeonRatingRules({ "189:graveyard": 1800, "189:library": 1800 }, 3,
      { "189:graveyard": band, "189:library": band });
    const rating = vi.spyOn(ratingService, "dungeonRating").mockResolvedValue([]);
    try {
      const { tx, points } = fakeTx({ id: "s", startsAt: new Date(0), status: "ACTIVE", ratingRules });
      const wing = (id: string, boss: string, offset: number) => run(id, { instanceId: 189, startedAt: start + offset, endedAt: start + offset + 1500,
        encounters: [{ id: 1, name: boss, success: true, startedAt: start + offset + 1400, at: start + offset + 1500 }] });
      await importDungeonRuns(tx, "g1", [wing("graveyard", "Bloodmage Thalnos", 0)], characters, "officer", null, now);
      const library = await importDungeonRuns(tx, "g1", [wing("library", "Arcanist Doan", 3600)], characters, "officer", null, now);
      expect(library.results[0]).toMatchObject({ previousGuildBest: null, guildRecord: false, personalRecords: [] });
      const secondWing = points.filter(p => p.runId === "run-2" && p.memberId === "m-kev");
      expect(secondWing.find(p => p.source === "rule:firstCompletion")?.amount).toBe(25);
      expect(secondWing.find(p => p.source === "rule:completion")?.amount).toBe(50);
      expect(secondWing.find(p => p.source === "rule:underTarget")?.amount).toBe(20);
      const repeat = await importDungeonRuns(tx, "g1", [wing("graveyard-repeat", "Bloodmage Thalnos", 7200)], characters, "officer", null, now);
      expect(repeat.results[0]?.playerDetails?.[0]?.points).toBeLessThan(140);
      expect(points.find(p => p.runId === "run-3" && p.memberId === "m-kev" && p.source === "rule:completion")?.amount).toBe(25);
    } finally { rating.mockRestore(); }
  });

  it("explains the current run's unranked status even when the character already has a score", async () => {
    const ratingRules = ratingService.createDungeonRatingRules({ "36": 1800 }, 3, { "36": { min: 15, max: 25, difficultyId: 1 } });
    const rating = vi.spyOn(ratingService, "dungeonRating").mockResolvedValue([{ memberId: "m-kev", character: "Kev", name: "Kev", points: 240, dungeons: 1 }]);
    try {
      const { tx } = fakeTx({ id: "s", startsAt: new Date(0), status: "ACTIVE", ratingRules });
      const players = run("short-presence").players.map((p, i) => ({ ...p, presentSec: i === 0 ? 1199 : 1500 }));
      const result = await importDungeonRuns(tx, "g1", [run("short-presence", { players })], characters, "officer", null, now);
      expect(result.results[0]?.playerDetails?.[0]).toMatchObject({ ratingTotal: 240, ratingGain: 0, unrankedReason: "Presence 79% / 80% required" });
      expect(result.results[0]?.playerDetails?.[1]?.unrankedReason).toBeUndefined();
    } finally { rating.mockRestore(); }
  });

  it("reports an alt's own rating gain instead of the first score on their account", async () => {
    const main = { memberId: "m-kev", character: "Main", name: "Main", points: 200, dungeons: 2 };
    const alt = { memberId: "m-kev", character: "Kev", name: "Kev", points: 100, dungeons: 1 };
    const rating = vi.spyOn(ratingService, "dungeonRating")
      .mockResolvedValueOnce([main, alt]).mockResolvedValueOnce([main, { ...alt, points: 200, dungeons: 2 }]);
    try {
      const { tx } = fakeTx({ id: "s", status: "ACTIVE", startsAt: new Date(0), ratingRules: ratingService.DUNGEON_RATING_RULES });
      const result = await importDungeonRuns(tx, "g1", [run("alt-score")], characters, "officer", "imp", now);
      expect(result.results[0]?.playerDetails?.find(p => p.character === "Kev")).toMatchObject({ ratingTotal: 200, ratingGain: 100 });
    } finally { rating.mockRestore(); }
  });
  it("imports replacement players and includes per-player details without inventing deaths", async () => {
    const { tx, points } = fakeTx();
    const players = Array.from({ length: 6 }, (_, i) => ({
      character: i === 0 ? "Kev" : `Guest${i}`, realm: "Forever", class: "PRIEST", role: "HEALER",
      deaths: i === 0 ? 0 : null, presentSec: 1200, inGuild: false, level: 20, minLevel: 20
    }));
    const summary = await importDungeonRuns(tx, "g1", [run("replacement", { players, completedBy: "final boss" })], characters, "officer", "imp1", now);
    expect(summary.results[0]).toMatchObject({ valid: true, endedAt: start + 1500, completedBy: "final boss", points: 100 });
    expect(summary.results[0]?.playerDetails?.[0]).toMatchObject({ character: "Kev", role: "HEALER", deaths: 0, points: 100 });
    expect(summary.results[0]?.playerDetails?.[1]).toMatchObject({ deaths: null, points: 0 });
    expect(points.every((point) => point.memberId === "m-kev")).toBe(true);
    expect(summary.results[0]?.achievements.some((a) => a.key === "noOneDies")).toBe(false);
  });
  it("stores a completed run and awards points to every linked player", async () => {
    const { tx, runs, points } = fakeTx();
    const summary = await importDungeonRuns(tx, "g1", [run("run-a")], characters, "officer", "imp1", now);
    expect(runs).toHaveLength(1);
    expect(summary.results[0]).toMatchObject({ valid: true, durationSec: 1500, guildRecord: false });
    // completion 50 + no deaths 25 + first completion 25 + full guild group 20
    expect(total(points, "m-kev")).toBe(120);
    expect(new Set(points.map((row) => row.memberId)).size).toBe(5);
  });

  it("skips a run it already has, and the same run reported by a second member", async () => {
    const { tx, runs, points } = fakeTx();
    await importDungeonRuns(tx, "g1", [run("run-a")], characters, "officer", "imp1", now);
    const before = points.length;
    const again = await importDungeonRuns(tx, "g1", [run("run-a"), run("r1-other-reporter", { startedAt: start + 40, endedAt: start + 1530 })],
      characters, "officer", "imp2", now);
    expect(again.duplicates).toBe(2);
    expect(runs).toHaveLength(1);
    expect(points.length).toBe(before);
  });

  it("keeps invalid and malformed runs out of the points", async () => {
    const { tx, runs, points } = fakeTx();
    const summary = await importDungeonRuns(tx, "g1", [run("fast", { endedAt: start + 60 }), { id: "broken" }], characters, "officer", "imp1", now);
    expect(summary.malformed).toBe(1);
    expect(summary.results[0]).toMatchObject({ valid: false });
    expect(runs[0]?.valid).toBe(false);
    expect(points).toHaveLength(0);
  });

  it("reads an empty or missing player realm as the unknown-realm marker instead of refusing the run (9.4)", async () => {
    const { tx, runs } = fakeTx();
    const base = run("empty-realm") as { players: Record<string, unknown>[] };
    const players = base.players.map((player, index) => index === 0 ? { ...player, realm: "" } : index === 1 ? Object.fromEntries(Object.entries(player).filter(([key]) => key !== "realm")) : player);
    const summary = await importDungeonRuns(tx, "g1", [{ ...base, players }], characters, "officer", "imp1", now);
    expect(summary.malformed).toBe(0);
    expect(runs).toHaveLength(1);
  });

  it("upgrades a run stored as ABANDONED when the recovered COMPLETED copy arrives, once", async () => {
    const { tx, runs, points } = fakeTx();
    await importDungeonRuns(tx, "g1", [run("recovered", { state: "ABANDONED", completedBy: undefined, endReason: "left the dungeon", endedAt: start + 3000 })],
      characters, "officer", "imp1", now);
    expect(runs[0]).toMatchObject({ state: "ABANDONED", durationSec: 3000 });
    expect(points).toHaveLength(0);
    const second = await importDungeonRuns(tx, "g1", [run("recovered")], characters, "officer", "imp2", now);
    expect(second.duplicates).toBe(0);
    expect(second.results[0]).toMatchObject({ state: "COMPLETED", durationSec: 1500 });
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ state: "COMPLETED", durationSec: 1500, valid: true });
    expect(points.length).toBeGreaterThan(0);
    // A COMPLETED run is final: the same id again changes nothing and awards nothing more.
    const before = points.length;
    const third = await importDungeonRuns(tx, "g1", [run("recovered", { endedAt: start + 1400 })], characters, "officer", "imp3", now);
    expect(third.duplicates).toBe(1);
    expect(runs[0]).toMatchObject({ durationSec: 1500 });
    expect(points.length).toBe(before);
    // An abandoned copy never downgrades or replaces a stored run either.
    await importDungeonRuns(tx, "g1", [run("recovered", { state: "ABANDONED" })], characters, "officer", "imp4", now);
    expect(runs[0]?.state).toBe("COMPLETED");
  });

  it("says why a run earned nothing without naming players", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      const { tx } = fakeTx();
      await importDungeonRuns(tx, "g1", [run("left-early", { state: "ABANDONED", instanceId: 389, name: "Ragefire Chasm", gameEdition: "forever", completedBy: undefined, endReason: "left the dungeon" }),
        { id: "broken", instanceId: 389 }], characters, "officer", "imp1", now);
      const lines = info.mock.calls.map(call => String(call[0]));
      expect(lines.some(line => line.includes("not completed (ABANDONED)") && line.includes("instance 389") && line.includes("edition forever"))).toBe(true);
      expect(lines.some(line => line.includes("malformed") && line.includes("instance 389"))).toBe(true);
      expect(lines.join(" ")).not.toMatch(/Kev|Bob|left-early|broken/);
    } finally { info.mockRestore(); }
  });

  it("ranks a clear among the guild's earlier record-eligible clears of the route", async () => {
    const { tx } = fakeTx();
    const first = await importDungeonRuns(tx, "g1", [run("rank-a")], characters, "officer", null, now);
    expect(first.results[0]?.guildRank).toEqual({ rank: 1, of: 1 });
    const later = start + 3600;
    const faster = await importDungeonRuns(tx, "g1", [run("rank-b", { startedAt: later, endedAt: later + 1200 })], characters, "officer", null, now);
    expect(faster.results[0]).toMatchObject({ guildRecord: true, guildRank: { rank: 1, of: 2 } });
    const last = start + 7200;
    const slower = await importDungeonRuns(tx, "g1", [run("rank-c", { startedAt: last, endedAt: last + 1800 })], characters, "officer", null, now);
    expect(slower.results[0]).toMatchObject({ guildRecord: false, guildRank: { rank: 3, of: 3 } });
  });

  it("shows a boss killed in the run just before on the second part's card, and stores each run as it was sent", async () => {
    const spy = vi.spyOn(ratingService, "dungeonRating").mockResolvedValue([]);
    try {
      const { tx, runs } = fakeTx();
      const go = async (id: string, offset: number, kills: number[]) => (await importDungeonRuns(tx, "g1", [run(id, { instanceId: 329, name: "Stratholme", difficultyId: 0, startedAt: start + offset, endedAt: start + offset + 1800,
        encounters: kills.map((boss, i) => ({ id: boss, name: `Boss ${boss}`, startedAt: start + offset + 60 + i * 200, at: start + offset + 180 + i * 200, success: true })) })], characters, "officer", null, now)).results[0]!;
      const main = await go("main", 0, [482, 474, 475, 472, 476, 477, 478]), service = await go("service", 2100, [479, 480, 481, 483, 484]);
      expect(bossTally(329, main.encounters)).toEqual({ killed: 6, total: 6 });
      expect(bossTally(329, service.encounters)).toEqual({ killed: 6, total: 6, early: [180] });
      expect(service.durationSec).toBe(1800);
      expect((runs[1]!.competitionData!["encounters"] as unknown[])).toHaveLength(5);
      // The same side alone, hours later, shows what it killed.
      expect(bossTally(329, (await go("alone", 20_000, [479, 480, 481, 483, 484])).encounters)).toEqual({ killed: 5, total: 6 });
    } finally { spy.mockRestore(); }
  });

  it("judges a run that skipped a boss among quick runs only, from Season 3 on", async () => {
    const spy = vi.spyOn(ratingService, "dungeonRating").mockResolvedValue([]);
    try {
      const base = provisionalSeasonRules().rules;
      // Ragefire Chasm: Oggleflint, Taragaman and Bazzalan are required, Bazzalan is the final boss.
      const play = async (rules: unknown) => {
        const { tx, achievements } = fakeTx({ id: "s", startsAt: new Date(0), ratingRules: rules });
        const go = async (id: string, offset: number, seconds: number, kills: number[]) => (await importDungeonRuns(tx, "g1", [run(id, { instanceId: 389, name: "Ragefire Chasm", difficultyId: 0,
          startedAt: start + offset, endedAt: start + offset + seconds, players: characters.map(c => ({ character: c.name, realm: "Forever", deaths: 0, presentSec: seconds, inGuild: true, level: 16, minLevel: 16 })),
          encounters: kills.map((boss, i) => ({ id: boss, name: `Boss ${boss}`, startedAt: start + offset + 60 + i * 60, at: start + offset + 90 + i * 60, success: true })) })], characters, "officer", null, now)).results[0]!;
        return { full: await go("full", 0, 1500, [430, 2733, 2735]), skip: await go("skip", 2000, 900, [2735]), quicker: await go("quicker", 4000, 800, [2735]), fuller: await go("fuller", 6000, 1400, [430, 2733, 2735]), achievements };
      };
      const next = await play(reviseRules(base, { bossScoring: { version: 3, share: 0.5 } }));
      expect(next.skip).toMatchObject({ quickRun: true, guildRecord: false, previousGuildBest: null, guildRank: { rank: 1, of: 1 }, personalRecords: [] });
      expect(next.quicker).toMatchObject({ quickRun: true, guildRecord: true, previousGuildBest: 900, guildRank: { rank: 1, of: 2 } });
      expect(next.fuller).toMatchObject({ guildRecord: true, previousGuildBest: 1500, guildRank: { rank: 1, of: 2 } });
      expect(next.fuller.quickRun).toBeUndefined();
      // The same points as a full clear, and the badge for a quick run record.
      expect(next.skip.playerDetails![0]!.participationMode).toBe("full");
      expect(next.achievements.some(row => row.key === "recordBreaker" && row.runId === "run-3")).toBe(true);
      // Before Season 3 a skip run holds no record, so it cannot hide the next full clear's (roadmap WS14). Points and badges are as before.
      const before = await play(reviseRules(base, { bossScoring: { version: 2 } }));
      expect(before.skip).toMatchObject({ guildRecord: false, previousGuildBest: null, personalRecords: [] });
      expect(before.skip.guildRank).toBeUndefined();
      expect(before.skip.playerDetails![0]!.participationMode).toBe("full");
      expect(before.achievements.some(row => row.key === "recordBreaker" && row.runId === "run-2")).toBe(true);
      expect(before.fuller).toMatchObject({ guildRecord: true, previousGuildBest: 1500, guildRank: { rank: 1, of: 2 } });
      expect(before.fuller.personalRecords).toHaveLength(5);
    } finally { spy.mockRestore(); }
  });

  it("holds Discord's guild record to the site's rule: ranked runs only, and guildmates without a linked Discord count (WS14)", async () => {
    const spy = vi.spyOn(ratingService, "dungeonRating").mockResolvedValue([]);
    try {
      const rules = reviseRules(provisionalSeasonRules().rules, { bossScoring: { version: 2 }, fastReview: { version: 1, share: 0.4 } });
      const target = rules.targets["389"]!;
      const { tx, achievements } = fakeTx({ id: "s", startsAt: new Date(0), ratingRules: rules });
      const go = async (id: string, offset: number, seconds: number, names: string[], inGuild: (name: string) => boolean) => (await importDungeonRuns(tx, "g1", [run(id, { instanceId: 389, name: "Ragefire Chasm", difficultyId: 0,
        startedAt: start + offset, endedAt: start + offset + seconds, players: names.map(name => ({ character: name, realm: "Forever", deaths: 0, presentSec: seconds, inGuild: inGuild(name), level: 16, minLevel: 16 })),
        encounters: [430, 2733, 2735].map((boss, i) => ({ id: boss, name: `Boss ${boss}`, startedAt: start + offset + 60 + i * 60, at: start + offset + 90 + i * 60, success: true })) })], characters, "officer", null, now)).results[0]!;
      const linkedParty = characters.map(c => c.name), all = () => true;
      // Shadowfang Keep: 21:02 by one guildmate with no linked Discord, then 31:07 was called the guild's record.
      const pug = ["Pops", "Gus", "Ola", "Rex", "Tim"], best = Math.round(target * 0.6);
      expect(await go("unlinked", 0, best, pug, name => name === "Pops")).toMatchObject({ guildRecord: false, previousGuildBest: null, guildRank: { rank: 1, of: 1 } });
      expect(await go("slower", 3000, best + 300, linkedParty, all)).toMatchObject({ guildRecord: false, previousGuildBest: best, guildRank: { rank: 2, of: 2 } });
      // Nobody of the guild was there: not the guild's time.
      expect((await go("strangers", 6000, best - 60, pug, () => false)).guildRank).toBeUndefined();
      // Scholomance: 21:34 is under 40% of the target, so it waits for an officer and is no record yet.
      const held = await go("held", 9000, Math.round(target * 0.39), linkedParty, all);
      expect(held).toMatchObject({ guildRecord: false, previousGuildBest: null, personalRecords: [] });
      expect(held.guildRank).toBeUndefined();
      expect(achievements.some(row => row.key === "recordBreaker" && row.runId === "run-4")).toBe(true);
      expect(await go("faster", 12000, best - 30, linkedParty, all)).toMatchObject({ guildRecord: true, previousGuildBest: best, guildRank: { rank: 1, of: 3 } });
    } finally { spy.mockRestore(); }
  });

  it("merges walked map cells into the shared per-floor grid and never stores them with the run", async () => {
    const { tx, runs } = fakeTx();
    const grid: Record<number, { cells: Record<string, number> }> = {};
    Object.assign(tx, { dungeonMapGrid: {
      findUnique: async ({ where }: { where: { mapId: number } }) => grid[where.mapId] ?? null,
      upsert: async ({ where, create, update }: { where: { mapId: number }; create: { cells: Record<string, number> }; update: { cells: Record<string, number> } }) =>
        (grid[where.mapId] = grid[where.mapId] ? { ...grid[where.mapId], cells: update.cells } : create)
    } });
    const summary = await importDungeonRuns(tx, "g1", [run("traced", { mapCells: [{ map: 291, cells: [1, 2, 3] }] })], characters, "officer", null, now);
    expect(grid[291]).toMatchObject({ cells: { 1: 1, 2: 1, 3: 1 } });
    expect(JSON.stringify(runs)).not.toContain("mapCells");
    expect(summary.results[0]).not.toHaveProperty("mapCells");
    // A simulation run never feeds the shared grid.
    await importDungeonRuns(tx, "g1", [run("SIM-1790000000-abcde", { mapCells: [{ map: 292, cells: [4] }] })], characters, "officer", null, now);
    expect(grid[292]).toBeUndefined();
  });

  it("gives no points for abandoned runs", async () => {
    const { tx, points } = fakeTx();
    const summary = await importDungeonRuns(tx, "g1", [run("left", { state: "ABANDONED" })], characters, "officer", "imp1", now);
    expect(summary.results[0]).toMatchObject({ state: "ABANDONED", points: 0 });
    expect(points).toHaveLength(0);
  });

  it("detects guild and personal records and reduces repeat points in the same week", async () => {
    const { tx, points } = fakeTx();
    await importDungeonRuns(tx, "g1", [run("run-a")], characters, "officer", "imp1", now);
    const later = start + 3600;
    const faster = await importDungeonRuns(tx, "g1", [run("run-b", { startedAt: later, endedAt: later + 1200 })], characters, "officer", "imp2", now);
    const result = faster.results[0];
    expect(result).toMatchObject({ guildRecord: true, previousGuildBest: 1500 });
    expect(result?.personalRecords).toHaveLength(5);
    const second = points.filter((row) => row.runId === "run-2" && row.memberId === "m-kev");
    expect(second.some((row) => row.source === "rule:firstCompletion")).toBe(false);
    // Second clear this week is worth half: (50 + 25 + 15 + 25 + 20) / 2, rounded per rule.
    expect(second.reduce((sum, row) => sum + row.amount, 0)).toBeLessThan(120);
  });

  it("records unlinked players without giving them points", async () => {
    const { tx, points } = fakeTx();
    const players = [...run("run-a").players.slice(0, 4), { character: "Pugsy", realm: "Forever", deaths: 0, presentSec: 1500, inGuild: false, level: 20, minLevel: 20 }];
    const summary = await importDungeonRuns(tx, "g1", [run("run-a", { players })], characters, "officer", "imp1", now);
    expect(summary.results[0]?.unlinked).toEqual(["Pugsy"]);
    expect(points.some((row) => row.source === "rule:fullGuildGroup")).toBe(false);
  });
});

describe("dungeon achievements", () => {
  it("are earned once each, from the run that qualified", async () => {
    const { tx, achievements } = fakeTx();
    const first = await importDungeonRuns(tx, "g1", [run("run-a")], characters, "officer", "imp1", now);
    const kev = (key: string) => achievements.filter((row) => row.memberId === "m-kev" && row.key === key);
    // Everyone tracked with 0 deaths and a full guild group: three at once.
    expect(first.results[0]?.achievements.filter((a) => a.character === "Kev").map((a) => a.key).sort()).toEqual(["firstBlood", "guildSquad", "noOneDies"]);
    const later = start + 3600;
    const second = await importDungeonRuns(tx, "g1", [run("run-b", { startedAt: later, endedAt: later + 1200 })], characters, "officer", "imp2", now);
    expect(second.results[0]?.achievements.map((a) => a.key)).toEqual(["recordBreaker", "recordBreaker", "recordBreaker", "recordBreaker", "recordBreaker"]);
    expect(kev("firstBlood")).toHaveLength(1);
    expect(kev("recordBreaker")[0]?.runId).toBe("run-2");
  });

  it("No One Dies needs every player tracked", async () => {
    const { tx } = fakeTx();
    const players = run("run-a").players.map((player, i) => (i === 4 ? { ...player, deaths: null } : player));
    const summary = await importDungeonRuns(tx, "g1", [run("run-a", { players })], characters, "officer", "imp1", now);
    expect(summary.results[0]?.achievements.some((a) => a.key === "noOneDies")).toBe(false);
  });
});

 it("retains a late finish without giving post-cutoff participation points", async () => {
  const cutoff = new Date((start + 1000) * 1000);
  const { tx, runs, points } = fakeTx({ id: "ended-window", startsAt: new Date((start - 1) * 1000), endsAt: cutoff });
  const result = await importDungeonRuns(tx, "g", [{ id: "cutoff-run", protocolVersion: 1, instanceId: 36, name: "Test", state: "COMPLETED",
    startedAt: start, endedAt: start + 1000, completedBy: "final boss", players: [{ character: "Kev", realm: "Forever", presentSec: 1000, inGuild: true }] }], characters, "test", null, now);
  expect(runs).toHaveLength(1);
  expect(result.results[0]?.points).toBe(0);
  expect(points).toHaveLength(0);
 });

describe("observer copies of one run", () => {
  const party = ["Hulke Hogan", "Maxle Druide", "Xaldin", "Shawir", "Crashing Pally"];
  const known = party.map((name) => ({ name, realm: "Forever", memberId: `m-${name.split(" ")[0]!.toLowerCase()}` }));
  const reported = (id: string, names: string[], shift: number, length: number) => run(id, { startedAt: start + shift, endedAt: start + shift + length,
    players: names.map((character) => ({ character, realm: "Forever", deaths: 0, presentSec: length, inGuild: true, level: 20, minLevel: 20 })) });
  const copies = () => [
    reported("QG-Hulke", ["Hulke Hogan", "Maxle Druide", "Xaldin Xaldin", "Shawir Forever", "Crashing"], 0, 5225),
    reported("QG-Maxle", ["Hulke", "Maxle Druide", "Xaldin", "Shawir", "Crashing Pally"], 40, 5177),
    reported("QG-Crashing", ["Hulke Hogan", "Maxle Druide", "Xaldin Xaldin", "Shawir Forever", "Crashing Pally"], 75, 5809)
  ];
  it("stores three observer copies uploaded separately as one run and posts it once", async () => {
    const { tx, runs } = fakeTx();
    const results = [];
    for (const copy of copies()) results.push(...(await importDungeonRuns(tx, "g1", [copy], known, "officer", null, now)).results);
    expect(runs).toHaveLength(1);
    expect(results).toHaveLength(1);
    expect(new Set(runs[0]!.players.map((player) => player.character)).size).toBe(5);
    expect(results[0]!.players).toHaveLength(5);
  });
  it("does the same when all three copies arrive in one upload", async () => {
    const { tx, runs } = fakeTx();
    const summary = await importDungeonRuns(tx, "g1", copies(), known, "officer", null, now);
    expect(runs).toHaveLength(1);
    expect(summary.results).toHaveLength(1);
    expect(summary.duplicates).toBe(2);
  });
  it("keeps genuinely separate runs apart: another dungeon, or the same one hours later", async () => {
    const { tx, runs } = fakeTx();
    await importDungeonRuns(tx, "g1", [copies()[0]!, { ...copies()[1]!, instanceId: 37 }, reported("QG-later", party, 3 * 3600, 5000)], known, "officer", null, now);
    expect(runs).toHaveLength(3);
  });
  it("needs two matching players: a different crew in the same window is a different run", async () => {
    const { tx, runs } = fakeTx();
    await importDungeonRuns(tx, "g1", [copies()[0]!, reported("QG-other", ["Hulke Hogan", "Zed", "Liz", "Amy", "Bob"], 60, 5000)], known, "officer", null, now);
    expect(runs).toHaveLength(2);
  });
});

describe("death positions", () => {
  it("are stored with the run and returned for the card; runs without them are unchanged", async () => {
    const { tx, runs } = fakeTx();
    const points = [{ x: 0.2, y: 0.4, map: 9, character: "Kev" }];
    const summary = await importDungeonRuns(tx, "g1", [run("with-points", { deathPoints: points })], characters, "officer", null, now);
    expect(summary.results[0]?.deathPoints).toEqual(points);
    expect(runs[0]).toMatchObject({ competitionData: { deathPoints: points } });
    const plain = fakeTx();
    const result = await importDungeonRuns(plain.tx, "g1", [run("no-points")], characters, "officer", null, now);
    expect(result.results[0]).not.toHaveProperty("deathPoints");
    expect(plain.runs[0]!.competitionData).not.toHaveProperty("deathPoints");
  });
});

describe("sharing a run with other guilds (9.3.2)", () => {
  it("lists the completed runs a guild stored as shareable, and nothing for a run it did not finish", async () => {
    const { tx } = fakeTx();
    const result = await importDungeonRuns(tx, "g1", [run("QG-S1"), run("QG-S2", { state: "ABANDONED" })], characters, "officer", null, now);
    expect((result.shareable ?? []).map((raw) => (raw as { id: string }).id)).toEqual(["QG-S1"]);
  });
});

// 14 November 2026 (guild-only Discord): the guild's own import paths store a run only with a player of that guild in it, and read membership
// generously (a roster that is empty or old, a rename and a recent leaver never make a guildmate's run a stranger's).
describe("guild players only", () => {
  beforeEach(() => clearGuildMembershipCache());
  const strangers = ["Aaa Stranger", "Bbb Stranger", "Ccc Stranger", "Ddd Stranger", "Eee Stranger"].map((character) => ({ character, realm: "Forever", deaths: 0, presentSec: 1500, inGuild: false, level: 20, minLevel: 20 }));
  const options = { guildPlayersOnly: true };
  const hour = 3_600_000;
  const rosterOf = (tx: unknown, rows: { nameKey: string; inGuild?: boolean; observedAt?: Date; updatedAt?: Date }[]) => {
    (tx as Record<string, unknown>)["guildRosterEntry"] = { findMany: async () => rows.map((row) => ({ inGuild: true, observedAt: new Date(now.getTime() - hour), updatedAt: new Date(now.getTime() - hour), ...row })) };
  };
  const guildmates = [{ nameKey: "kev" }, { nameKey: "bob" }];

  it("a run of strangers only is not stored, scored or shared by the guild lane; it is answered retry with no new text", async () => {
    const { tx, runs, points } = fakeTx();
    rosterOf(tx, guildmates);
    const result = await importDungeonRuns(tx, "g1", [run("QG-STR", { players: strangers })], [], "officer", null, now, options);
    expect(runs).toEqual([]);
    expect(points).toEqual([]);
    expect(result.results).toEqual([]);
    expect(result.shareable ?? []).toEqual([]);
    expect(result.receipts).toEqual([{ runRef: "QG-STR", outcome: "retry", reason: "Not counted", runId: null }]);
  });

  it("a mixed party is the guild's run: one guildmate is enough, the strangers are only the other participants", async () => {
    const { tx, runs } = fakeTx();
    rosterOf(tx, guildmates);
    const mixed = [...strangers.slice(0, 4), { ...strangers[0]!, character: "Kev" }];
    await importDungeonRuns(tx, "g1", [run("QG-MIX", { players: mixed })], [], "officer", null, now, options);
    expect(runs.map((stored) => stored.runRef)).toEqual(["QG-MIX"]);
  });

  it("an unlinked guildmate (roster only) makes the run the guild's; so does the uploader's own character", async () => {
    const { tx, runs } = fakeTx();
    rosterOf(tx, [{ nameKey: "aaa stranger" }, { nameKey: "kev" }]);
    await importDungeonRuns(tx, "g1", [run("QG-UNL", { players: strangers })], [], "officer", null, now, options);
    clearGuildMembershipCache();
    const own = fakeTx();
    rosterOf(own.tx, guildmates);
    await importDungeonRuns(own.tx, "g1", [run("QG-OWN", { players: strangers })], [{ name: "Aaa Stranger", realm: "Forever", memberId: "m-aaa" }], "officer", null, now, options);
    expect(runs.map((stored) => stored.runRef)).toEqual(["QG-UNL"]);
    expect(own.runs.map((stored) => stored.runRef)).toEqual(["QG-OWN"]);
  });

  it("fails open on doubt: an empty roster or one not read for over 7 days does not judge anyone a stranger", async () => {
    const empty = fakeTx();
    rosterOf(empty.tx, []);
    await importDungeonRuns(empty.tx, "g1", [run("QG-E", { players: strangers })], [], "officer", null, now, options);
    expect(empty.runs).toHaveLength(1);
    clearGuildMembershipCache();
    const stale = fakeTx();
    rosterOf(stale.tx, guildmates.map((row) => ({ ...row, observedAt: new Date(now.getTime() - 8 * 24 * hour) })));
    await importDungeonRuns(stale.tx, "g1", [run("QG-S", { players: strangers })], [], "officer", null, now, options);
    expect(stale.runs).toHaveLength(1);
    clearGuildMembershipCache();
    const unknown = fakeTx();
    await importDungeonRuns(unknown.tx, "g1", [run("QG-U", { players: strangers })], [], "officer", null, now, options);
    expect(unknown.runs).toHaveLength(1);
  });

  it("a member who left yesterday still counts for 14 days, a renamed character counts under the new name, someone gone for a month does not", async () => {
    const left = fakeTx();
    rosterOf(left.tx, [...guildmates, { nameKey: "aaa stranger", inGuild: false, updatedAt: new Date(now.getTime() - 24 * hour), observedAt: new Date(now.getTime() - 24 * hour) }]);
    await importDungeonRuns(left.tx, "g1", [run("QG-L", { players: strangers })], [], "officer", null, now, options);
    expect(left.runs).toHaveLength(1);
    clearGuildMembershipCache();
    const renamed = fakeTx();
    rosterOf(renamed.tx, [...guildmates, { nameKey: "aaa stranger" }]);
    await importDungeonRuns(renamed.tx, "g1", [run("QG-R", { players: strangers })], [], "officer", null, now, options);
    expect(renamed.runs).toHaveLength(1);
    clearGuildMembershipCache();
    const gone = fakeTx();
    rosterOf(gone.tx, [...guildmates, { nameKey: "aaa stranger", inGuild: false, updatedAt: new Date(now.getTime() - 30 * 24 * hour), observedAt: new Date(now.getTime() - 30 * 24 * hour) }]);
    await importDungeonRuns(gone.tx, "g1", [run("QG-G", { players: strangers })], [], "officer", null, now, options);
    expect(gone.runs).toHaveLength(0);
  });

  it("without the option nothing changes (other callers keep their behaviour)", async () => {
    const { tx, runs } = fakeTx();
    rosterOf(tx, guildmates);
    await importDungeonRuns(tx, "g1", [run("QG-OLD", { players: strangers })], characters, "officer", null, now);
    expect(runs).toHaveLength(1);
  });
});
