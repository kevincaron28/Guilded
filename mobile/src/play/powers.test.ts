import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { stageRun, newHero } from "../campaign/progress";
import { partyRun, DUNGEONS, type Seat } from "../coop/party";
import { allyPick } from "../coop/allies";
import { CARD_FRAMES, CARD_FRAMES_POWERS, CARD_SLOW, CardPace } from "../coop/cardPace";
import { ALL_WEAPONS, CLASS_SPELLS, ENDINGS, FEATS, HEROES, POWERS, STEPS_PER_SECOND, SUB, SURGE_KILLS, choose, featDef, isBear, offersFor, powerOf, powerValue, pull, step, stepParty, type HeroId, type RunState } from "./engine";
import { cardChanges, cardMs, featText } from "./cards";

/** A hero's fight on a middling stage with (or without) the class powers. */
const fight = (hero: HeroId, powers = true, stage = "harrowfields-2", seed = 77): RunState => stageRun(hero, { ...newHero(hero), level: 14 }, stage, seed, false, undefined, { powers });
/** Plays on, circling, nobody hurt, taking cards by `pick`, until `until` says so or the steps run out. */
function play(run: RunState, steps: number, pick: (run: RunState) => number, until?: (run: RunState) => boolean): RunState {
  for (let i = 0; i < steps && run.phase === "play"; i++) {
    if (run.offers.length) choose(run, pick(run));
    run.hp = run.maxHp;
    step(run, 1 + ((i >> 4) & 15));
    if (until?.(run)) break;
  }
  return run;
}
const own = (run: RunState) => { const i = run.offers.findIndex((o) => o.id === powerOf(run.hero).id); return i >= 0 ? i : 0; };
const heroes = HEROES.map((h) => h.id);
const art = readFileSync(resolve(__dirname, "art.ts"), "utf8");

