import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));

import { ensureCampaignContent, ZONES } from "./content";
import { DRY_EPIC, heroPower, heroSave, newSave, parseSave, pickLoot, reward, stageRun } from "./progress";
import { SETS, gearEffects, itemName, itemScore, lootRng, makeItem, uniquePerk } from "./gear";

describe("loot: sets, boss items, smart drops", () => {
  ensureCampaignContent();
  it("counts a set's 2- and 4-piece bonuses into the hero's power", () => {
    const save = newSave();
    const h = heroSave(save, "warrior");
    const base = heroPower("warrior", h).hp;
    const rng = lootRng(3);
    for (const slot of ["head", "shoulders"] as const) { const it = makeItem(slot, 3, 10, 0, rng); it.set = 0; h.gear[slot] = it; }
    expect(gearEffects(h.gear).hp).toBe(SETS[0]!.two.hp);
    for (const slot of ["chest", "legs"] as const) { const it = makeItem(slot, 3, 10, 0, rng); it.set = 0; h.gear[slot] = it; }
    const fx = gearEffects(h.gear);
    expect(fx.regen).toBe(SETS[0]!.four.regen);
    expect(heroPower("warrior", h).hp).toBeGreaterThan(base);
    expect(itemName(h.gear.head!, "en")).toContain("Vigil of Brightvale");
  });
  it("names a boss item after its boss and gives it the same perk every time", () => {
    const it = makeItem("trinket", 4, 20, 0, lootRng(1));
    it.unique = "foreman_grisk";
    expect(itemName(it, "en")).toMatch(/^Foreman Grisk's /);
    expect(itemName(it, "fr")).toContain("de Contremaître Grisk");
    expect(uniquePerk("foreman_grisk")).toEqual(uniquePerk("foreman_grisk"));
  });
  it("sends set pieces to the slots the set is missing", () => {
    const save = newSave();
    const h = heroSave(save, "warrior");
    const zone = ZONES[0]!, stage = zone.stages.find((s) => s.kind === "elite")!;
    const rng = lootRng(9);
    for (const slot of ["head", "shoulders", "chest"] as const) { const it = makeItem(slot, 3, 10, 0, rng); it.set = 0; h.gear[slot] = it; }
    let sets = 0;
    for (let i = 0; i < 200; i++) { const p = pickLoot(save, h, stage, 0, 3, rng); if (p.set === 0) { sets++; expect(p.slot).toBe("legs"); } }
    expect(sets).toBeGreaterThan(30);
  });
  it("makes a dungeon drop an epic after a dry spell", () => {
    const save = newSave();
    save.dry = DRY_EPIC;
    const dungeon = ZONES[0]!.stages.find((s) => s.kind === "dungeon")!;
    const run = stageRun("warrior", heroSave(save, "warrior"), dungeon.id, 5);
    run.kills = 100; run.bossKilled = true; run.phase = "done"; run.alive = true;
    const r = reward(save, "warrior", dungeon.id, run, { won: true, stars: 2, timeLeft: 0 });
    expect(r.items[0]!.quality).toBe(4);
    expect(parseSave(JSON.stringify(save)).dry).toBe(save.dry);
  });
  it("makes every hero's very first win an upgrade, green or better", () => {
    for (const hero of ["warrior", "paladin", "hunter", "rogue", "priest", "shaman", "mage", "warlock", "druid"] as const) for (let seed = 1; seed <= 25; seed++) {
      const save = newSave(), h = heroSave(save, hero), run = stageRun(hero, h, "brightvale-1", seed);
      const r = reward(save, hero, "brightvale-1", run, { won: true, stars: 1, timeLeft: 0 });
      const it = r.items[0]!, worn = h.gear[it.slot];
      expect(it.quality).toBeGreaterThanOrEqual(2);
      expect(itemScore(it), `${hero} ${seed} ${it.slot}`).toBeGreaterThan(worn ? itemScore(worn) : 0);
    }
  });
});
