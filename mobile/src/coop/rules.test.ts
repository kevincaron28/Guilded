import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));

import { fnv1a32, stepParty, type PartyInput, type PartyRun } from "../play/engine";
import { newHero } from "../campaign/progress";
import { DUNGEONS, RAID_BOSSES, partyRun, type Seat } from "./party";
import { COOP_RULES, rulesOf, sameRules } from "./rules";

const seats = (n: number, level: number): Seat[] => (["warrior", "priest", "mage", "hunter", "rogue"] as const).slice(0, n)
  .map((hero, i) => ({ name: `P${i + 1}`, hero, save: { ...newHero(hero), level } }));
const inputFor = (tick: number, seat: number): PartyInput => ({ stick: ((tick >> 4) + seat * 5) % 17, pick: tick % 5 === 0 ? (tick + seat) % 3 : -1 });

function fingerprint(p: PartyRun, steps: number): string {
  for (let t = 0; t < steps && p.run.phase !== "done"; t++) stepParty(p, p.members.map((_, i) => inputFor(t, i)));
  return JSON.stringify({ tick: p.run.tick, kills: p.run.kills, mon: p.run.monsters.length, haz: p.run.hazards.length, boss: p.run.bossDown,
    m: p.members.map((m) => [m.x, m.y, m.hp, m.level, m.xp, m.alive, m.weapons.map((w) => `${w.id}:${w.level}`), m.passives.map((x) => `${x.id}:${x.level}`)]) });
}

/** Party runs over a dungeon, a first raid boss and the newest raid's last boss, hashed. */
function partyRulesHash(): string {
  const runs = [
    fingerprint(partyRun(DUNGEONS[2]!.stage.id, seats(3, 30), 4242), 2400),
    fingerprint(partyRun(RAID_BOSSES[0]!.stage.id, seats(5, 60), 777), 2400),
    fingerprint(partyRun(RAID_BOSSES[RAID_BOSSES.length - 1]!.stage.id, seats(5, 60), 9001), 3000)
  ];
  return fnv1a32(runs.join("|")).toString(16);
}

describe("the co-op rules version", () => {
  it("reads the version a member's save carries, 0 when there is none", () => {
    expect(rulesOf({ level: 10, rules: COOP_RULES })).toBe(COOP_RULES);
    expect(rulesOf({ level: 10 })).toBe(0);
    expect(rulesOf(null)).toBe(0);
    expect(rulesOf({ rules: "8" })).toBe(0);
    expect(sameRules({ rules: COOP_RULES })).toBe(true);
    expect(sameRules({ rules: COOP_RULES - 1 })).toBe(false);
  });

  // A change to what a party run does makes phones on different versions fall out of step in the same room. When this
  // test fails, raise COOP_RULES in rules.ts (so the bot keeps old and new phones apart) and pin the new hash here.
  it("is raised whenever party runs change", () => {
    expect({ rules: COOP_RULES, hash: partyRulesHash() }).toEqual({ rules: 8, hash: "d9d90241" });
  });
});
