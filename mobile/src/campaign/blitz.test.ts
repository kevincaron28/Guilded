import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));

import { HEROES, RING_R, RING_WARN, STEPS_PER_SECOND, SUB, choose, crowdAt, pull, pullHeal, pullNeed, pullReady, reroll, step, type RunState } from "../play/engine";
import { ZONES, ensureCampaignContent, stageById } from "./content";
import { ZONE_BOSS, ZONE_HIT, fuseOf, paidKills, tuneBlitz } from "./blitz";
import { judge, newHero, stageMods, stageRun } from "./progress";
import { BLITZ_LONG_PAY, grantRun, newAccount } from "./account";

ensureCampaignContent();
const run = (hero = "mage", stage = "brightvale-1", seed = 11, thin?: number): RunState => stageRun(hero as "mage", newHero(hero as "mage"), stage, seed, false, undefined, thin === undefined ? {} : { thin });
/** Walk in turning circles; takes the middle card and pulls whenever it can. */
function go(r: RunState, steps: number, act = true): RunState {
  for (let i = 0; i < steps && r.phase !== "done"; i++) {
    if (act && r.offers.length) choose(r, Math.min(1, r.offers.length - 1));
    if (act) pull(r);
    step(r, 1 + ((r.tick >> 5) & 15));
  }
  return r;
}

