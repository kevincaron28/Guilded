import { describe, expect, it } from "vitest";
import { ensureCampaignContent, stageById } from "./content";
import { newHero, newSave, parseSave, reward, stageMods, stageRun, type HeroSave } from "./progress";
import {
  KEY_MIN, KEY_TWISTS, SECOND_TWISTS, SECOND_TWIST_AT, keyBestEmbers, keyDungeons, keyGoldMult, keyLootShift, keyMods, keyScale, keyTwists,
  newKeys, parseKeys, settleKey, weekBestOf, weeklyTwists
} from "./keys";
import { weekKey } from "../game/weeklyCrypt";

ensureCampaignContent();
const LEN = 345 * 30;

function sixty(): HeroSave {
  const h = newHero("warrior");
  h.level = 60;
  return h;
}

describe("keyed dungeons: the key", () => {
  it("starts at 2 and an old save without a ladder reads back with none (the game then uses a fresh one)", () => {
    expect(newKeys().level).toBe(KEY_MIN);
    const old = JSON.stringify({ v: 1, gold: 5, bag: [], heroes: {}, hero: "warrior" });
    expect(parseSave(old).keys).toBeUndefined();
    expect(parseKeys(undefined)).toEqual(newKeys());
    expect(parseKeys("junk")).toEqual(newKeys());
  });

  it("keeps a saved ladder and drops what makes no sense", () => {
    const d = keyDungeons()[0]!.id;
    const raw = { level: 9.7, best: { [d]: 8, "no-such": 5, [keyDungeons()[1]!.id]: 1 }, week: "2026-12-21", weekBest: 9, runs: 12, wins: 7 };
    const k = parseKeys(raw);
    expect(k).toEqual({ level: 9, best: { [d]: 8 }, week: "2026-12-21", weekBest: 9, runs: 12, wins: 7 });
    expect(parseKeys({ level: -4 }).level).toBe(KEY_MIN);
    expect(parseKeys({ level: 1e9 }).level).toBeLessThanOrEqual(40);
    const save = parseSave(JSON.stringify({ v: 1, gold: 0, bag: [], heroes: {}, hero: "warrior", keys: raw }));
    expect(save.keys?.level).toBe(9);
  });

  it("goes up one on a win, two on a fast win, down one on a loss, never below 2", () => {
    const d = keyDungeons()[0]!.id, week = "2026-12-21";
    expect(settleKey(newKeys(), d, 2, true, LEN * 0.1, LEN, week).outcome.after).toBe(3);
    expect(settleKey(newKeys(), d, 2, true, LEN * 0.3, LEN, week).outcome).toMatchObject({ after: 4, fast: true });
    expect(settleKey({ ...newKeys(), level: 6 }, d, 6, false, 0, LEN, week).outcome.after).toBe(5);
    expect(settleKey(newKeys(), d, 2, false, 0, LEN, week).outcome.after).toBe(2);
  });

  it("keeps the best per dungeon and the week's best, and pays embers only for a new dungeon best", () => {
    const [a, b] = keyDungeons().map((s) => s.id);
    const week = "2026-12-21";
    let k = newKeys();
    let r = settleKey(k, a!, 5, true, 0, LEN, week);
    expect(r.outcome).toMatchObject({ newBest: true, newWeekBest: true, embers: keyBestEmbers(5) });
    k = r.keys;
    r = settleKey(k, a!, 4, true, 0, LEN, week);
    expect(r.outcome).toMatchObject({ newBest: false, newWeekBest: false, embers: 0 });
    r = settleKey(k, b!, 4, true, 0, LEN, week);
    expect(r.outcome).toMatchObject({ newBest: true, newWeekBest: false });
    expect(r.keys.best).toEqual({ [a!]: 5, [b!]: 4 });
    // a loss changes no best
    expect(settleKey(k, a!, 9, false, 0, LEN, week).keys.best[a!]).toBe(5);
    // a new week starts its best again
    expect(weekBestOf(k, "2026-12-28")).toBe(0);
    expect(settleKey(k, a!, 3, true, 0, LEN, "2026-12-28").outcome.newWeekBest).toBe(true);
    expect(k.runs).toBe(1);
  });
});

