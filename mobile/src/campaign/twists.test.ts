import { describe, expect, it } from "vitest";
import { ZONES, ensureCampaignContent, stageById } from "./content";
import { newHero, stageRun, stageWaves } from "./progress";
import { SHRINES, TWISTS, stageShrines, stageTwist, twistMods, twistReward } from "./twists";
import { SHRINE_LIFE, createRun, step, type RunState } from "../play/engine";

const stage = (id: string) => stageById(id)!.stage;

describe("stage twists", () => {
  it("are the same for the same seed and vary between seeds", () => {
    const s = stage("harrowfields-1");
    expect(stageTwist(s, 1234)).toBe(stageTwist(s, 1234));
    const seen = new Set<string | undefined>();
    for (let seed = 1; seed < 400; seed++) seen.add(stageTwist(s, seed));
    expect(seen.size).toBe(TWISTS.length + 1); // every twist and the calm roll
  });

  it("leave the first three stages and the raids alone", () => {
    for (let seed = 1; seed < 200; seed++) {
      for (const id of ["brightvale-1", "brightvale-2", "brightvale-3", "searingdepths-1"]) expect(stageTwist(stage(id), seed)).toBeUndefined();
    }
    let twisted = 0;
    for (let seed = 1; seed < 200; seed++) if (stageTwist(stage("brightvale-4"), seed)) twisted++;
    expect(twisted).toBeGreaterThan(120);
  });

  it("never ambush a hold (no named foe)", () => {
    for (let seed = 1; seed < 500; seed++) expect(stageTwist(stage("gloamwood-2"), seed)).not.toBe("ambush");
  });

  it("change the run's numbers and waves", () => {
    const base = { hp: 20, dmg: 10, haste: 0, crit: 0, armour: 0, regen: 0, speed: 0, area: 0, pickup: 0, foeHp: 100, foeDmg: 100, foeSpeed: 100, bossHp: 50, bossDmg: 100, bossAt: 1000, endAt: 4000 };
    expect(twistMods(base, "glass_cannon", 160)).toMatchObject({ dmg: 50, hp: 20 - 48, twist: "glass_cannon" });
    expect(twistMods(base, "ambush", 160)).toMatchObject({ bossAt: 600, bossHp: 40 });
    expect(twistMods(base, undefined, 160)).toBe(base);
    ensureCampaignContent();
    const zone = ZONES[1]!, s = zone.stages[0]!;
    const count = (twist?: Parameters<typeof stageWaves>[4]) => stageWaves(zone, s, 77, false, twist).reduce((n, e) => n + e.n, 0);
    expect(count("blood_moon")).toBeGreaterThan(count() * 1.35);
    expect(count("swarm_night")).toBeGreaterThan(count());
    expect(stageWaves(zone, s, 77, false, "elite_pack").length).toBe(stageWaves(zone, s, 77, false).length + 2);
  });

  it("reach the run and pay more for the harder ones", () => {
    let seed = 1;
    while (stageTwist(stage("harrowfields-1"), seed) !== "blood_moon") seed++;
    const run = stageRun("warrior", { ...newHero("warrior"), level: 10 }, "harrowfields-1", seed);
    expect(run.mods?.twist).toBe("blood_moon");
    expect(twistReward("blood_moon")).toEqual({ xp: 1.5, gold: 1.5 });
    expect(twistReward("gold_rush")).toEqual({ xp: 1, gold: 2 });
    expect(twistReward(undefined)).toEqual({ xp: 1, gold: 1 });
  });
});

describe("shrines", () => {
  const run = (seed: number, kind: "fury" | "blood" | "greed") => {
    let r = stageRun("warrior", { ...newHero("warrior"), level: 12 }, "harrowfields-1", seed);
    r.mods!.shrines = [kind];
    r = { ...r, shrines: [{ k: kind, at: 60, x: 0, y: 0, got: false }] };
    return r;
  };
  const go = (r: RunState, until: number) => { while (r.tick < until && r.phase === "play") step(r, 0); return r; };

  it("rise near the hero and give their deal to the hero who steps on them", () => {
    const r = go(run(5, "fury"), 61);
    const sh = r.shrines![0]!;
    expect(sh.x).toBeGreaterThan(0);
    const d = Math.hypot(sh.x - r.x, sh.y - r.y) / 16;
    expect(d).toBeGreaterThan(150); expect(d).toBeLessThan(520);
    r.x = sh.x; r.y = sh.y;
    go(r, 62);
    expect(sh.got).toBe(true);
    expect(r.boon).toMatchObject({ k: "fury" });
  });

  it("fade if left alone", () => {
    const r = go(run(6, "blood"), 61 + SHRINE_LIFE + 1);
    if (r.phase === "play") expect(r.shrines![0]!.got).toBe(false);
  });

  it("cost Health and give a level (blood)", () => {
    const r = go(run(7, "blood"), 61);
    const hp = r.hp, level = r.level;
    r.x = r.shrines![0]!.x; r.y = r.shrines![0]!.y;
    step(r, 0);
    expect(r.hp).toBeLessThan(hp);
    expect(r.level).toBe(level + 1);
  });

  it("are rolled per stage: none in the first two stages or raids, two in dungeons, never twice the same", () => {
    expect(stageShrines(stageById("brightvale-2")!.stage, 3)).toEqual([]);
    expect(stageShrines(stageById("searingdepths-1")!.stage, 3)).toEqual([]);
    expect(stageShrines(stageById("brightvale-3")!.stage, 3)).toHaveLength(1);
    for (let seed = 1; seed < 50; seed++) { const two = stageShrines(stageById("gloamwood-9")!.stage, seed); expect(two).toHaveLength(2); expect(two[0]).not.toBe(two[1]); }
    expect(SHRINES).toHaveLength(5);
  });

  it("never appear in the daily crypt", () => {
    expect(createRun(9, "mage").shrines).toBeUndefined();
  });
});
