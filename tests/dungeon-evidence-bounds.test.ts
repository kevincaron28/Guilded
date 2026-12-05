import { describe, expect, it, vi } from "vitest";
import { reconcileEvidenceAwards } from "../src/services/dungeon-evidence-awards.js";
import { weekStart } from "../src/services/dungeon-rules.js";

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
