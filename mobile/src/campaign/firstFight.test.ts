import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));

import { STEPS_PER_SECOND } from "../play/engine";
import { ZONES, ensureCampaignContent } from "./content";
import { heroSave, newSave, stageRun } from "./progress";
import { renownToLevel } from "./account";
import { FIRST_FIGHT, firstFightOf, firstStageId, nextGoalOf, quickStage } from "./firstFight";

describe("Trash Pull 1.1 quicker first fight", () => {
  it("is only the first stage, and only while no hero has won a stage", () => {
    ensureCampaignContent();
    const save = newSave();
    expect(firstFightOf(save, firstStageId())).toBe(true);
    heroSave(save, "warrior");
    expect(firstFightOf(save, firstStageId())).toBe(true);
    expect(firstFightOf(save, ZONES[0]!.stages[1]!.id)).toBe(false);
    save.heroes.warrior!.stars[firstStageId()] = 1;
    expect(firstFightOf(save, firstStageId())).toBe(false);
    // a won stage on any hero ends it: a second class replaying the first stage gets the usual one
    const other = newSave();
    heroSave(other, "mage").stars["brightvale-2"] = 2;
    expect(firstFightOf(other, firstStageId())).toBe(false);
  });

  it("brings the foe sooner and shortens the run by as much", () => {
    const stage = ZONES[0]!.stages[0]!;
    const q = quickStage(stage);
    expect(q.bossAt).toBe(FIRST_FIGHT.bossAt);
    expect(stage.length - q.length).toBe(stage.bossAt - FIRST_FIGHT.bossAt);
    expect(q.id).toBe(stage.id);
  });

  it("builds a shorter, easier run with the same difficulty for the monsters", () => {
    ensureCampaignContent();
    const h = heroSave(newSave(), "warrior");
    const plain = stageRun("warrior", h, firstStageId(), 7, false);
    const quick = stageRun("warrior", h, firstStageId(), 7, false, undefined, { quick: true });
    expect(quick.mods!.bossAt).toBe(FIRST_FIGHT.bossAt * STEPS_PER_SECOND);
    expect(quick.mods!.bossAt).toBeLessThan(plain.mods!.bossAt);
    expect(quick.mods!.endAt).toBeLessThan(plain.mods!.endAt);
    expect(quick.mods!.bossHp).toBe(Math.round((plain.mods!.bossHp * FIRST_FIGHT.bossHp) / 100));
    expect(quick.mods!.foeHp).toBe(plain.mods!.foeHp);
    expect(quick.mods!.foeDmg).toBe(plain.mods!.foeDmg);
    // fewer monsters before the foe comes
    const before = (r: typeof plain) => r.waves.filter((w) => w.t < r.mods!.bossAt).reduce((n, w) => n + w.n, 0);
    expect(before(quick)).toBeLessThan(before(plain));
    // a heroic run is never quickened
    const heroic = stageRun("warrior", h, firstStageId(), 7, true, undefined, { quick: true });
    expect(heroic.mods!.bossAt).toBe(stageRun("warrior", h, firstStageId(), 7, true).mods!.bossAt);
  });
});

describe("the next goal after a first win", () => {
  const z = ZONES[0]!.stages;
  it("points to the next stage and the renown to the next unlock", () => {
    const goal = nextGoalOf(z[0]!.id, true, true, z[1]!.id, 300);
    expect(goal?.stageId).toBe(z[1]!.id);
    expect(goal?.unlock?.level).toBe(2);
    expect(goal?.renownLeft).toBe(renownToLevel(1) - 300);
  });
  it("counts the renown over several levels to an unlock further away", () => {
    // renown level 2 reached: the next unlock is level 3, so it is the rest of level 2
    const at2 = renownToLevel(1) + 100;
    expect(nextGoalOf(z[1]!.id, true, true, z[2]!.id, at2)?.renownLeft).toBe(renownToLevel(2) - 100);
  });
  it("shows nothing for a loss, a repeat, the last stage or a later zone", () => {
    expect(nextGoalOf(z[0]!.id, false, false, z[1]!.id, 0)).toBeNull();
    expect(nextGoalOf(z[0]!.id, true, false, z[1]!.id, 0)).toBeNull();
    expect(nextGoalOf(z[0]!.id, true, true, null, 0)).toBeNull();
    expect(nextGoalOf(ZONES[1]!.stages[0]!.id, true, true, ZONES[1]!.stages[1]!.id, 0)).toBeNull();
  });
});
