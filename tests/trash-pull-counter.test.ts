import { describe, expect, it } from "vitest";
import { COUNTER_EVENTS, addCounts, parseCounts, utcDay } from "../src/services/trash-pull-counter.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";

describe("Trash Pull anonymous play counts", () => {
  it("keeps only known events with sane sizes", () => {
    expect(parseCounts({ counts: { open: 2, d1: 1, hacker: 5 } })).toEqual({ open: 2, d1: 1 });
    expect(parseCounts({ counts: { open: 0 } })).toBeNull();
    expect(parseCounts({ counts: { open: 9_999 } })).toBeNull();
    expect(parseCounts({ counts: { open: 1.5 } })).toBeNull();
    expect(parseCounts({ open: 1 })).toBeNull();
    expect(parseCounts("x")).toBeNull();
    expect(COUNTER_EVENTS).toContain("camp_first_win");
    expect(parseCounts({ counts: { camp_loss: 2, camp_loss_z3: 2, camp_loss_z9: 1 } })).toEqual({ camp_loss: 2, camp_loss_z3: 2 });
    for (const z of [1, 2, 3, 4, 5, 6, 7, 8]) for (const how of ["win", "loss"]) expect(COUNTER_EVENTS).toContain(`camp_${how}_z${z}`);
  });

  it("adds each event to that UTC day's total", async () => {
    const calls: unknown[] = [];
    const prisma = { trashPullPlayCount: { upsert: async (args: unknown) => { calls.push(args); } } } as unknown as PrismaClient;
    const now = new Date("2027-01-12T23:30:00Z");
    await addCounts(prisma, { open: 3, camp_win: 1 }, now);
    expect(utcDay(now)).toBe("2027-01-12");
    expect(calls).toEqual([
      { where: { day_event: { day: "2027-01-12", event: "open" } }, create: { day: "2027-01-12", event: "open", count: 3 }, update: { count: { increment: 3 } } },
      { where: { day_event: { day: "2027-01-12", event: "camp_win" } }, create: { day: "2027-01-12", event: "camp_win", count: 1 }, update: { count: { increment: 1 } } }
    ]);
  });
});
