import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));

import { createRun, dailySeed, replay, stepParty, viewAs, type PartyInput, type PartyRun } from "../play/engine";
import { newHero } from "../campaign/progress";
import { DUNGEONS, partyRun, type Seat } from "./party";

const seats = (n: number, level = 10): Seat[] => (["warrior", "mage", "priest", "hunter", "rogue"] as const).slice(0, n)
  .map((hero, i) => ({ name: `P${i + 1}`, hero, save: { ...newHero(hero), level } }));

/** A fixed input script: each seat walks its own circle and takes the first card. */
const inputFor = (tick: number, seat: number): PartyInput => ({ stick: ((tick >> 5) + seat * 3) % 17, pick: tick % 7 === 0 ? 0 : -1 });

function play(p: PartyRun, steps: number): PartyRun {
  for (let t = 0; t < steps && p.run.phase !== "done"; t++) stepParty(p, p.members.map((_, i) => inputFor(t, i)));
  return p;
}
const digest = (p: PartyRun) => JSON.stringify({ tick: p.run.tick, kills: p.run.kills, mon: p.run.monsters.length,
  m: p.members.map((m) => [m.x, m.y, m.hp, m.level, m.xp, m.alive, m.weapons.map((w) => w.level)]) });

describe("co-op party runs", () => {
  it("are the same on every phone for the same seed, seats and inputs", () => {
    const stage = DUNGEONS[1]!.stage.id;
    const a = play(partyRun(stage, seats(3, 14), 1234), 900);
    const b = play(partyRun(stage, seats(3, 14), 1234), 900);
    expect(digest(a)).toBe(digest(b));
    const c = play(partyRun(stage, seats(3, 14), 1235), 900);
    expect(digest(c)).not.toBe(digest(a));
  });

  it("leave the daily crypt unchanged", () => {
    const seed = dailySeed("2026-12-07");
    const log = { hero: "warrior" as const, moves: [5, 600, 9, 600], picks: [0, 1, 0, 2, 1, 0], rerolls: [] };
    const before = JSON.stringify(replay(seed, log));
    play(partyRun(DUNGEONS[0]!.stage.id, seats(2, 6), 99), 600);
    expect(JSON.stringify(replay(seed, log))).toBe(before);
    expect(createRun(seed, "warrior").mods).toBeUndefined();
  });

  it("share experience across the party", () => {
    const p = play(partyRun(DUNGEONS[0]!.stage.id, seats(2, 6), 7), 1200);
    const [a, b] = p.members;
    expect(a!.level + a!.xp).toBeGreaterThan(1);
    expect(a!.level).toBe(b!.level);
  });

  it("raise a fallen partner who stands next to a live one", () => {
    const p = partyRun(DUNGEONS[0]!.stage.id, seats(2, 6), 7);
    const [a, b] = p.members;
    b!.hp = 0;
    stepParty(p, [{ stick: 0, pick: -1 }, { stick: 0, pick: -1 }]);
    expect(b!.alive).toBe(false);
    b!.x = a!.x + 10; b!.y = a!.y;
    for (let t = 0; t < 95 && !b!.alive; t++) {
      a!.hp = a!.maxHp;
      stepParty(p, [{ stick: 0, pick: -1 }, { stick: 0, pick: -1 }]);
    }
    expect(b!.alive).toBe(true);
    expect(b!.hp).toBeGreaterThan(0);
    expect(b!.hp).toBeLessThanOrEqual(Math.ceil(b!.maxHp * 0.4));
  });

  it("show each member their own hero", () => {
    const p = partyRun(DUNGEONS[2]!.stage.id, seats(2, 20), 5);
    expect(viewAs(p, 1).hero).toBe("mage");
    expect(viewAs(p, 0).hero).toBe("warrior");
  });
});

describe("the raids", () => {
  it("are four raids of four bosses whose attacks change with each third of their Health", async () => {
    const { RAID_BOSSES } = await import("./party");
    const { RAIDS } = await import("../campaign/content");
    const { BOSSES } = await import("../play/engine");
    expect(RAIDS.map((r) => r.id)).toEqual(["searingdepths", "obsidraroost", "hollowcrown", "sunkencourt"]);
    expect(RAID_BOSSES).toHaveLength(16);
    // the co-op relay only accepts ids like these
    for (const { stage } of RAID_BOSSES) expect(stage.id).toMatch(/^[a-z]{2,20}-\d{1,2}$/);
    for (const { stage } of RAID_BOSSES) {
      const def = BOSSES.find((b) => b.id === stage.boss)!;
      expect(def.phases).toHaveLength(3);
      for (const list of def.phases!) expect(list.length).toBeLessThanOrEqual(3);
    }
  });
  it("marks a blast under every hero for 'spread' (heroes standing together take each other's)", () => {
    const p = partyRun("hollowcrown-2", seats(3, 60), 11);
    let most = 0;
    for (let t = 0; t < 75 * 30 + 900 && p.run.phase !== "done"; t++) {
      for (const m of p.members) { m.hp = m.maxHp; m.alive = true; }
      const boss = p.run.monsters.find((m) => m.boss);
      if (boss) boss.hp = Math.min(boss.hp, Math.floor(boss.maxHp / 2)); // the middle third: spread, webs, spiderlings
      // a spread's blasts are the only 64-unit ones (a monster's slam, a burst or a barrage mark another size): with 1.3's arsenal
      // more monsters fall at once, and their bursts land in the same step
      const spread = () => p.run.hazards.filter((h) => h.k === "slam" && h.r === 64 * 16).length;
      const before = spread();
      stepParty(p, p.members.map((_, i) => ({ stick: (i * 5 + (t >> 6)) % 17, pick: 0 })));
      most = Math.max(most, spread() - before);
    }
    expect(most).toBe(3);
  });
});
