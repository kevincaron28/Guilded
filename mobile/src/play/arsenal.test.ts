import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));

import {
  ALL_PASSIVES, ALL_WEAPONS, ARSENAL_PASSIVES, ARSENAL_WEAPONS, ENGINE_VERSION, HEROES, LEGACY_ENGINE, MAX_TOTEMS, MONSTERS, PASSIVES, PASSIVE_STEP, WEAPONS,
  choose, createDailyRun, createPartyRun, createRun, createStageRun, dailySeed, offersFor, passiveDef, step, stepParty, weaponDef, weaponStats,
  type PartyRun, type RunMods, type RunState, type SpawnEvent, type WeaponId
} from "./engine";
import { newHero, stageRun } from "../campaign/progress";
import { partyRun } from "../coop/party";
import { createEndlessRun } from "../game/endless";
import { createWeeklyRun } from "../game/weeklyCrypt";
import { cardChanges } from "./cards";
import { previewUnlocks } from "../game/unlocks";

const NEW_IDS = new Set<string>([...ARSENAL_WEAPONS.map((w) => w.id), ...ARSENAL_PASSIVES.map((p) => p.id)]);
const day = (n: number) => dailySeed(`2027-${String(1 + (n % 12)).padStart(2, "0")}-${String(1 + (n % 28)).padStart(2, "0")}-${n}`);

/** Plain stage mods (no bonuses, monsters at 100%), the arsenal on, no boss. */
const MODS: RunMods = { hp: 0, dmg: 0, haste: 0, crit: 0, armour: 0, regen: 0, speed: 0, area: 0, pickup: 0, foeHp: 100, foeDmg: 100, foeSpeed: 100,
  bossHp: 100, bossDmg: 100, bossAt: 1_000_000_000, endAt: 600 * 30, arsenal: true };
const rat = MONSTERS.findIndex((m) => m.id === "crypt_rat");
/** A ring of crypt rats around the hero every two seconds. */
const RATS: SpawnEvent[] = Array.from({ length: 40 }, (_, i) => ({ t: 10 + i * 60, m: rat, n: 14, g: 0, o: 0, p: "ring" as const }));
const testRun = (mods: Partial<RunMods> = {}, seed = 99): RunState => createStageRun(seed, "warrior", { arena: "crypt", boss: "ember_abbot", waves: RATS, mods: { ...MODS, ...mods } });

/** Step a run holding only `weapon`, never dying and never levelling, so the damage is that weapon's alone. */
function fight(weapon: WeaponId, awake: boolean, steps = 450, passives: RunState["passives"] = []): RunState {
  const run = testRun();
  run.weapons = [{ id: weapon, level: 5, cd: 0, awake }];
  run.passives = passives;
  for (let n = 0; n < steps && run.phase === "play"; n++) {
    run.hp = run.maxHp; run.xpNext = 1_000_000;
    step(run, n % 120 < 60 ? 0 : 1 + ((n >> 4) & 15));
  }
  return run;
}

// the arsenal opens on its day (game/unlocks.ts): these tests look at it open
beforeAll(() => previewUnlocks(true));
afterAll(() => previewUnlocks(false));

