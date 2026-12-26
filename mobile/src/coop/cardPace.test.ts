import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { variant: "game" } } } }));

import { newHero } from "../campaign/progress";
import { seatAccountOf } from "../campaign/account";
import { AllySession, allySeats } from "./allies";
import { CARD_FRAMES, CARD_SLOW } from "./cardPace";
import { DUNGEONS, partyRun, type Seat } from "./party";
import type { CoopLink } from "./relay";
import { CoopSession } from "./session";

const FIGHT = DUNGEONS[0]!.stage.id;
const seats = (cards: boolean[]): Seat[] => cards.map((on, i) => { const hero = (["warrior", "priest", "mage"] as const)[i]!; return { name: `P${i}`, hero, save: { ...newHero(hero), level: 12 }, account: seatAccountOf({ hall: {}, renown: 0, ...(on ? { cards: true } : {}) }) }; });

/** A made-up relay: it hands the same steps to every phone and turns each phone's inputs into the next one. */
function relay(party: Seat[], seed = 4242) {
  const state = party.map(() => ({ stick: 0, pick: -1 }));
  const frames: number[][][] = party.map(() => []);
  const links = party.map((_, i) => ({ start: { seed, dungeon: FIGHT, heroic: false, in: 0, seats: [] }, frames: frames[i], done: () => undefined,
    input: (stick: number, pick = -1) => { state[i]!.stick = stick; if (pick >= 0) state[i]!.pick = pick; } }) as unknown as CoopLink);
  const step = () => { const f = state.map((s) => s.stick * 4 + s.pick + 1); state.forEach((s) => { s.pick = -1; }); frames.forEach((l) => l.push(f)); };
  return { step, phones: party.map((_, i) => new CoopSession(links[i]!, party, i)) };
}
const look = (s: CoopSession) => JSON.stringify([s.party.run.tick, s.party.run.kills, s.party.run.monsters.map((m) => [m.id, m.x, m.y, m.hp]), s.party.members.map((m) => [m.x, m.y, m.hp, m.level, m.picks, m.offers])]);

/** Plays `steps` steps of the relay; each phone taps its first card `wait` steps after it is dealt. Returns the world's steps while cards were up. */
function play(party: Seat[], steps: number, wait: number, lag = 0) {
  const { step, phones } = relay(party), seen = phones.map(() => 0);
  let up = 0, slow = 0;
  for (let t = 0; t < steps && phones.every((p) => p.playing); t++) {
    step();
    const before = phones[0]!.party.run.tick, choosing = phones[0]!.offers.length > 0;
    // the last phone lost its signal for a while and catches up in one go
    phones.forEach((p, i) => { if (lag && i === phones.length - 1 && t % 400 < lag) return; p.advance(1000 / 30, ((t >> 5) + i * 5) % 17); });
    if (choosing) { up++; slow += phones[0]!.party.run.tick - before; }
    phones.forEach((p, i) => { if (p.offers.length && ++seen[i]! >= wait) { p.choose(0); seen[i] = 0; } });
  }
  for (let n = 0; n < 40; n++) phones.forEach((p) => p.advance(1000 / 30, 0));
  return { phones, up, slow };
}

describe("the level-up cards in a party", () => {
  it("slows the world for everyone, and every phone stays on the same step", () => {
    const { phones, up, slow } = play(seats([true, true, true]), 3000, 40);
    expect(up).toBeGreaterThan(100);
    expect(slow / up).toBeLessThan(0.4);
    expect(phones[0]!.party.members[0]!.picks).toBeGreaterThan(1);
    expect(new Set(phones.map(look)).size).toBe(1);
  });

  it("stays in step with a phone that catches up after a lost signal", () => {
    const { phones } = play(seats([true, true]), 2400, 25, 90);
    expect(new Set(phones.map(look)).size).toBe(1);
  });

  it("goes on at full speed once everyone has chosen, and after its time even if nobody does", () => {
    const quick = play(seats([true, true]), 1500, 1), never = play(seats([true, true]), 1500, 1e9), off = play(seats([true, false]), 1500, 1e9);
    expect(quick.phones[0]!.party.run.tick).toBeGreaterThan(never.phones[0]!.party.run.tick);
    // nobody chose: the cards are dealt once, and the world only loses that one slow stretch for each level
    const lost = off.phones[0]!.party.run.tick - never.phones[0]!.party.run.tick, dealt = never.phones[0]!.party.members[0]!.level - 1;
    expect(lost).toBeGreaterThan(0);
    expect(lost).toBeLessThanOrEqual(dealt * Math.ceil((CARD_FRAMES * (CARD_SLOW - 1)) / CARD_SLOW));
  });

  it("changes nothing in a party with a game that does not know it", () => {
    const { phones, up, slow } = play(seats([true, false]), 1500, 30);
    expect(phones.every((p) => !p.slowCards)).toBe(true);
    expect(slow).toBe(up);
  });

  it("slows a party of AI allies too, and takes the card I tap", () => {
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
