import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { variant: "game" } } } }));

import { ARENA, BOSSES, SUB, choose, step, stepParty, type Monster, type PartyInput, type PartyRun, type RunState } from "../play/engine";
import { CAMPAIGN_BOSSES, LOOKS, RAIDS } from "../campaign/content";
import { newHero, stageRun } from "../campaign/progress";
import { ALLY_PARTY, allyInput, allySeats } from "./allies";
import { RAID_BOSSES, partyRun, type Seat } from "./party";

const COURT = ["sunkencourt-1", "sunkencourt-2", "sunkencourt-3", "sunkencourt-4"];
const five = (level = 60): Seat[] => (["warrior", "priest", "mage", "hunter", "rogue"] as const)
  .map((hero, i) => ({ name: `P${i + 1}`, hero, save: { ...newHero(hero), level } }));
const still = (p: PartyRun): PartyInput[] => p.members.map(() => ({ stick: 0, pick: -1 }));
const bossOf = (run: RunState): Monster | undefined => run.monsters.find((m) => m.boss);
const MID = ARENA >> 1;

/** Keep only the boss (and its ward crystals), pin it to the arena's middle at this share of its Health. */
function hold(run: RunState, share: number): Monster | undefined {
  run.monsters = run.monsters.filter((m) => m.boss || m.ward);
  const b = bossOf(run);
  if (b) { b.x = MID; b.y = MID; b.vx = 0; b.vy = 0; b.hp = Math.floor(b.maxHp * share); if (b.act === 4) { b.act = 0; b.actAt = run.tick + 1; } }
  return b;
}
/** The boss stops attacking (so only what is already on the ground can hurt). */
const freeze = (b: Monster, tick: number) => { b.act = 0; b.actAt = tick + 99_999; };

function soloStep(run: RunState): void { if (run.phase === "levelup") choose(run, 0); else step(run, 0); }

/** Step a solo run, everyone at full Health and no trash, until `seen` is true (the boss held at `share` of its Health). */
function soloUntil(run: RunState, share: number, seen: (run: RunState) => boolean): Monster {
  for (let t = 0; t < 30 * 200; t++) {
    run.hp = run.maxHp;
    run.x = MID; run.y = MID + 160 * SUB;
    hold(run, share);
    soloStep(run);
    if (bossOf(run) && seen(run)) return bossOf(run)!;
  }
  throw new Error("The move never came.");
}
function partyUntil(p: PartyRun, share: number, seen: (run: RunState) => boolean, place?: (p: PartyRun) => void): Monster {
  for (let t = 0; t < 30 * 200; t++) {
    for (const m of p.members) { m.hp = m.maxHp; m.alive = true; }
    place?.(p);
    hold(p.run, share);
    stepParty(p, still(p));
    if (bossOf(p.run) && seen(p.run)) return bossOf(p.run)!;
  }
  throw new Error("The move never came.");
}

const undertowCast = (run: RunState) => run.effects.some((e) => e.k === "safe" && e.d === 2 && e.ttl >= 74);
const riftCast = (run: RunState) => run.effects.some((e) => e.k === "warn" && e.d === 2 && e.ttl >= 49);
const riftMarks = (run: RunState) => run.effects.filter((e) => e.k === "warn" && e.d === 2);

