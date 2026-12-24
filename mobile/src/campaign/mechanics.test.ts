import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));

import { MONSTERS, STICK_DIRECTIONS, choose, dirOf, step, type RunState } from "../play/engine";
import { ensureCampaignContent } from "./content";
import { goalOf, newHero, stageRun } from "./progress";

/** Walk toward (x, y) on the 16-direction stick; pick the first card whenever asked. */
function walk(run: RunState, x: number, y: number): void {
  if (run.phase === "levelup") { choose(run, 0); return; }
  const d = dirOf(x - run.x, y - run.y); // 0..63 clockwise from east
  step(run, (Math.round(d / 4) % STICK_DIRECTIONS) + 1);
}

describe("objective stages and mechanics (engine 3.1)", () => {
  it("gives the third, sixth and seventh hunts an objective, never a dungeon or a raid", () => {
    expect(goalOf({ id: "brightvale-3", kind: "hunt" })).toBe("gate");
    expect(goalOf({ id: "brightvale-6", kind: "hunt" })).toBe("relics");
    expect(goalOf({ id: "brightvale-9", kind: "dungeon" })).toBeUndefined();
  });
  it("brings the foe early, and hurt, once the gate is reached", () => {
    ensureCampaignContent();
    const h = { ...newHero("warrior"), level: 30 };
    const run = stageRun("warrior", h, "brightvale-3", 1234);
    const gate = run.objs![0]!;
    expect(gate.k).toBe("gate");
    expect(run.y).toBeGreaterThan(gate.y);
    expect(gate.got).toBe(false);
    run.x = gate.x; run.y = gate.y + 400; // (the test does not steer around the stones)
    walk(run, gate.x, gate.y);
    expect(gate.got).toBe(true);
    for (let i = 0; i < 4000 && run.phase !== "done" && !run.bossSpawned; i++) walk(run, gate.x, gate.y);
    expect(run.bossSpawned).toBe(true);
    expect(run.tick).toBeLessThan(run.mods!.bossAt);
    const foe = run.monsters.find((m) => m.boss)!;
    expect(foe.hp).toBeLessThanOrEqual((foe.maxHp * 3) / 4);
  });
  it("lays out four rune stones on a relic stage", () => {
    ensureCampaignContent();
    const run = stageRun("mage", newHero("mage"), "harrowfields-6", 99);
    expect(run.objs?.map((o) => o.k)).toEqual(["relic", "relic", "relic", "relic"]);
    run.hp = run.maxHp = 100_000;
    while (run.tick < run.mods!.bossAt - 5) walk(run, run.x, run.y);
    expect(run.bossSpawned).toBe(false); // not before its time while a stone is unclaimed
    while (run.tick < run.mods!.bossAt + 5) walk(run, run.x, run.y);
    expect(run.bossSpawned).toBe(true); // and a one-minute fight never waits for ever
  });
  it("gives later monsters their own moves", () => {
    ensureCampaignContent();
    expect(MONSTERS.find((m) => m.id === "thicket_bear")?.skill).toBe("slam");
    expect(MONSTERS.find((m) => m.id === "bristle_boar")?.skill).toBe("charge");
    expect(MONSTERS.find((m) => m.id === "ward_crystal")?.speed).toBe(0);
  });
});
