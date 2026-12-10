import { describe, expect, it } from "vitest";
import { ZONES, ensureCampaignContent, stageById } from "./content";
import { newHero, stageRun, stageWaves } from "./progress";
import { TWISTS, stageTwist, twistMods, twistReward } from "./twists";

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
