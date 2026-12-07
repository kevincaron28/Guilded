import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));

import { BOSSES, MONSTERS, createRun, dailySeed, replay, step } from "../play/engine";
import { ZONES, ensureCampaignContent, stageById } from "./content";
import { forge, equip, gainXp, heroPower, heroSave, heroicOpen, judge, learn, newSave, nextStage, parseSave, resetTalents, reward, sell, stageOpen, stageRun, xpToLevel, zoneOpen } from "./progress";
import { itemName, makeItem, lootRng, money } from "./gear";
import { TREES, canLearn, talentPoints } from "./talents";

describe("the campaign's content", () => {
  it("has eight zones of nine stages ending in a dungeon, levels 1 to 60", () => {
    ensureCampaignContent();
    expect(ZONES).toHaveLength(8);
    for (const z of ZONES) {
      expect(z.stages).toHaveLength(9);
      expect(z.stages[8]!.kind).toBe("dungeon");
      for (const s of z.stages) if (s.boss) expect(BOSSES.some((b) => b.id === s.boss)).toBe(true);
    }
    expect(ZONES[0]!.levels[0]).toBe(1);
    expect(ZONES[7]!.levels[1]).toBe(60);
  });
  it("keeps the daily crypt's lists and draws unchanged", () => {
    const before = createRun(dailySeed("2026-12-07"), "warrior");
    stageById("brightvale-1");
    const after = createRun(dailySeed("2026-12-07"), "warrior");
    expect(after.arena).toBe(before.arena);
    expect(after.boss).toBe(before.boss);
    expect(after.waves.some((w) => MONSTERS[w.k]?.zone)).toBe(false);
    expect(after.mods).toBeUndefined();
  });
});

describe("progress", () => {
  it("opens stages in order and zones after the dungeon before", () => {
    const save = newSave();
    const h = heroSave(save, "mage");
    expect(stageOpen(h, "brightvale-1")).toBe(true);
    expect(stageOpen(h, "brightvale-2")).toBe(false);
    h.stars["brightvale-1"] = 1;
    expect(stageOpen(h, "brightvale-2")).toBe(true);
    expect(zoneOpen(h, ZONES[1]!)).toBe(false);
    h.stars["brightvale-9"] = 2;
    expect(zoneOpen(h, ZONES[1]!)).toBe(true);
    expect(nextStage(h)!.id).toBe("brightvale-2");
    expect(heroicOpen(h)).toBe(false);
  });
  it("levels up and stops at 60", () => {
    const h = heroSave(newSave(), "warrior");
    expect(gainXp(h, xpToLevel(1) + xpToLevel(2))).toBe(2);
    expect(h.level).toBe(3);
    gainXp(h, 1e9);
    expect(h.level).toBe(60);
    expect(h.xp).toBe(0);
  });
  it("turns a won run into stars, experience, gold and loot", () => {
    const save = newSave();
    const run = stageRun("warrior", heroSave(save, "warrior"), "brightvale-1", 7);
    run.kills = 120; run.elites = 1; run.bossKilled = true; run.phase = "done"; run.alive = true; run.hp = run.maxHp;
    const r = reward(save, "warrior", "brightvale-1", run, { won: true, stars: 3, timeLeft: 0 });
    expect(r.firstClear).toBe(true);
    expect(r.xp).toBeGreaterThan(0);
    expect(save.gold).toBe(r.gold);
    expect(r.items.length).toBe(1);
    expect(save.heroes.warrior!.stars["brightvale-1"]).toBe(3);
    const again = reward(save, "warrior", "brightvale-1", run, { won: true, stars: 2, timeLeft: 0 });
    expect(again.firstClear).toBe(false);
    expect(again.xp).toBeLessThan(r.xp);
    expect(save.heroes.warrior!.stars["brightvale-1"]).toBe(3);
  });
  it("judges a lost run as no stars", () => {
    const run = stageRun("rogue", heroSave(newSave(), "rogue"), "brightvale-1", 3);
    run.alive = false; run.phase = "done";
    expect(judge(run, stageById("brightvale-1")!.stage)).toMatchObject({ won: false, stars: 0 });
  });
  it("plays a stage to its end with the engine (same seed, same run)", () => {
    const h = heroSave(newSave(), "hunter");
    const a = stageRun("hunter", h, "brightvale-2", 11), b = stageRun("hunter", h, "brightvale-2", 11);
    for (let i = 0; i < 3000 && a.phase === "play"; i++) { step(a, (i >> 5) % 17); step(b, (i >> 5) % 17); }
    expect(a.tick).toBe(b.tick);
    expect(a.hp).toBe(b.hp);
    expect(a.kills).toBe(b.kills);
    expect(a.arena).toBe("vale");
    expect(typeof replay).toBe("function");
  });
});

describe("gear, the vendor and the blacksmith", () => {
  it("names items by quality and counts money as g/s/c", () => {
    const rng = lootRng(5);
    expect(itemName(makeItem("weapon", 0, 5, 0, rng), "en")).toMatch(/^Worn /);
    expect(itemName(makeItem("head", 3, 20, 2, rng), "en")).toMatch(/^Gloamwood /);
    expect(money(12345)).toEqual({ g: 1, s: 23, c: 45 });
  });
  it("equips, sells and forges", () => {
    const save = newSave();
    const h = heroSave(save, "priest");
    const item = makeItem("weapon", 3, 12, 0, lootRng(9));
    save.bag.push(item);
    const before = heroPower("priest", h).dmg;
    equip(save, "priest", item.uid);
    expect(h.gear.weapon!.uid).toBe(item.uid);
    expect(heroPower("priest", h).dmg).toBeGreaterThanOrEqual(before);
    expect(save.bag).toHaveLength(1);
    const old = save.bag[0]!.uid;
    expect(sell(save, old)).toBeGreaterThan(0);
    expect(save.bag).toHaveLength(0);
    expect(forge(save, "priest", item.uid)).toBe(false);
    save.gold = 1e6;
    expect(forge(save, "priest", item.uid)).toBe(true);
    expect(h.gear.weapon!.forged).toBe(1);
  });
});

describe("talents", () => {
  it("gives a point a level from 10 and opens rows at 5 points", () => {
    expect(talentPoints(9)).toBe(0);
    expect(talentPoints(60)).toBe(51);
    const save = newSave();
    const h = heroSave(save, "druid");
    h.level = 20;
    const [tree] = TREES.druid;
    const row1 = tree.talents.find((x) => x.row === 1)!;
    expect(canLearn("druid", h.level, h.talents, row1.id)).toBe(false);
    for (let i = 0; i < 5; i++) expect(learn(save, "druid", tree.talents[0]!.id)).toBe(true);
    expect(learn(save, "druid", tree.talents[0]!.id)).toBe(false);
    expect(canLearn("druid", h.level, h.talents, row1.id)).toBe(true);
    save.gold = 1e6;
    expect(resetTalents(save, "druid")).toBe(true);
    expect(h.talents).toEqual({});
  });
});

describe("the save", () => {
  it("round-trips and survives damage", () => {
    const save = newSave();
    heroSave(save, "shaman").level = 12;
    save.gold = 555;
    const back = parseSave(JSON.stringify(save));
    expect(back.heroes.shaman!.level).toBe(12);
    expect(back.gold).toBe(555);
    expect(parseSave("{not json").heroes).toEqual({});
    expect(parseSave(JSON.stringify({ v: 2 })).gold).toBe(0);
    expect(parseSave(JSON.stringify({ ...save, heroes: { shaman: { level: 999, gear: { weapon: { bad: 1 } } } } })).heroes.shaman!.level).toBe(60);
  });
});
