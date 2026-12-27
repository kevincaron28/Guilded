import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { variant: "game" } } } }));

import { newHero } from "../campaign/progress";
import { AllySession, allySeats } from "./allies";
import { CARD_FRAMES } from "./cardPace";
import { DUNGEONS, partyRun, type Seat } from "./party";

const FIGHT = DUNGEONS[0]!.stage.id;

describe("the level-up cards beside AI allies", () => {
  it("lets the fight go on after their time even if I never choose", () => {
    const s = new AllySession(FIGHT, allySeats({ name: "Me", hero: "warrior", save: { ...newHero("warrior"), level: 12 } }, 3, (h) => h), 99, false, {});
    let held = 0, longest = 0;
    for (let t = 0; t < 1500 && s.playing; t++) { const at = s.run.tick; s.advance(1000 / 30, (t >> 5) % 17); held = s.run.tick - at ? 0 : held + 1; longest = Math.max(longest, held); }
    expect(s.offers.length).toBeGreaterThan(0);
    expect(longest).toBeLessThan(CARD_FRAMES);
    expect(s.party.shield).toBeUndefined();
  });

  it("slows the fight, and takes the card I tap", () => {
    const me: Seat = { name: "Me", hero: "warrior", save: { ...newHero("warrior"), level: 12 } };
    const s = new AllySession(FIGHT, allySeats(me, 3, (h) => h), 99, false, {});
    let steps = 0, ticks = 0;
    for (let t = 0; t < 2000 && s.playing; t++) {
      const at = s.run.tick, had = s.offers.length;
      s.advance(1000 / 30, (t >> 5) % 17);
      expect(s.alpha).toBeGreaterThanOrEqual(0); expect(s.alpha).toBeLessThanOrEqual(1);
      if (had) { steps++; ticks += s.run.tick - at; if (steps % 30 === 0) s.choose(0); }
    }
    expect(s.party.members[0]!.picks).toBeGreaterThan(0);
    expect(ticks / steps).toBeLessThan(0.5);
    expect(partyRun(FIGHT, allySeats(me, 3, (h) => h), 99).members).toHaveLength(3);
  });
});
