// What each player wears from the shop shows on every phone of the party, and never changes the fight.
import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { variant: "game" } } } }));

import { newHero } from "../campaign/progress";
import { seatAccountOf } from "../campaign/account";
import { seatWear } from "../game/shop";
import { stepParty } from "../play/engine";
import { HERO_LOOK } from "../play/looks";
import { Session } from "../play/session";
import { AllySession, allySeats } from "./allies";
import { DUNGEONS, partyRun, type Seat } from "./party";
import type { CoopLink } from "./relay";
import { CoopSession } from "./session";

const FIGHT = DUNGEONS[0]!.stage.id;
const ALL = { set: "bandit_king", back: "ghostbone", pet: "scraps", finish: "grave_grab", crown: "supporter" };
const seat = (hero: "rogue" | "mage", wear?: unknown): Seat => ({ name: hero, hero, save: { ...newHero(hero), level: 12 }, account: seatAccountOf({ hall: {}, renown: 0, wear }) });
const link = { start: { seed: 7, dungeon: FIGHT, heroic: false, heat: {} }, frames: [], input: () => undefined, done: () => undefined } as unknown as CoopLink;

describe("the shop in a group fight", () => {
  it("shows each hero's pieces on the partner's phone and on their own", () => {
    const party = [seat("rogue", ALL), seat("mage")];
    expect(new CoopSession(link, party, 1).partners[0]!.wear).toEqual(ALL);
    expect(HERO_LOOK.wear?.("mage")).toEqual({});
    expect(new CoopSession(link, party, 0).partners[0]!.wear).toEqual({});
    expect(HERO_LOOK.wear?.("rogue")).toEqual(ALL);
  });
  it("believes only pieces it knows, on the hero they are for", () => {
    expect(seatWear({ ...ALL, back: "scraps", pet: 4, finish: "from_the_future", crown: "tin foil" }, "mage")).toEqual({});
    expect(seatWear({ crown: "supporter" }, "mage")).toEqual({ crown: "supporter" });
    expect(seatAccountOf({ wear: { set: "<script>", back: "ghostbone" } }).wear).toEqual({ back: "ghostbone" });
    expect(seatAccountOf({ wear: "all" })).toEqual({ hall: {}, renown: 0 });
  });
  it("leaves the fight the same", () => {
    const after = (wear?: unknown) => { const p = partyRun(FIGHT, [seat("rogue", wear), seat("mage")], 7); for (let t = 0; t < 600; t++) stepParty(p, p.members.map((_, i) => ({ stick: (t >> 5) % 17, pick: i ? -1 : 0 }))); return JSON.stringify([p.run, p.members]); };
    expect(after(ALL)).toBe(after());
  });
  it("dresses me, not the allies the game plays", () => {
    const s = new AllySession(FIGHT, allySeats(seat("rogue", ALL), 3, (h) => h), 9, false, {});
    expect(HERO_LOOK.wear?.("rogue")).toEqual(ALL);
    expect(s.partners.every((p) => !p.wear)).toBe(true);
  });
  it("goes into the crypts too, and stays out of the next fight without it", () => {
    new Session({ mode: "daily", seed: 3, day: "2027-02-03", hero: "rogue", wear: ALL });
    expect(HERO_LOOK.wear?.("rogue")).toEqual(ALL);
    new Session({ mode: "practice", seed: 3, day: null, hero: "rogue" });
    expect(HERO_LOOK.wear).toBeNull();
  });
});
