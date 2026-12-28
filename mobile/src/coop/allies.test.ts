import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { variant: "game" } } } }));

import { HEROES, SUB, stepParty, viewAs, type HeroId, type PartyInput, type PartyRun } from "../play/engine";
import { newHero } from "../campaign/progress";
import { DUNGEONS, RAID_BOSSES, partyRun, type Seat } from "./party";
import { ALLY_PARTY, allyHeroes, allyInput, allyPick, allySeats, stickToward } from "./allies";

const roleOf = (id: string) => HEROES.find((h) => h.id === id)!.role;

describe("Trash Pull AI allies", () => {
  it("fills the roles the party lacks, never the same class twice", () => {
    expect(allyHeroes("warrior", 3).map(roleOf)).toEqual(["healer", "damage"]);
    expect(allyHeroes("priest", 3).map(roleOf)).toEqual(["tank", "damage"]);
    expect(allyHeroes("mage", 3).map(roleOf)).toEqual(["tank", "healer"]);
    const five = allyHeroes("mage", 5);
    expect(five).toHaveLength(4);
    expect(new Set([...five, "mage"]).size).toBe(5);
  });

  it("gives allies my level and gear on their own class", () => {
    const me: Seat = { name: "Me", hero: "warrior", save: { ...newHero("warrior"), level: 12 } };
    const party = allySeats(me, 3, (h) => `Ally ${h}`);
    expect(party.map((s) => s.hero)).toEqual(["warrior", "priest", "hunter"]);
    expect(party[1]!.save.level).toBe(12);
    expect(party[1]!.save).not.toBe(me.save);
  });

  it("turns a direction into one of 16 sticks", () => {
    expect(stickToward(0, 0)).toBe(0);
    const sticks = new Set<number>();
    for (let a = 0; a < 64; a++) sticks.add(stickToward(Math.round(Math.cos((a / 64) * 2 * Math.PI) * 1000), Math.round(Math.sin((a / 64) * 2 * Math.PI) * 1000)));
    expect([...sticks].every((s) => s >= 1 && s <= 16)).toBe(true);
    expect(sticks.size).toBe(16);
  });

  it("takes a rare card, then one for a weapon it holds", () => {
    expect(allyPick([], [])).toBe(-1);
    expect(allyPick([{ kind: "passive", id: "whetstone", level: 1 }, { kind: "weapon", id: "knives", level: 2, rare: true }], [])).toBe(1);
    expect(allyPick([{ kind: "weapon", id: "ember_bolt", level: 1 }, { kind: "weapon", id: "cleave", level: 2 }], [{ id: "cleave" }])).toBe(1);
  });

  it("plays a whole dungeon to the end beside a player who stands still", () => {
    const me: Seat = { name: "Me", hero: "warrior", save: { ...newHero("warrior"), level: 12 } };
    const seats = allySeats(me, 3, (h) => h);
    const party = partyRun(DUNGEONS[0]!.stage.id, seats, 12345);
    const start = party.members.map((m) => [m.x, m.y]);
    let moved = false;
    for (let n = 0; n < 30 * 60 * 8 && party.run.phase !== "done"; n++) {
      const inputs: PartyInput[] = party.members.map((m, i) => (i === 0 ? { stick: 0, pick: m.offers.length ? 0 : -1 } : allyInput(party, i)));
      stepParty(party, inputs);
      if (!moved) moved = party.members.slice(1).some((m, k) => m.x !== start[k + 1]![0] || m.y !== start[k + 1]![1]);
    }
    expect(moved).toBe(true);
    expect(party.run.phase).toBe("done");
    viewAs(party, 0);
    // allies take their cards
    expect(party.members.slice(1).every((m) => m.picks > 0)).toBe(true);
  });

  // Kevin, 27 December 2026: two allies followed the same path, one on top of the other (they did 78% of the time)
  const walk = (hero: HeroId, fight: { id: string; level: number }, size: number, leader: (t: number, p: PartyRun) => number) => {
    const me: Seat = { name: "Me", hero, save: { ...newHero(hero), level: fight.level } };
    const p = partyRun(fight.id, allySeats(me, size, (h) => h), 77);
    const out = { pairs: 0, onTop: 0, same: 0, far: 0, seen: 0 };
    for (let t = 0; t < 30 * 90 && p.run.phase !== "done"; t++) {
      const inputs = p.members.map((m, i): PartyInput => (i === 0 ? { stick: leader(t, p), pick: m.offers.length ? 0 : -1 } : allyInput(p, i)));
      stepParty(p, inputs);
      // an ally who falls is raised on the spot, so every pair is looked at the whole way
      for (const m of p.members) { m.hp = m.maxHp; m.alive = true; }
      if (t < 30) continue;
      p.members.forEach((a, i) => p.members.forEach((b, j) => {
        if (!i || j <= i) return;
        out.pairs++;
        if (Math.hypot(a.x - b.x, a.y - b.y) < 24 * SUB) out.onTop++;
        if (inputs[i]!.stick && inputs[i]!.stick === inputs[j]!.stick) out.same++;
      }));
      for (const m of p.members.slice(1)) { out.seen++; if (Math.hypot(m.x - p.members[0]!.x, m.y - p.members[0]!.y) > 450 * SUB) out.far++; }
    }
    return out;
  };
  const circling = (t: number) => ((t >> 4) % 16) + 1;
  it.each(HEROES.map((h) => h.id))("beside a %s, no two allies stand on each other or walk as one", (hero) => {
    for (const [fight, size] of [[DUNGEONS[1]!.stage, ALLY_PARTY.dungeon], [RAID_BOSSES[0]!.stage, ALLY_PARTY.raid]] as const) for (const leader of [circling, () => 0]) {
      const seen = walk(hero, fight, size, leader);
      expect(seen.pairs).toBeGreaterThan(1000);
      expect(seen.onTop / seen.pairs).toBeLessThan(0.03);
      expect(seen.same / seen.pairs).toBeLessThan(0.4);
      expect(seen.far / seen.seen).toBeLessThan(0.2);
    }
  });

  it("sends one ally, the nearest, to a fallen hero", () => {
    const me: Seat = { name: "Me", hero: "mage", save: { ...newHero("mage"), level: 12 } };
    const p = partyRun(DUNGEONS[0]!.stage.id, allySeats(me, 5, (h) => h), 3), down = p.members[0]!;
    down.alive = false; down.hp = 0;
    p.members.slice(1).forEach((m, k) => { m.x = down.x + (k + 2) * 60 * SUB; m.y = down.y; });
    for (let t = 0; t < 30 * 6 && !down.alive; t++) { p.run.monsters = []; p.run.hazards = []; stepParty(p, p.members.map((_m, i) => (i ? allyInput(p, i) : undefined))); }
    expect(down.alive).toBe(true);
    expect(p.members.slice(1).filter((m) => Math.hypot(m.x - down.x, m.y - down.y) < 45 * SUB).length).toBeLessThanOrEqual(2);
  });

  it("walks into the circle of a breath that burns everything else", () => {
    const me: Seat = { name: "Me", hero: "mage", save: { ...newHero("mage"), level: 12 } };
    const p = partyRun(DUNGEONS[0]!.stage.id, allySeats(me, 3, (h) => h), 3), at = { x: p.members[0]!.x + 150 * SUB, y: p.members[0]!.y };
    p.run.hazards = [{ k: "breath", x: at.x, y: at.y, vx: 0, vy: 0, r: 70 * SUB, dmg: 1, life: 200, slow: 0, delay: 200 }];
    for (let t = 0; t < 90; t++) { p.run.monsters = []; stepParty(p, p.members.map((_m, i) => (i ? allyInput(p, i) : undefined))); }
    for (const m of p.members.slice(1)) expect(Math.hypot(m.x - at.x, m.y - at.y)).toBeLessThan(70 * SUB);
  });
});