describe("keyed dungeons: the week's twists", () => {
  it("are the same all week, change from one Monday to the next, and the second differs from the first", () => {
    const mon = weekKey(new Date("2027-01-04T15:00:00Z")), sun = weekKey(new Date("2027-01-10T15:00:00Z"));
    expect(mon).toBe(sun);
    expect(weeklyTwists(mon)).toEqual(weeklyTwists(sun));
    const firsts = new Set<string>();
    let d = new Date("2027-01-04T15:00:00Z");
    for (let i = 0; i < 60; i++) {
      const t = weeklyTwists(weekKey(d));
      expect(KEY_TWISTS).toContain(t.first);
      expect(SECOND_TWISTS).toContain(t.second);
      expect(t.second).not.toBe(t.first);
      firsts.add(t.first);
      d = new Date(d.getTime() + 7 * 86_400_000);
    }
    expect(firsts.size).toBeGreaterThan(4);
  });

  it("add the second twist from key 7", () => {
    expect(keyTwists("2027-01-04", SECOND_TWIST_AT - 1)).toHaveLength(1);
    expect(keyTwists("2027-01-04", SECOND_TWIST_AT)).toHaveLength(2);
  });
});

describe("keyed dungeons: the run", () => {
  it("scales the monsters with the key and keeps the first twist's name", () => {
    expect(keyScale(2)).toEqual({ foeHp: 8, foeDmg: 6, bossHp: 8, bossDmg: 5 });
    const h = sixty();
    const stage = keyDungeons()[0]!;
    const base = stageMods("warrior", h, stage, true, "frenzy");
    const k5 = keyMods(base, 5, undefined, 300);
    expect(keyScale(5).foeHp).toBe(36);
    expect(keyScale(15).foeHp).toBeGreaterThan(150);
    expect(k5.foeHp).toBe(Math.round(base.foeHp * 1.36));
    expect(k5.twist).toBe("frenzy");
    const k8 = keyMods(base, 8, "hulking", 300);
    expect(k8.twist).toBe("frenzy");
    expect(k8.foeHp).toBe(Math.round(Math.round(base.foeHp * (1 + keyScale(8).foeHp / 100)) * 1.6));
  });

  it("builds a Heroic run with the key's twist, harder than plain Heroic", () => {
    const h = sixty();
    const id = keyDungeons()[0]!.id;
    const plain = stageRun("warrior", h, id, 42, true);
    const keyed = stageRun("warrior", h, id, 42, false, undefined, { key: { level: 10, twists: ["hulking", "frenzy"] } });
    expect(keyed.mods?.twist).toBe("hulking");
    expect(keyed.mods!.foeHp).toBeGreaterThan(plain.mods!.foeHp);
    expect(keyed.mods!.bossHp).toBeGreaterThan(plain.mods!.bossHp);
  });

  it("pays more gold and better odds for higher keys, never better item levels", () => {
    expect(keyGoldMult(2)).toBeCloseTo(1.1);
    expect(keyLootShift(2)).toBe(3);
    expect(keyLootShift(30)).toBe(45);
    const id = keyDungeons()[0]!.id;
    const found = stageById(id)!;
    const play = (key: number) => {
      const save = newSave();
      save.heroes.warrior = sixty();
      const run = stageRun("warrior", save.heroes.warrior, id, 7, true);
      run.kills = 300; run.elites = 3; run.bossDown = true; run.alive = true;
      return reward(save, "warrior", id, run, { won: true, stars: 2, timeLeft: 100 }, true, key);
    };
    const plain = play(0), keyed = play(10);
    expect(keyed.gold).toBeGreaterThan(plain.gold);
    expect(Math.max(...keyed.items.map((it) => it.ilvl))).toBeLessThanOrEqual(62 + 4 + 8 + 2 + 2);
    expect(found.stage.kind).toBe("dungeon");
  });
});
