import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { variant: "game" } } } }));

import { seatAccountOf } from "../campaign/account";
import { newHero } from "../campaign/progress";
import { HEROES, stepParty, type HeroId, type PartyRun } from "../play/engine";
import { allySeats } from "./allies";
import { DUNGEONS, partyRun, type Seat } from "./party";

const FIGHT = DUNGEONS[DUNGEONS.length - 1]!.stage;
const seat = (hero: HeroId): Seat => ({ name: hero, hero, save: { ...newHero(hero), level: FIGHT.level } });
/** Friends: what each phone sends of its account. */
const friends = (flags: boolean[]): Seat[] => flags.map((held, i) => { const hero = (["warrior", "mage", "priest"] as const)[i]!; return { ...seat(hero), account: seatAccountOf({ hall: {}, renown: 0, shield: true, held }) }; });

/** Deals and takes forty hands each, always a class card where there is one, with nothing on the field: how often a card offered less than the hero already held, or the same. */
function worse(party: PartyRun): { hands: number; class: number; worse: number } {
  const out = { hands: 0, class: 0, worse: 0 };
  for (let t = 0; t < 6000 && out.hands < 40 * party.members.length; t++) {
    party.run.monsters = []; party.run.hazards = []; party.run.waves = []; party.run.tick = 30 + (t % 600);
    const picks = party.members.map((m) => {
      if (!m.offers.length) { m.xp = m.xpNext; return { stick: 0, pick: -1 }; }
      out.hands++;
      for (const o of m.offers) if (o.kind === "feat") { out.class++; if (o.level <= (m.feats?.find((f) => f.id === o.id)?.level ?? 0)) out.worse++; }
      m.cardsAt = -1000;
      return { stick: 0, pick: Math.max(0, m.offers.findIndex((o) => o.kind === "feat")) };
    });
    stepParty(party, picks);
  }
  return out;
}

describe("class cards in a party", () => {
  it.each(HEROES.map((h) => h.id))("a %s beside AI allies is only offered a class card that is better than the one held", (hero) => {
    const seen = worse(partyRun(FIGHT.id, allySeats(seat(hero), 3, (h) => h), 99));
    expect(seen.class).toBeGreaterThan(10);
    expect(seen.worse).toBe(0);
  });

  it("nor with friends, when every phone knows the rule", () => {
    const seen = worse(partyRun(FIGHT.id, friends([true, true, true]), 99));
    expect(seen.class).toBeGreaterThan(10);
    expect(seen.worse).toBe(0);
  });

  it("keeps the old cards while one phone has an older game, so the party stays in step", () => {
    const mixed = partyRun(FIGHT.id, friends([true, false, true]), 99);
    expect(mixed.held).toBeUndefined();
    expect(worse(mixed).worse).toBeGreaterThan(0);
  });
});
