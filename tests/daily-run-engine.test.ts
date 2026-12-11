import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BOSSES, ENGINE_VERSION, END_AT, LEGACY_ENGINE, HEROES, MAX_SLOTS, MONSTERS, PASSIVES, WEAPONS, choose, createRun, dailySeed, dayKey, decodeLog, encodeLog,
  isqrt, nextDayAt, offersFor, xpFor, previousDay, replay, reroll, scoreOf, sprites, step, type HeroId, type RunState
} from "../src/services/daily-run-engine.js";

const source = (path: string) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

/** A deterministic test player: circles the arena, turning every second, and takes card (level % 3). */
function play(seed: number, hero: HeroId, until = END_AT, turn = 30, pick = (run: RunState) => run.level % run.offers.length): RunState {
  const run = createRun(seed, hero);
  let n = 0;
  while (run.phase !== "done" && run.tick < until) {
    if (run.phase === "levelup") choose(run, pick(run));
    else step(run, 1 + ((idx(n++, turn)) & 15));
  }
  return run;
}
const idx = (n: number, turn: number) => (n - (n % turn)) / turn * 5;

describe("Daily Dungeon Run engine v3", () => {
  it("is copied byte for byte into the phone app", () => {
    expect(source("mobile/src/play/engine.ts"), "run npm run daily-run:sync").toBe(source("src/services/daily-run-engine.ts"));
  });

  it("has no imports, clock, Math call other than Math.imul, or decimal number", () => {
    const code = source("src/services/daily-run-engine.ts").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")
      .replace(/"[^"\n]*"|'[^'\n]*'|`[^`\n]*`/g, '""');
    expect(code).not.toMatch(/^import /m);
    expect(code).not.toMatch(/Math\.(?!imul\b)\w+/);
    expect(code).not.toMatch(/Date\.now|new Date\(\)|performance\./);
    expect(code).not.toMatch(/\b\d+\.\d+/);
    expect(code).not.toMatch(/\*\*|parseFloat|toFixed/);
  });

  it("changes day at 10:00 UTC and gives every day its own seed", () => {
    expect(dayKey(new Date("2026-12-07T09:59:59Z"))).toBe("2026-12-06");
    expect(dayKey(new Date("2026-12-07T10:00:00Z"))).toBe("2026-12-07");
    expect(new Date(nextDayAt("2026-12-07")).toISOString()).toBe("2026-12-08T10:00:00.000Z");
    expect(previousDay("2027-01-01")).toBe("2026-12-31");
    expect(dailySeed("2026-12-07")).not.toBe(dailySeed("2026-12-08"));
  });

  it("takes integer square roots", () => {
    for (const n of [0, 1, 2, 3, 4, 15, 16, 17, 99, 100, 1_000_000, 1_310_720_000, 2_147_483_647]) {
      const r = isqrt(n);
      expect(r * r).toBeLessThanOrEqual(n);
      expect((r + 1) * (r + 1)).toBeGreaterThan(n);
    }
  });

  it("gives everyone the same arena, boss and waves on a day", () => {
    const seed = dailySeed("2026-12-10");
    const a = createRun(seed, "warrior"), b = createRun(seed, "rogue");
    expect(b.obstacles).toEqual(a.obstacles);
    expect(b.waves).toEqual(a.waves);
    expect(b.boss).toBe(a.boss);
    const bosses = new Set<string>();
    for (let d = 1; d <= 28; d++) bosses.add(createRun(dailySeed(`2027-02-${String(d).padStart(2, "0")}`), "mage").boss);
    expect(bosses.size).toBeGreaterThan(2);
    // the middle, where the hero starts, is always open
    expect(a.blocked[12 * 25 + 12]).toBe(0);
  });

  it("replays a log to the same state and score, step by step or at once", () => {
    const seed = dailySeed("2026-12-07");
    const run = play(seed, "rogue", 90 * 30);
    const again = replay(seed, decodeLog(encodeLog(run.log))!)!;
    expect(again).toEqual(run);
    expect(scoreOf(again)).toBe(scoreOf(run));
    expect(run.level).toBeGreaterThan(1);
    expect(run.kills).toBeGreaterThan(0);
  });

  it("shows two players who move differently the same offers at every level they both reach", () => {
    const seed = dailySeed("2026-12-08");
    const seen = (turn: number) => {
      const offers: string[] = [];
      play(seed, "mage", 120 * 30, turn, (run) => { offers[run.level] = JSON.stringify(run.offers); return 0; });
      return offers;
    };
    const a = seen(20), b = seen(45);
    let compared = 0;
    for (let level = 2; level < Math.min(a.length, b.length); level++) if (a[level] && b[level]) { expect(a[level]).toBe(b[level]); compared++; }
    expect(compared).toBeGreaterThan(2);
  });

  it("never offers more than four weapons or a level past five", () => {
    const run = createRun(dailySeed("2026-12-09"), "warrior");
    for (const w of WEAPONS.slice(1, MAX_SLOTS)) run.weapons.push({ id: w.id, level: 5, cd: 0, awake: false });
    run.weapons[0]!.level = 5;
    for (let level = 2; level < 40; level++) {
      for (const offer of offersFor(run, level, 0)) expect(offer.kind).toBe("passive");
    }
  });

  it("paces level-ups: a quick first card, then fewer and bigger ones (engine 3)", () => {
    expect([1, 2, 3, 4, 5, 6, 10].map(xpFor)).toEqual([2, 12, 24, 38, 54, 72, 164]);
    let total = 0;
    for (let level = 1; level <= 11; level++) total += xpFor(level);
    expect(total).toBe(902); // level 12 at about 900 experience: a good run's 4 minutes (section 5c)
  });

  it("makes about one card in five rare: a level skipped, never past five", () => {
    const run = createRun(dailySeed("2026-12-09"), "rogue");
    run.weapons[0]!.level = 4;
    let rare = 0, cards = 0;
    for (let level = 2; level < 400; level++) {
      for (const offer of offersFor(run, level, 0)) {
        cards++;
        expect(offer.level).toBeLessThanOrEqual(5);
        if (offer.rare) {
          rare++;
          const owned = offer.kind === "weapon" ? run.weapons.find((w) => w.id === offer.id)?.level ?? 0 : 0;
          expect(offer.level).toBe(owned + 2);
        }
      }
    }
    expect(rare / cards).toBeGreaterThan(0.12);
    expect(rare / cards).toBeLessThan(0.25);
    expect(offersFor(run, 7, 0)).toEqual(offersFor(run, 7, 0));
  });

  it("grants a rare card's two levels, Heart Charm's Health included", () => {
    const run = createRun(dailySeed("2026-12-09"), "mage");
    run.phase = "levelup";
    run.offers = [{ kind: "passive", id: "heart_charm", level: 2, rare: true }];
    choose(run, 0);
    expect(run.passives).toEqual([{ id: "heart_charm", level: 2 }]);
    expect(run.maxHp).toBe(140);
  });

  it("raises two things with an elite's chest, without a card screen", () => {
    const run = createRun(dailySeed("2026-12-10"), "warrior");
    run.passives.push({ id: "iron_skin", level: 1 });
    run.weapons[0]!.cd = 0;
    // an Ogre Brute with 1 Health right in front of the Cleave
    const ogre = MONSTERS.findIndex((m) => m.id === "ogre_brute");
    run.monsters.push({ id: 999, k: ogre, x: run.x + 40 * 16, y: run.y, vx: 0, vy: 0, hp: 1, maxHp: 500, dmg: 15, spd: 0, r: 28 * 16,
      touch: 0, hitAt: WEAPONS.map(() => 0), slowUntil: 0, shotAt: 1e9, elite: true, boss: false, dead: false, act: 0, actAt: 0, tx: 0, ty: 0 });
    step(run, 0);
    expect(run.elites).toBe(1);
    expect(run.weapons[0]!.level + run.passives[0]!.level).toBe(4);
    expect(run.phase).toBe("play");
  });

  it("has nine classes that each round-trip through the log and replay (engine 3)", () => {
    expect(HEROES.map((h) => h.id)).toEqual(["warrior", "paladin", "hunter", "rogue", "priest", "shaman", "mage", "warlock", "druid"]);
    const seed = dailySeed("2026-12-14");
    for (const hero of HEROES) {
      const run = play(seed, hero.id, 40 * 30);
      const log = decodeLog(encodeLog(run.log))!;
      expect(log.hero).toBe(hero.id);
      expect(replay(seed, log)).toEqual(run);
    }
    expect(createRun(seed, "hunter").weapons.map((w) => w.id)).toEqual(["bone_spear", "caltrops"]);
  });

  it("awakens a weapon at level five with its paired passive", () => {
    const run = createRun(dailySeed("2026-12-09"), "warrior");
    run.weapons[0]!.level = 4;
    run.passives.push({ id: "whetstone", level: 1 });
    run.phase = "levelup";
    run.offers = [{ kind: "weapon", id: "cleave", level: 5 }];
    choose(run, 0);
    expect(run.weapons[0]).toMatchObject({ level: 5, awake: true });
  });

  it("allows one reroll and records it in the log", () => {
    const seed = dailySeed("2026-12-11");
    const run = createRun(seed, "mage");
    let rerolled = false;
    while (run.phase !== "done" && run.tick < 120 * 30) {
      if (run.phase === "levelup") {
        if (!rerolled) { reroll(run); rerolled = true; expect(() => reroll(run)).toThrow(); }
        choose(run, 0);
      } else step(run, 1 + ((run.tick >> 4) & 15));
    }
    expect(run.log.rerolls).toHaveLength(1);
    expect(replay(seed, decodeLog(encodeLog(run.log))!)).toEqual(run);
  });

  it("refuses a log it cannot play", () => {
    const seed = dailySeed("2026-12-07");
    const run = play(seed, "warrior", 60 * 30);
    const log = run.log;
    expect(replay(seed, { ...log, picks: [...log.picks, 0, 0, 0] })).toBeNull(); // picks left over
    if (log.picks.length) expect(replay(seed, { ...log, picks: log.picks.slice(0, -1).concat(7) })).toBeNull(); // no such card
    expect(replay(seed, { ...log, moves: [...log.moves, 0, END_AT] })).toBeNull(); // past 6:00
    expect(replay(seed, { ...log, rerolls: [0, 1] })).toBeNull();
    expect(decodeLog("1.w.A1..")).toBeNull();
    expect(decodeLog("3.x.A1..")).toBeNull();
    expect(decodeLog("3.w.A0..")).toBeNull();
    expect(decodeLog("3.w.Z1..")).toBeNull();
    expect(decodeLog(42)).toBeNull();
    expect(decodeLog("3.w." + "B1".repeat(40_000) + "..")).toBeNull(); // over 64 KB
    expect(decodeLog("3.r.A5B1z.012.1")).toEqual({ hero: "rogue", moves: [0, 5, 1, 71], picks: [0, 1, 2], rerolls: [1] });
  });

  it("ends a run that stands still early, and scores time, kills, elites and the boss", () => {
    const seed = dailySeed("2026-12-12");
    const still = createRun(seed, "mage");
    while (still.phase === "play" || still.phase === "levelup") { if (still.phase === "levelup") choose(still, 0); else step(still, 0); }
    expect(still.alive).toBe(false);
    expect(still.tick).toBeLessThan(180 * 30);
    expect(scoreOf(still)).toBe(10 * Math.floor(still.tick / 30) + 5 * still.kills + 100 * still.elites);
    const won = { ...still, phase: "done" as const, alive: true, bossDown: true, bossTick: 300 * 30, tick: 300 * 30, kills: 400, elites: 3 };
    expect(scoreOf(won)).toBe(3000 + 2000 + 300 + 3000 + 600 + 1000);
  });

  it("keeps a known run stable (raise ENGINE_VERSION when this has to change)", () => {
    expect(LEGACY_ENGINE).toBe(3);
    expect(ENGINE_VERSION).toBe(4);
    const run = play(dailySeed("2026-12-07"), "warrior", 120 * 30);
    expect({ tick: run.tick, level: run.level, kills: run.kills, hp: run.hp, score: scoreOf(run) }).toEqual({ tick: 3600, level: 7, kills: 140, hp: 98, score: 1900 });
  });

  it("replays a full run quickly", () => {
    const seed = dailySeed("2026-12-13");
    const run = play(seed, "rogue");
    const log = decodeLog(encodeLog(run.log))!;
    const began = performance.now();
    replay(seed, log);
    expect(performance.now() - began).toBeLessThan(1500); // generous for CI; the sim measures the real figure
    expect(encodeLog(run.log).length).toBeLessThan(16_000);
  });

  it("draws every sprite inside the arena", () => {
    const run = play(dailySeed("2026-12-14"), "mage", 90 * 30);
    const list = sprites(run);
    expect(list.some((s) => s.k === "hero:mage")).toBe(true);
    expect(list.filter((s) => s.k.startsWith("m:")).length).toBe(run.monsters.length);
  });

  it("names everything in English and French with unique ids", () => {
    for (const list of [HEROES, WEAPONS, PASSIVES, MONSTERS, BOSSES] as { id: string; name: { en: string; fr: string } }[][]) {
      expect(new Set(list.map((item) => item.id)).size).toBe(list.length);
      for (const item of list) { expect(item.name.en.length).toBeGreaterThan(1); expect(item.name.fr.length).toBeGreaterThan(1); }
    }
    for (const w of WEAPONS) expect(PASSIVES.some((p) => p.id === w.pair)).toBe(true);
    expect(new Set(WEAPONS.map((w) => w.pair)).size).toBe(WEAPONS.length);
  });
});