describe("The Sunken Court (Trash Pull 1.4)", () => {
  it("is the fourth raid: four level 60 bosses in their drowned palace, a step above the Hollow Crown", () => {
    expect(RAIDS.map((r) => r.id)).toEqual(["searingdepths", "obsidraroost", "hollowcrown", "sunkencourt"]);
    const court = RAIDS[3]!, crown = RAIDS[2]!;
    expect(court.arena).toBe("sunken_court");
    expect(court.stages.map((s) => s.id)).toEqual(COURT);
    const def = (id: string) => CAMPAIGN_BOSSES.find((b) => b.id === id)!;
    const top = (z: typeof court, k: "hp" | "dmg") => Math.max(...z.stages.map((s) => def(s.boss!)[k]));
    const low = (z: typeof court, k: "hp" | "dmg") => Math.min(...z.stages.map((s) => def(s.boss!)[k]));
    expect(low(court, "hp")).toBeGreaterThan(top(crown, "hp") * 0.75);
    expect(top(court, "hp")).toBeGreaterThan(top(crown, "hp"));
    expect(low(court, "dmg")).toBeGreaterThanOrEqual(top(crown, "dmg"));
    for (const s of court.stages) {
      expect(s.kind).toBe("raid");
      expect(s.level).toBe(60);
      expect(s.name.en && s.name.fr && s.story.en && s.story.fr).toBeTruthy();
      expect(LOOKS[s.boss!]).toBeDefined();
      const b = def(s.boss!);
      expect(b.phases).toHaveLength(3);
      expect(b.name.en && b.name.fr).toBeTruthy();
    }
    // the two new moves belong to these four alone
    const uses = (id: string) => CAMPAIGN_BOSSES.filter((b) => [...b.attacks, ...(b.phases ?? []).flat()].includes(id as never)).map((b) => b.id).sort();
    const court4 = court.stages.map((s) => s.boss!);
    for (const move of ["undertow", "rift"]) for (const id of uses(move)) expect(court4).toContain(id);
    expect(uses("undertow").length).toBeGreaterThanOrEqual(2);
    expect(uses("rift").length).toBeGreaterThanOrEqual(2);
    const daily = BOSSES.filter((b) => !b.zone);
    for (const b of daily) expect([...b.attacks, ...(b.phases ?? []).flat()].some((a) => a === "undertow" || a === "rift")).toBe(false);
  });

  it("builds a party run for each of its bosses", () => {
    expect(RAID_BOSSES.filter((b) => b.zone.id === "sunkencourt")).toHaveLength(4);
    for (const id of COURT) {
      const p = partyRun(id, five(), 404);
      expect(p.members).toHaveLength(5);
      expect(p.run.boss).toBe(RAIDS[3]!.stages[COURT.indexOf(id)]!.boss);
      expect(p.run.arena).toBe("sunken_court");
    }
  });

  it("can be played solo, headless, until the boss dies or the hero falls", () => {
    const run = stageRun("warrior", { ...newHero("warrior"), level: 60 }, "sunkencourt-1", 9);
    for (let t = 0; t < 30 * 60 * 12 && run.phase !== "done"; t++) {
      if (run.phase === "levelup") choose(run, 0);
      else step(run, ((t >> 6) % 16) + 1);
    }
    expect(run.phase).toBe("done");
    expect(run.bossSpawned).toBe(true);
    // a raid is made for five: alone, the boss wins or the clock runs out
    expect(run.bossDown || !run.alive || run.tick >= RAIDS[3]!.stages[0]!.length * 30).toBe(true);
  });

  it("can be played by a party of AI allies until the boss dies or the party falls", () => {
    const me: Seat = { name: "Me", hero: "warrior", save: { ...newHero("warrior"), level: 60 } };
    const seats = allySeats(me, ALLY_PARTY.raid, (h) => h);
    const p = partyRun("sunkencourt-4", seats, 31337);
    for (let n = 0; n < 30 * 60 * 12 && p.run.phase !== "done"; n++) {
      stepParty(p, p.members.map((m, i): PartyInput => (i === 0 ? { stick: 0, pick: m.offers.length ? 0 : -1 } : allyInput(p, i))));
    }
    expect(p.run.phase).toBe("done");
    expect(p.run.bossSpawned).toBe(true);
    expect(p.run.bossDown || p.members.every((m) => !m.alive) || p.run.tick >= RAIDS[3]!.stages[3]!.length * 30).toBe(true);
    // the boss was hurt along the way
    expect(p.run.bossDown || bossOf(p.run)!.hp < bossOf(p.run)!.maxHp).toBe(true);
  });

  it("undertow (solo): a ring of water closes in with one gap, and hurts a hero who stays in its path", () => {
    // Queen Velassa's middle third: shield, undertow, rift
    const run = stageRun("warrior", { ...newHero("warrior"), level: 60 }, "sunkencourt-4", 5);
    const b = soloUntil(run, 0.5, undertowCast);
    const gap = run.effects.find((e) => e.k === "safe" && e.d === 2)!;
    const water = run.hazards.filter((h) => h.k === "water");
    expect(water.length).toBeGreaterThanOrEqual(25);
    expect(water.length).toBeLessThanOrEqual(29);
    // every drop moves toward the boss
    for (const h of water) expect((b.x - h.x) * h.vx + (b.y - h.y) * h.vy).toBeGreaterThan(0);
    // stand on the far side from the gap, 200 units out
    const gx = gap.x - b.x, gy = gap.y - b.y, g = Math.hypot(gx, gy);
    run.x = Math.round(b.x - (gx / g) * 200 * SUB); run.y = Math.round(b.y - (gy / g) * 200 * SUB);
    freeze(b, run.tick);
    run.hazards = water;
    const hp = run.hp = run.maxHp;
    for (let t = 0; t < 45; t++) { hold(run, 0.5); freeze(b, run.tick); soloStep(run); }
    expect(run.hp).toBeLessThan(hp);
  });

  it("rift (solo): a marked line from the boss to the hero lands a moment later and hurts a hero who stays on it", () => {
    const run = stageRun("mage", { ...newHero("mage"), level: 60 }, "sunkencourt-4", 6);
    const b = soloUntil(run, 0.5, riftCast);
    const marks = riftMarks(run);
    expect(marks.length).toBeGreaterThanOrEqual(4);
    const slams = run.hazards.filter((h) => h.k === "slam" && h.delay > 0);
    expect(slams.length).toBe(marks.length);
    // nothing hurts until it lands
    expect(Math.min(...slams.map((h) => h.delay))).toBeGreaterThanOrEqual(45);
    const mid = marks[Math.floor(marks.length / 2)]!;
    run.x = mid.x; run.y = mid.y;
    freeze(b, run.tick);
    run.hazards = slams;
    const hp = run.hp = run.maxHp;
    for (let t = 0; t < 80; t++) { hold(run, 0.5); freeze(b, run.tick); run.x = mid.x; run.y = mid.y; soloStep(run); }
    expect(run.hp).toBeLessThan(hp);
  });

  it("undertow (party): the hero in the gap gets out untouched, the one across from it is hit", () => {
    // Sir Coralmere's last third: undertow, rift, spread
    const p = partyRun("sunkencourt-1", five(), 77);
    const corners = (q: PartyRun) => q.members.forEach((m, i) => { m.x = (i & 1 ? 120 : 1480) * SUB; m.y = (i & 2 ? 120 : 1480) * SUB; });
    const b = partyUntil(p, 0.25, undertowCast, corners);
    const gap = p.run.effects.find((e) => e.k === "safe" && e.d === 2)!;
    const gx = gap.x - b.x, gy = gap.y - b.y, g = Math.hypot(gx, gy);
    const [a, c] = p.members;
    a!.x = Math.round(b.x - (gx / g) * 200 * SUB); a!.y = Math.round(b.y - (gy / g) * 200 * SUB);
    c!.x = Math.round(b.x + (gx / g) * 200 * SUB); c!.y = Math.round(b.y + (gy / g) * 200 * SUB);
    p.run.hazards = p.run.hazards.filter((h) => h.k === "water");
    for (const m of p.members) m.hp = m.maxHp;
    for (let t = 0; t < 45; t++) { hold(p.run, 0.25); freeze(b, p.run.tick); stepParty(p, still(p)); }
    expect(a!.hp).toBeLessThan(a!.maxHp);
    expect(c!.hp).toBe(c!.maxHp);
  });

  it("rift (party): aims at each hero in turn, hurts the one on the line and spares one beside it", () => {
    const p = partyRun("sunkencourt-1", five(), 78);
    const spots: [number, number][] = [[400, 400], [1200, 400], [400, 1200], [1200, 1200], [800, 1350]];
    const place = (q: PartyRun) => q.members.forEach((m, i) => { m.x = spots[i]![0] * SUB; m.y = spots[i]![1] * SUB; });
    // the hero nearest the line's far end, for several rifts
    const aimed = new Set<number>();
    for (let k = 0; k < 4; k++) {
      partyUntil(p, 0.25, riftCast, place);
      const marks = riftMarks(p.run), end = marks[marks.length - 1]!;
      const d = p.members.map((m) => Math.hypot(m.x - end.x, m.y - end.y));
      aimed.add(d.indexOf(Math.min(...d)));
      for (let t = 0; t < 60; t++) { for (const m of p.members) m.hp = m.maxHp; place(p); hold(p.run, 0.25); stepParty(p, still(p)); }
    }
    expect(aimed.size).toBeGreaterThanOrEqual(2);
    // one more: a hero on the line, another 160 units beside it
    const b = partyUntil(p, 0.25, riftCast, place);
    const marks = riftMarks(p.run), mid = marks[Math.floor(marks.length / 2)]!;
    const ux = (mid.x - b.x) / Math.hypot(mid.x - b.x, mid.y - b.y), uy = (mid.y - b.y) / Math.hypot(mid.x - b.x, mid.y - b.y);
    const [on, off, ...rest] = p.members;
    const put = () => {
      on!.x = mid.x; on!.y = mid.y;
      off!.x = Math.round(mid.x - uy * 160 * SUB); off!.y = Math.round(mid.y + ux * 160 * SUB);
      rest.forEach((m, i) => { m.x = (150 + 50 * i) * SUB; m.y = 150 * SUB; });
    };
    p.run.hazards = p.run.hazards.filter((h) => h.k === "slam" && h.delay > 0);
    for (const m of p.members) m.hp = m.maxHp;
    for (let t = 0; t < 80; t++) { put(); hold(p.run, 0.25); freeze(b, p.run.tick); stepParty(p, still(p)); }
    expect(on!.hp).toBeLessThan(on!.maxHp);
    expect(off!.hp).toBe(off!.maxHp);
  });
});
