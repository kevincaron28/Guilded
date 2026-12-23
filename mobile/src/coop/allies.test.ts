import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { variant: "game" } } } }));

import { HEROES, stepParty, viewAs, type PartyInput } from "../play/engine";
import { newHero } from "../campaign/progress";
import { DUNGEONS, partyRun, type Seat } from "./party";
import { allyHeroes, allyInput, allyPick, allySeats, stickToward } from "./allies";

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
});
