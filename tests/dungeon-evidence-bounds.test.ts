import { describe, expect, it, vi } from "vitest";
import { reconcileEvidenceAwards, type EvidenceHistory } from "../src/services/dungeon-evidence-awards.js";
import { weekStart } from "../src/services/dungeon-rules.js";
import { dungeonRoleFixture } from "./fixtures/dungeon-role-contract.js";
import { publicRules } from "../src/services/public-score.js";

// Audit 2 Dec 2026: evidence reconciliation no longer reads every run the guild ever stored.
describe("evidence award reconciliation loads", () => {
  function fakeTx(changed: { endedAt: Date | null } | null) {
    const findMany = vi.fn<(args: { where: Record<string, unknown> }) => Promise<unknown[]>>(async () => []);
    const tx = {
      dungeonRun: { findFirst: vi.fn(async () => changed), findMany },
      dungeonSeason: { findMany: vi.fn(async () => [{ id: "s1", ratingRules: null }]) },
      dungeonPointTransaction: { findMany: vi.fn(async () => []), create: vi.fn() },
      dungeonAchievement: { findMany: vi.fn(async () => [{ id: "a1", key: "firstClear", runId: "old-run", revokedAt: null }]), update: vi.fn(), create: vi.fn() },
      auditLog: { create: vi.fn() }
    };
    return { tx, findMany };
  }

  it("stops at once when the changed run is not a stored completed run", async () => {
    const { tx, findMany } = fakeTx(null);
    expect((await reconcileEvidenceAwards(tx as never, "g", "r1", ["m1"], "bot", new Date())).size).toBe(0);
    expect(tx.dungeonRun.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: "r1", guildId: "g", valid: true, state: "COMPLETED" }) }));
    expect(findMany).not.toHaveBeenCalled();
  });

  it("reads only bracketed seasons' runs, the changed run's reset week and the achievements' own runs", async () => {
    const endedAt = new Date("2026-12-10T20:00:00Z");
    const { tx, findMany } = fakeTx({ endedAt });
    await reconcileEvidenceAwards(tx as never, "g", "r1", ["m1"], "bot", new Date());
    // No season here has bracketed (v2) rules: no history query at all.
    const wheres = findMany.mock.calls.map(([args]) => args.where);
    expect(wheres.some((where) => "seasonId" in where)).toBe(false);
    const week = weekStart(endedAt).getTime();
    expect(wheres).toContainEqual(expect.objectContaining({ guildId: "g", endedAt: { gte: new Date(week - 86_400_000), lt: new Date(week + 8 * 86_400_000) } }));
    expect(wheres).toContainEqual(expect.objectContaining({ guildId: "g", valid: true, id: { in: ["old-run"] } }));
    expect(wheres.every((where) => "endedAt" in where || "id" in where)).toBe(true);
  });
});

// 28 Dec 2026: a backlog of runs credited in one upload read the whole history once per run, and the upload ran out of time.
describe("evidence award reconciliation over several runs", () => {
  /** Three runs of one party in a season under today's rules, with a ledger and achievements that keep what is written. */
  function store() {
    const observed = dungeonRoleFixture(false, "DAMAGER", { nativeApi: true }).run, now = new Date(observed.endedAt! * 1000);
    const season = { id: "s1", status: "ACTIVE", startsAt: new Date((observed.startedAt! - 60) * 1000), endsAt: new Date(now.getTime() + 86_400_000), ratingRules: { ...publicRules(), evidencePolicy: "current-v2" } };
    // As dungeon-import.ts stores an upload.
    const competitionData = { integrity: observed.integrity, encounters: observed.encounters,
      players: observed.players.map((player) => ({ name: player.character, level: player.level ?? null, minLevel: player.minLevel ?? null, integrity: player.integrity })) };
    const runs = ["r1", "r2", "r3"].map((id) => ({ id, runRef: id, guildId: "g", seasonId: "s1", season, valid: true, state: "COMPLETED", dungeonName: observed.name, instanceId: observed.instanceId, difficultyId: observed.difficultyId,
      durationSec: observed.endedAt! - observed.startedAt!, completedBy: observed.completedBy, competitionData, startedAt: new Date(observed.startedAt! * 1000), endedAt: now, createdAt: now,
      players: observed.players.map((player, index) => ({ character: player.character, deaths: player.deaths, presentSec: player.presentSec, inGuild: true, memberId: `m${index}` })) }));
    const points: Record<string, unknown>[] = [], achievements: Record<string, unknown>[] = [], audit: unknown[] = [];
    const findMany = vi.fn(async (args: { where: { id?: { in: string[] } } }) => args.where.id ? runs.filter((run) => args.where.id!.in.includes(run.id)) : runs);
    const tx = {
      dungeonRun: { findFirst: vi.fn(async (args: { where: { id: string } }) => runs.find((run) => run.id === args.where.id) ?? null), findMany },
      dungeonSeason: { findMany: vi.fn(async () => [season]) },
      dungeonPointTransaction: { findMany: vi.fn(async (args: { where: { memberId: { in: string[] } } }) => points.filter((point) => args.where.memberId.in.includes(point["memberId"] as string))), create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { points.push(data); }) },
      dungeonAchievement: { findMany: vi.fn(async (args: { where: { memberId: string } }) => achievements.filter((entry) => entry["memberId"] === args.where.memberId)), update: vi.fn(),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { const entry = { id: `a${achievements.length}`, revokedAt: null, ...data }; achievements.push(entry); return entry; }) },
      auditLog: { create: vi.fn(async ({ data }: { data: unknown }) => { audit.push(data); }) }
    };
    return { tx, now, written: { points, achievements, audit }, historyReads: () => findMany.mock.calls.filter(([args]) => "seasonId" in args.where).length, reads: () => findMany.mock.calls.length };
  }

  it("writes the same with a shared history, and reads the history and the week once", async () => {
    const alone = store(), together = store(), history: EvidenceHistory = { weeks: new Map() };
    for (const id of ["r1", "r2", "r3"]) {
      const a = await reconcileEvidenceAwards(alone.tx as never, "g", id, ["m0", "m1"], "bot", alone.now);
      const b = await reconcileEvidenceAwards(together.tx as never, "g", id, ["m0", "m1"], "bot", together.now, history);
      expect(b).toEqual(a);
    }
    expect(alone.written.points.length).toBeGreaterThan(0);
    expect(alone.written.achievements.length).toBeGreaterThan(0);
    expect(together.written).toEqual(alone.written);
    expect([alone.historyReads(), together.historyReads()]).toEqual([3, 1]);
    expect([alone.reads(), together.reads()]).toEqual([6, 2]);
  });
});