describe("one-minute fights", () => {
  it("starts every class in a crowd that is already on screen", () => {
    for (const h of HEROES) {
      const r = run(h.id);
      const seen = r.monsters.filter((m) => Math.abs(m.x - r.x) < 200 * SUB && Math.abs(m.y - r.y) < 420 * SUB).length;
      expect(seen, h.id).toBeGreaterThanOrEqual(45);
      expect(r.weapons[0]!.level).toBeGreaterThanOrEqual(2);
    }
  });

  it("paces hunts, holds and elites to a minute; a great foe a little longer; dungeons keep their length", () => {
    for (const z of ZONES) for (const s of z.stages) {
      if (s.kind === "raid") continue;
      const fuse = fuseOf(s);
      if (s.kind === "hunt" || s.kind === "hold" || s.kind === "elite") { expect(fuse, s.id).toBe(60); expect(s.length).toBeLessThanOrEqual(75); }
      if (s.kind === "hunt" || s.kind === "elite") expect(s.bossAt).toBe(42);
      if (s.kind === "zone") expect(s.length).toBeLessThanOrEqual(100);
      if (s.kind === "dungeon") expect(s.length).toBe(230);
    }
  });

  it("deals cards while the fight goes on, and a pick doesn't stop it", () => {
    const r = run("hunter");
    let at = 0;
    while (!r.offers.length && at++ < 900) step(r, 1 + ((r.tick >> 5) & 15));
    expect(r.phase).toBe("play");
    expect(r.offers).toHaveLength(3);
    const level = r.level, tick = r.tick, hp = r.hp;
    for (let i = 0; i < 20; i++) step(r, 0);
    expect(r.tick).toBe(tick + 20);
    expect(r.hp).toBeGreaterThanOrEqual(hp); // nothing hurts the hero while the cards are fresh
    expect(r.offers).toHaveLength(3);
    choose(r, 1);
    expect(r.phase).toBe("play");
    expect(r.offers).toHaveLength(0);
    expect(r.level).toBe(level);
    expect(() => choose(r, 0)).toThrow();
  });

  it("rerolls a hand without skipping a card", () => {
    const r = run("warlock");
    while (!r.offers.length) step(r, 1 + ((r.tick >> 5) & 15));
    r.rerollsLeft = 1;
    const cards = r.blitz!.cards, next = r.xpNext;
    reroll(r);
    expect(r.offers).toHaveLength(3);
    expect(r.blitz!.cards).toBe(cards);
    expect(r.xpNext).toBe(next);
    expect(() => reroll(r)).toThrow();
  });

  // with a power per class the first hand holds the class's own power, so the evolution comes one card sooner
  it.each<[boolean, boolean[]]>([[false, [false, false, false, true]], [true, [false, false, true]]])("offers the main spell evolved in time (class powers: %s)", (powers, hands) => {
    const r = stageRun("mage", newHero("mage"), "brightvale-1", 5, false, undefined, { powers });
    r.hp = r.maxHp = 100_000;
    const seen: boolean[] = [];
    for (let i = 0; i < 1800 && seen.length < hands.length && r.phase !== "done"; i++) {
      if (r.offers.length) { seen.push(r.offers.some((o) => o.kind === "weapon" && o.awake === true)); choose(r, Math.max(0, r.offers.findIndex((o) => o.kind === "weapon" && o.awake))); continue; }
      pull(r);
      step(r, 1 + ((r.tick >> 5) & 15));
    }
    expect(seen).toEqual(hands);
    expect(r.weapons[0]!.awake).toBe(true);
  });

  it("charges the PULL with kills, drags the crowd in and blows it up", () => {
    const r = run("rogue");
    expect(pull(r)).toBe(false);
    // the first one is ready with the very first kill
    expect(pullNeed(r)).toBe(1);
    r.blitz!.charge = pullNeed(r);
    expect(pullReady(r)).toBe(true);
    const before = r.kills, near = r.monsters.filter((m) => (m.x - r.x) ** 2 + (m.y - r.y) ** 2 < (250 * SUB) ** 2).length;
    expect(pull(r)).toBe(true);
    expect(pull(r)).toBe(false); // not twice
    for (let i = 0; i < 20; i++) step(r, 0);
    expect(r.blitz!.pulls).toBe(1);
    expect(r.kills - before).toBeGreaterThanOrEqual(Math.floor(near * 0.7));
    expect(r.blitz!.bigPull).toBe(r.blitz!.lastPull);
    expect(r.blitz!.charge).toBeLessThan(pullNeed(r));
  });

  it("opens the ground all around the hero mid-fight, warns first, and hands over a charged PULL", () => {
    const r = run("warrior", "brightvale-4", 9);
    r.hp = r.maxHp = 100_000;
    const at = r.mods!.blitz!.ring!.at[0]!;
    while (!r.blitz!.ringAt) go(r, 1);
    expect(r.tick).toBeGreaterThan(at);
    expect(r.bossSpawned).toBe(false);
    r.blitz!.charge = 0;
    const warned = r.tick;
    while (!r.blitz!.ring) go(r, 1);
    expect(r.tick - warned).toBeGreaterThanOrEqual(RING_WARN - 2);
    const far = r.monsters.map((m) => Math.hypot(m.x - r.blitz!.ringX, m.y - r.blitz!.ringY) / SUB).filter((d) => d > RING_R - 40 && d < RING_R + 40);
    expect(far.length).toBeGreaterThanOrEqual(25);
    expect(r.blitz!.charge).toBeGreaterThanOrEqual(pullNeed(r));
  });

  it("never lets one PULL take a boss", () => {
    const r = run("warrior");
    r.hp = r.maxHp = 100_000;
    while (!r.bossSpawned) go(r, 1);
    const boss = r.monsters.find((m) => m.boss)!;
    const hp = boss.hp = boss.maxHp;
    r.offers = []; r.blitz!.pullAt = 0; r.blitz!.pulls = 3; r.blitz!.charge = pullNeed(r);
    pull(r);
    boss.x = r.x + 50 * SUB; boss.y = r.y;
    for (let i = 0; i < 15; i++) step(r, 0);
    expect(boss.dead).toBe(false);
    expect(boss.hp).toBeGreaterThan(hp * 0.4);
  });

  it("asks a lighter crowd for less, so the setting costs nothing", () => {
    const full = run("mage", "brightvale-5", 3), light = run("mage", "brightvale-5", 3, 55);
    full.blitz!.pulls = light.blitz!.pulls = 1;
    expect(light.monsters.length).toBeLessThan(full.monsters.length * 0.65);
    expect(pullNeed(light)).toBe(Math.floor((pullNeed(full) * 55) / 100));
    expect(light.xpNext).toBeLessThan(full.xpNext);
    for (const t of [0, 300, 900, 1500]) expect(crowdAt(light.mods!.blitz!, t)).toBeLessThan(crowdAt(full.mods!.blitz!, t));
  });

  it("is the same fight for the same seed and never runs past its overtime", () => {
    for (const [hero, stage] of [["druid", "brightvale-4"], ["paladin", "gloamwood-5"], ["shaman", "mirefen-8"]] as const) {
      const a = go(run(hero, stage, 77), 4000), b = go(run(hero, stage, 77), 4000);
      expect([a.kills, a.hp, a.x, a.y, a.tick]).toEqual([b.kills, b.hp, b.x, b.y, b.tick]);
      expect(a.phase).toBe("done");
      expect(a.tick).toBeLessThanOrEqual(a.mods!.endAt);
    }
  });

  it("gives the third star for beating the boss before the minute is up", () => {
    const s = ZONES[0]!.stages[0]!, r = run("mage");
    Object.assign(r, { phase: "done", alive: true, bossDown: true, bossTick: 58 * STEPS_PER_SECOND, hp: r.maxHp });
    expect(judge(r, s)).toMatchObject({ won: true, stars: 3 });
    r.bossTick = 63 * STEPS_PER_SECOND;
    expect(judge(r, s).stars).toBe(2);
    r.hp = 1;
    expect(judge(r, s).stars).toBe(1);
  });

  it("pays a crowd fairly: a ninth of the kills counts, and two thirds of a longer fight's renown and embers", () => {
    expect(paidKills({ kills: 1000 })).toBe(1000);
    expect(paidKills({ kills: 1800, blitz: {} })).toBe(200);
    const stage = { id: "brightvale-4", level: 5, kind: "hunt" };
    const a = grantRun(newAccount(), { kills: 1800, elites: 0, blitz: {} }, stage, true, 0, "2026-12-10"), b = grantRun(newAccount(), { kills: 200, elites: 0 }, stage, true, 0, "2026-12-10");
    expect(Math.abs(a.renown - (b.renown * BLITZ_LONG_PAY) / 100)).toBeLessThan(2);
    expect(Math.abs(a.embers - (b.embers * BLITZ_LONG_PAY) / 100)).toBeLessThan(2);
  });

  it("climbs: the first fights are kind, each zone's dungeon hits hardest, and the late zones hit harder than the early ones", () => {
    const base = { ...stageMods("warrior", newHero("warrior"), stageById("brightvale-1")!.stage, false) };
    const hit = (zone: number, step: number) => tuneBlitz(base, "hunt", zone, step).foeDmg;
    for (let step = 1; step < 9; step++) expect(hit(0, step + 1)).toBeGreaterThan(hit(0, step));
    expect(hit(0, 1) * 1.6).toBeLessThan(hit(1, 1));
    for (let zone = 0; zone < ZONE_HIT.length; zone++) expect(hit(zone, 9)).toBeGreaterThan(hit(zone, 1));
    expect(Math.min(...ZONE_HIT.slice(5))).toBeGreaterThan(Math.max(...ZONE_HIT.slice(0, 5)));
    for (let zone = 1; zone < ZONE_BOSS.length; zone++) expect(ZONE_BOSS[zone]!).toBeGreaterThanOrEqual(ZONE_BOSS[zone - 1]!);
  });

  it("rewards a PULL kept until the horde is close: more Health, and the charge past the brim isn't lost", () => {
    expect(pullHeal(0)).toBeLessThan(pullHeal(30));
    expect(pullHeal(30)).toBeLessThan(pullHeal(60));
    expect(pullHeal(1000)).toBeLessThanOrEqual(25);
    const r = go(run("warrior", "harrowfields-3"), 60);
    r.offers = []; r.blitz!.pullAt = 0; r.blitz!.pulls = 2; r.blitz!.charge = pullNeed(r) + 30; r.phase = "play";
    expect(pull(r)).toBe(true);
    const from = r.blitz!.lastPull, pulled = r.blitz!.pulls;
    for (let i = 0; i < 16; i++) step(r, 0);
    expect(r.blitz!.pulls).toBe(pulled);
    expect(r.blitz!.lastPull === from && r.blitz!.pullAt > 0).toBe(false);
    expect(r.blitz!.charge).toBeGreaterThanOrEqual(30);
  });
});