describe("the class powers", () => {
  it("gives every class one power and one PULL ending of its own, in both languages, with a picture", () => {
    expect(POWERS.map((p) => p.hero).sort()).toEqual([...heroes].sort());
    expect(new Set(POWERS.map((p) => p.fx)).size).toBe(9);
    for (const id of heroes) {
      const p = powerOf(id), e = ENDINGS[id];
      for (const s of [p.name.en, p.name.fr, p.text.en, p.text.fr, e.name.en, e.name.fr, e.text.en, e.text.fr]) expect(s.length).toBeGreaterThan(3);
      expect(p.text.en).toContain("{n}"); expect(p.text.fr).toContain("{n}");
      expect(art).toMatch(new RegExp(`${p.id}: require\\("\\.\\./\\.\\./assets/play/icons/${p.id}\\.(png|webp)"\\)`));
      expect(featText(p.id, 1, "en", 0)).toContain(String(p.vals[0]));
      expect(CLASS_SPELLS[id][0]).toBe(HEROES.find((h) => h.id === id)!.weapon);
      expect(new Set(CLASS_SPELLS[id]).size).toBe(6);
    }
    for (const w of ALL_WEAPONS) expect(heroes.some((id) => CLASS_SPELLS[id].includes(w.id))).toBe(true);
    expect(FEATS.some((f) => POWERS.includes(f))).toBe(false); // the class cards of before are as they were
  });

  it("changes nothing in a run without them", () => {
    const run = fight("mage", false);
    expect(run.pow).toBeUndefined();
    play(run, 600, () => 0);
    expect(run.pow).toBeUndefined();
    expect(run.monsters.every((m) => m.curse === undefined && m.bind === undefined)).toBe(true);
    expect(cardMs(run)).toBe(2200);
  });

  it.each(heroes)("deals the %s its own power first, then a class card in every hand and only spells that suit it", (hero) => {
    const run = fight(hero);
    let hands = 0;
    play(run, 1500, (r) => {
      const feats = r.offers.filter((o) => o.kind === "feat");
      if (!hands) { expect(r.offers.every((o) => o.kind === "feat")).toBe(true); expect(r.offers[1]!.id).toBe(powerOf(hero).id); }
      if ([powerOf(hero).id, ...r.mods!.feats!].some((id) => (r.feats?.find((f) => f.id === id)?.level ?? 0) < 3)) expect(feats.length).toBeGreaterThan(0);
      for (const o of feats) { expect(featDef(o.id)!.hero).toBe(hero); expect(o.level).toBeGreaterThan(r.feats?.find((f) => f.id === o.id)?.level ?? 0); }
      for (const o of r.offers) if (o.kind === "weapon") expect(CLASS_SPELLS[hero]).toContain(o.id);
      hands++;
      return own(r);
    });
    expect(hands).toBeGreaterThan(2);
    expect(run.feats?.some((f) => f.id === powerOf(hero).id)).toBe(true);
    expect(cardMs(run)).toBe(3500);
  });

  it("does what each card says", () => {
    const at = (hero: HeroId, until: (r: RunState) => boolean, steps = 1200) => { let seen = false; play(fight(hero), steps, own, (r) => (seen = until(r))); return seen; };
    expect(at("warrior", (r) => r.effects.some((e) => e.k === "swing" && e.d === -2))).toBe(true);
    expect(at("paladin", (r) => r.tick < r.pow!.groundEnd)).toBe(true);
    expect(at("hunter", (r) => r.pow!.bite > 0)).toBe(true);
    expect(at("rogue", (r) => r.pow!.run === 120)).toBe(true);
    expect(at("priest", (r) => r.pow!.shield > 0)).toBe(true);
    expect(at("shaman", (r) => r.shots.some((s) => s.a?.k === "totem"))).toBe(true);
    expect(at("mage", (r) => r.pow!.stars.length > 0)).toBe(true);
    expect(at("warlock", (r) => r.monsters.filter((m) => (m.curse ?? 0) > r.tick).length > 5)).toBe(true);
  });

  it("ends each class's PULL its own way", () => {
    const pulled = (hero: HeroId) => {
      const run = play(fight(hero), 900, own, (r) => r.tick >= 110 && !!r.feats?.length);
      // an elite close by, to see what holds it
      const m = run.monsters.find((x) => !x.boss)!; m.elite = true; m.hp = m.maxHp = 1_000_000; m.x = run.x + 60 * SUB; m.y = run.y;
      run.blitz!.charge = 10_000; run.offers = [];
      expect(pull(run)).toBe(true);
      play(run, 40, own, (r) => !r.blitz!.pullAt);
      expect(run.effects.some((e) => e.k === "ending")).toBe(true);
      return { run, elite: m, p: run.pow! };
    };
    const warrior = pulled("warrior"); expect(warrior.elite.bind).toBe(1); expect(warrior.elite.frozen).toBeGreaterThan(warrior.run.tick);
    const mage = pulled("mage"); expect(mage.elite.bind).toBeUndefined(); expect(mage.elite.frozen).toBeGreaterThan(mage.run.tick);
    const druid = pulled("druid"); expect(druid.elite.bind).toBe(2); expect(isBear(druid.run)).toBe(true);
    const paladin = pulled("paladin"); expect(paladin.p.sunEnd - paladin.run.tick).toBeGreaterThan(4 * STEPS_PER_SECOND);
    expect(pulled("hunter").p.traps).toHaveLength(6);
    const rogue = pulled("rogue"); expect(rogue.p.smoke).toBeGreaterThan(rogue.run.tick + 50);
    const priest = pulled("priest"); expect(priest.p.shield).toBeGreaterThan(0);
    const shaman = pulled("shaman"); expect(shaman.elite.hp).toBeLessThan(shaman.elite.maxHp * 0.6); expect(shaman.run.effects.some((e) => e.k === "bolt")).toBe(true);
    expect(pulled("warlock").p.toll).toBeGreaterThan(0);
  });

  it("plays the same fight twice the same way", () => {
    for (const hero of heroes) { const a = play(fight(hero), 900, own), b = play(fight(hero), 900, own); expect(JSON.stringify(a)).toBe(JSON.stringify(b)); expect(JSON.stringify(a)).not.toMatch(/\d\.\d/); }
  });
});