describe("Trash Pull 1.3's arsenal", () => {
  it("adds four weapons and two relics, named in English and French, without touching the crypt's lists", () => {
    expect(ARSENAL_WEAPONS).toHaveLength(4);
    expect(ARSENAL_PASSIVES).toHaveLength(2);
    expect(WEAPONS.map((w) => w.id)).toEqual(["cleave", "ember_bolt", "knives", "frost_orbit", "lantern", "chain_spark", "bone_spear", "caltrops"]);
    expect(PASSIVES).toHaveLength(8);
    expect(ALL_WEAPONS.slice(0, 8)).toEqual(WEAPONS); // the crypt's weapon indices never move
    for (const item of [...ARSENAL_WEAPONS, ...ARSENAL_PASSIVES]) {
      expect(item.name.en.length).toBeGreaterThan(2); expect(item.name.fr.length).toBeGreaterThan(2);
      expect(item.text.en.length).toBeGreaterThan(5); expect(item.text.fr.length).toBeGreaterThan(5);
    }
    for (const w of ARSENAL_WEAPONS) {
      expect(w.awakened.en.length).toBeGreaterThan(2); expect(w.awakened.fr.length).toBeGreaterThan(2);
      expect(ALL_PASSIVES.some((p) => p.id === w.pair)).toBe(true);
      expect(weaponDef(w.id)).toBe(w);
    }
    // each new relic wakes at least one new weapon
    for (const p of ARSENAL_PASSIVES) { expect(ARSENAL_WEAPONS.some((w) => w.pair === p.id)).toBe(true); expect(passiveDef(p.id)).toBe(p); expect(PASSIVE_STEP[p.id]).toBeGreaterThan(0); }
    expect(new Set(ALL_WEAPONS.map((w) => w.id)).size).toBe(12);
  });

  it("has numbers for every level that grow, and stronger awakened numbers", () => {
    for (const w of ARSENAL_WEAPONS) {
      const levels = [1, 2, 3, 4, 5].map((l) => weaponStats(w.id, l, false));
      for (let l = 1; l < 5; l++) { expect(levels[l]!.dmg).toBeGreaterThan(levels[l - 1]!.dmg); expect(levels[l]!.cd).toBeLessThanOrEqual(levels[l - 1]!.cd); }
      const awake = weaponStats(w.id, 5, true);
      expect(awake.dmg).toBeGreaterThan(levels[4]!.dmg);
      expect(awake.cd).toBeLessThanOrEqual(levels[4]!.cd);
    }
  });

  it("never reaches the daily crypt's cards (engines 3 and 4), over many days, levels and rerolls", () => {
    for (let n = 0; n < 120; n++) {
      for (const run of [createRun(day(n), "mage"), createDailyRun(day(n), "rogue", LEGACY_ENGINE), createDailyRun(day(n), "hunter", ENGINE_VERSION)]) {
        expect(run.mods?.arsenal).toBeUndefined();
        for (let level = 2; level < 26; level++) for (const r of [0, 1]) for (const o of offersFor(run, level, r)) expect(NEW_IDS.has(o.id)).toBe(false);
      }
    }
  });

  it("never shows up in a played daily crypt", () => {
    for (let n = 0; n < 6; n++) {
      const run = createDailyRun(day(n), "warrior", ENGINE_VERSION);
      for (let s = 0; run.phase !== "done" && s < 2400; s++) {
        if (run.phase === "levelup") { for (const o of run.offers) expect(NEW_IDS.has(o.id)).toBe(false); choose(run, s % run.offers.length); }
        else step(run, 1 + ((s >> 5) & 15));
      }
      expect([...run.weapons, ...run.passives].some((x) => NEW_IDS.has(x.id))).toBe(false);
      expect(run.dealt).toHaveLength(8);
    }
  });

  it("joins a campaign stage's cards (the first sixteen cards keep their places)", () => {
    const run = stageRun("mage", { ...newHero("mage"), level: 20 }, "frosthollow-1", 4242);
    expect(run.mods?.arsenal).toBe(true);
    expect(run.dealt).toHaveLength(ALL_WEAPONS.length);
    const seen = new Set<string>();
    for (let level = 2; level < 60; level++) for (const o of offersFor(run, level, 0)) if (NEW_IDS.has(o.id)) seen.add(o.id);
    expect(seen.size).toBeGreaterThan(0);
    // each class sees its own share of the new cards; together the nine classes see every one, and so does one class without powers
    const all = new Set<string>(), alone = new Set<string>();
    for (const h of HEROES) { const r = stageRun(h.id, { ...newHero(h.id), level: 20 }, "frosthollow-1", 4242); for (let level = 2; level < 60; level++) for (const o of offersFor(r, level, 0)) if (NEW_IDS.has(o.id)) all.add(o.id); }
    expect(all.size).toBe(NEW_IDS.size);
    const classic = stageRun("mage", { ...newHero("mage"), level: 20 }, "frosthollow-1", 4242, false, undefined, { powers: false });
    for (let level = 2; level < 60; level++) for (const o of offersFor(classic, level, 0)) if (NEW_IDS.has(o.id)) alone.add(o.id);
    expect(alone.size).toBe(NEW_IDS.size);
    // the same stage without the arsenal never offers them
    const plain = { ...run, mods: { ...run.mods!, arsenal: false } };
    for (let level = 2; level < 60; level++) for (const o of offersFor(plain, level, 0)) expect(NEW_IDS.has(o.id)).toBe(false);
  });

  it("is on in co-op, raids and the Endless Horde; the weekly crypt stays the daily rush", () => {
    const seats = (["warrior", "mage", "priest"] as const).map((hero, i) => ({ name: `P${i}`, hero, save: { ...newHero(hero), level: 30 }, account: { hall: {}, renown: 0, arsenal: true } }));
    const party = partyRun("frosthollow-9", seats, 7);
    for (const m of party.members) { expect(m.mods?.arsenal).toBe(true); expect(m.dealt).toHaveLength(ALL_WEAPONS.length); }
    expect(createEndlessRun("rogue", { ...newHero("rogue"), level: 25 }, 11).mods?.arsenal).toBe(true);
    // the weekly crypt is resumed from its log as the daily rush (practice save), so it keeps the crypt's cards
    expect(createWeeklyRun("2027-01-11", "mage").mods?.arsenal).toBeUndefined();
  });

  it("deals damage with each new weapon, plain and awakened", () => {
    for (const w of ARSENAL_WEAPONS) for (const awake of [false, true]) {
      const run = fight(w.id, awake);
      const i = ALL_WEAPONS.findIndex((d) => d.id === w.id);
      expect(run.dealt[i], `${w.id}${awake ? " awakened" : ""}`).toBeGreaterThan(0);
      expect(run.dealt.reduce((n, d, j) => (j === i ? n : n + d), 0)).toBe(0);
      expect(run.kills).toBeGreaterThan(0);
    }
  });

  it("brings the Rime Glaive back to the hero", () => {
    const run = testRun();
    run.weapons = [{ id: "rime_glaive", level: 1, cd: 0, awake: false }];
    let back = false;
    for (let n = 0; n < 200 && !back; n++) {
      run.hp = run.maxHp; run.xpNext = 1_000_000;
      step(run, 0);
      for (const s of run.shots) if (s.a?.k === "glaive" && s.age > s.a.turn + 2) {
        const before = (s.x - run.x) ** 2 + (s.y - run.y) ** 2, next = (s.x + s.vx - run.x) ** 2 + (s.y + s.vy - run.y) ** 2;
        if (next < before) back = true;
      }
    }
    expect(back).toBe(true);
  });

  it("slows with the Frost Nova, and freezes with Absolute Zero (not the boss)", () => {
    // tough rats (ten times the Health), so the slowed and the frozen live to show it
    const slow = testRun({ foeHp: 1000 });
    slow.weapons = [{ id: "frost_nova", level: 1, cd: 0, awake: false }];
    let rings = 0, slowed = 0;
    for (let n = 0; n < 300; n++) {
      slow.hp = slow.maxHp; slow.xpNext = 1_000_000;
      step(slow, 0);
      rings += slow.effects.filter((e) => e.k === "frost" && e.ttl === 13).length;
      slowed += slow.monsters.filter((m) => m.slowUntil > slow.tick && !m.frozen).length;
    }
    expect(rings).toBeGreaterThan(1);
    expect(slowed).toBeGreaterThan(0);
    const cold = testRun({ foeHp: 1000 });
    cold.weapons = [{ id: "frost_nova", level: 5, cd: 0, awake: true }];
    let frozen = 0;
    for (let n = 0; n < 200; n++) {
      cold.hp = cold.maxHp; cold.xpNext = 1_000_000;
      step(cold, 0);
      for (const m of cold.monsters) if (m.frozen !== undefined && m.frozen > cold.tick) { frozen++; expect(m.vx === 0 && m.vy === 0).toBe(true); expect(m.boss).toBe(false); }
    }
    expect(frozen).toBeGreaterThan(0);
  });

  it("keeps at most three Storm Totems standing, each zapping on its own", () => {
    const run = testRun();
    run.weapons = [{ id: "storm_totem", level: 5, cd: 0, awake: true }];
    run.mods = { ...run.mods!, haste: 60 };
    let zaps = 0;
    for (let n = 0; n < 900; n++) {
      run.hp = run.maxHp; run.xpNext = 1_000_000;
      step(run, 1 + ((n >> 6) & 15));
      expect(run.shots.filter((s) => s.a?.k === "totem").length).toBeLessThanOrEqual(MAX_TOTEMS);
      zaps += run.effects.filter((e) => e.k === "zap" && e.ttl === 5).length;
    }
    expect(zaps).toBeGreaterThan(10);
  });

  it("sends the Hunting Spirits after monsters that are not straight ahead", () => {
    const run = fight("hunting_spirits", false, 300);
    expect(run.dealt[ALL_WEAPONS.findIndex((d) => d.id === "hunting_spirits")]).toBeGreaterThan(0);
    // a spirit's heading changes as it hunts
    const r2 = testRun();
    r2.weapons = [{ id: "hunting_spirits", level: 3, cd: 0, awake: false }];
    let turned = false;
    const first = new Map<object, number>();
    for (let n = 0; n < 240 && !turned; n++) {
      r2.hp = r2.maxHp; r2.xpNext = 1_000_000;
      step(r2, 0);
      for (const s of r2.shots) if (s.a?.k === "spirit") { if (!first.has(s)) first.set(s, s.a.dir); else if (first.get(s) !== s.a.dir) turned = true; }
    }
    expect(turned).toBe(true);
  });

  it("gives the Rime Sigil more damage on slowed monsters, and the Spirit Bell longer missiles", () => {
    // one Frost Nova on a still Ogre Brute: 33 damage, and 60% more with a level 5 sigil (the nova slows it before it hits)
    const novaOnOgre = (passives: RunState["passives"]) => {
      const run = createStageRun(3, "warrior", { arena: "crypt", boss: "ember_abbot", waves: [], mods: MODS });
      run.weapons = [{ id: "frost_nova", level: 5, cd: 0, awake: false }];
      run.passives = passives;
      const ogre = MONSTERS.findIndex((m) => m.id === "ogre_brute");
      run.monsters.push({ id: 999, k: ogre, x: run.x + 40 * 16, y: run.y, vx: 0, vy: 0, hp: 5000, maxHp: 5000, dmg: 0, spd: 0, r: 28 * 16,
        touch: 1e9, hitAt: WEAPONS.map(() => 0), slowUntil: 0, shotAt: 1e9, elite: true, boss: false, dead: false, act: 0, actAt: 0, tx: 0, ty: 0 });
      step(run, 0);
      return run.dealt[ALL_WEAPONS.findIndex((d) => d.id === "frost_nova")];
    };
    expect(novaOnOgre([])).toBe(33);
    expect(novaOnOgre([{ id: "frost_sigil", level: 5 }])).toBe(33 + Math.floor((33 * 60) / 100));
    const run = testRun();
    run.weapons = [{ id: "rime_glaive", level: 1, cd: 0, awake: false }];
    run.passives = [{ id: "spirit_bell", level: 2 }];
    for (let n = 0; n < 40; n++) { run.hp = run.maxHp; step(run, 0); }
    const glaive = run.shots.find((s) => s.a?.k === "glaive");
    expect(glaive?.life).toBe(Math.floor((weaponStats("rime_glaive", 1, false).life * 130) / 100));
    expect(glaive?.a?.turn).toBe(Math.floor(glaive!.life / 3));
  });

  it("awakens a new weapon at level five with its paired relic", () => {
    const run = testRun();
    run.weapons = [{ id: "frost_nova", level: 4, cd: 0, awake: false }];
    run.passives = [{ id: "frost_sigil", level: 1 }];
    run.phase = "levelup";
    run.offers = [{ kind: "weapon", id: "frost_nova", level: 5 }];
    choose(run, 0);
    expect(run.weapons[0]).toMatchObject({ level: 5, awake: true });
  });

  it("shows the new relics' numbers on their cards", () => {
    const held = { weapons: [], passives: [{ id: "frost_sigil", level: 1 }] };
    expect(cardChanges({ kind: "passive", id: "frost_sigil", level: 2 }, held, "en")).toEqual(["+12% → +24% damage to slowed monsters"]);
    expect(cardChanges({ kind: "passive", id: "spirit_bell", level: 1 }, held, "fr")).toEqual(["+15 % de durée"]);
  });

  it("steps a party with the arsenal in lockstep", () => {
    const party = createPartyRun(5, { arena: "crypt", boss: "ember_abbot", waves: RATS, mods: MODS }, [{ name: "a", hero: "mage", mods: MODS }, { name: "b", hero: "warrior", mods: MODS }]);
    party.members[0]!.weapons = [{ id: "storm_totem", level: 5, cd: 0, awake: true }];
    party.members[1]!.weapons = [{ id: "rime_glaive", level: 5, cd: 0, awake: true }];
    for (let n = 0; n < 300 && party.run.phase !== "done"; n++) {
      for (const m of party.members) { m.hp = m.maxHp; m.xpNext = 1_000_000; }
      stepPartyOnce(party, n);
    }
    expect(party.members[0]!.dealt[ALL_WEAPONS.findIndex((d) => d.id === "storm_totem")]).toBeGreaterThan(0);
    expect(party.members[1]!.dealt[ALL_WEAPONS.findIndex((d) => d.id === "rime_glaive")]).toBeGreaterThan(0);
  });
});

function stepPartyOnce(party: PartyRun, n: number): void { stepParty(party, party.members.map((_, i) => ({ stick: (n >> 5) % 2 ? 1 + i * 4 : 0, pick: -1 }))); }