describe("the class powers in a party", () => {
  const seats = (powers: (i: number) => boolean): Seat[] => (["druid", "priest", "hunter"] as HeroId[]).map((hero, i) => ({ name: `P${i}`, hero, save: { ...newHero(hero), level: 20 }, account: { hall: {}, renown: 0, held: true, ...(powers(i) ? { powers: true } : {}) } }));

  it("joins only when every seat's game knows them", () => {
    expect(partyRun(DUNGEONS[1]!.stage.id, seats((i) => i !== 1), 5).members.every((m) => m.pow === undefined && !m.mods?.powers)).toBe(true);
    expect(partyRun(DUNGEONS[1]!.stage.id, seats(() => true), 5).members.every((m) => m.pow && m.mods?.powers)).toBe(true);
  });

  it("brings the endings by kills, heals the partners, and keeps each hero's power their own", () => {
    const party = partyRun(DUNGEONS[1]!.stage.id, seats(() => true), 5);
    const [druid, priest, hunter] = party.members as [typeof party.members[0], typeof party.members[0], typeof party.members[0]];
    druid!.hp = 10; hunter!.hp = 10; priest!.pow!.kills = SURGE_KILLS;
    stepParty(party, []);
    expect(priest!.pow!.kills).toBeLessThan(SURGE_KILLS);
    expect(druid!.hp).toBeGreaterThan(20); expect(hunter!.hp).toBeGreaterThan(20);
    expect(new Set(party.members.map((m) => m.pow)).size).toBe(3);
    druid!.feats = [{ id: "great_bear", level: 1 }]; druid!.pow!.kills = SURGE_KILLS;
    stepParty(party, []);
    expect(druid!.pow!.bear).toBeGreaterThan(party.run.tick);
    expect(hunter!.pow!.bear).toBe(0);
  });

  it("offers an ally its class's power, and the ally takes it", () => {
    const offers = offersFor({ hero: "shaman", seed: 9, weapons: [{ id: "chain_spark", level: 1, cd: 0, awake: false }], passives: [], mods: { powers: true, feats: FEATS.filter((f) => f.hero === "shaman").map((f) => f.id) } }, 2, 0);
    expect(offers[1]!.id).toBe("totem_ring");
    expect(allyPick(offers, [{ id: "chain_spark" }])).toBe(1);
  });

  it("shows a party the numbers it plays with", () => {
    const wolf = powerOf("hunter");
    expect(powerValue(wolf, 1, true)).toBeLessThan(powerValue(wolf, 1, false));
    expect(cardChanges({ kind: "feat", id: wolf.id, level: 1 }, { weapons: [], passives: [] }, "en")[0]).toContain(String(powerValue(wolf, 1, true)));
    expect(featText("great_bear", 1, "fr", 0, true)).toContain(String(SURGE_KILLS));
  });
});

describe("what a phone shows of the powers", () => {
  it("keeps the slow motion beside AI allies as long as the cards are up", () => {
    const seats = (powers: boolean) => (["warrior", "priest", "mage"] as const).map((hero, i) => ({ name: `P${i}`, hero, save: { ...newHero(hero), level: 20 }, account: { hall: {}, renown: 0, ...(powers ? { powers: true } : {}) } }));
    for (const powers of [false, true]) {
      const p = partyRun(DUNGEONS[0]!.stage.id, seats(powers), 5), pace = new CardPace(p, true);
      p.members[0]!.level++; p.members[0]!.offers = [{ kind: "weapon", id: "whirl", level: 1 } as never];
      let held = 0;
      for (let i = 0; i < 160; i++) if (!pace.next(p, p.members.map(() => ({ stick: 0, pick: -1 })))) held++;
      expect(held).toBe(Math.floor(((powers ? CARD_FRAMES_POWERS : CARD_FRAMES) * (CARD_SLOW - 1)) / CARD_SLOW));
    }
  });
});
