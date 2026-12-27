import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { variant: "game" } } } }));

import { newHero } from "../campaign/progress";
import { seatAccountOf } from "../campaign/account";
import { CARD_SHIELD, stepParty, type PartyRun } from "../play/engine";
import { guardOf } from "../play/session";
import { DUNGEONS, partyRun, type Seat } from "./party";
import type { CoopLink } from "./relay";
import { CoopSession } from "./session";

const FIGHT = DUNGEONS[0]!.stage.id;
const seats = (shield: boolean[]): Seat[] => shield.map((on, i) => { const hero = (["warrior", "priest", "mage", "hunter", "rogue"] as const)[i]!; return { name: `P${i}`, hero, save: { ...newHero(hero), level: 12 }, account: seatAccountOf({ hall: {}, renown: 0, ...(on ? { shield: true } : {}) }) }; });

/** A made-up relay: it hands the same steps to every phone and turns each phone's inputs into the next one. */
function relay(party: Seat[], seed = 4242) {
  const state = party.map(() => ({ stick: 0, pick: -1 }));
  const frames: number[][][] = party.map(() => []);
  const links = party.map((_, i) => ({ start: { seed, dungeon: FIGHT, heroic: false, in: 0, seats: [] }, frames: frames[i], done: () => undefined,
    input: (stick: number, pick = -1) => { state[i]!.stick = stick; if (pick >= 0) state[i]!.pick = pick; } }) as unknown as CoopLink);
  const step = () => { const f = state.map((s) => s.stick * 4 + s.pick + 1); state.forEach((s) => { s.pick = -1; }); frames.forEach((l) => l.push(f)); };
  return { step, phones: party.map((_, i) => new CoopSession(links[i]!, party, i)) };
}
const look = (s: CoopSession) => JSON.stringify([s.party.run.tick, s.party.run.kills, s.party.run.monsters.map((m) => [m.id, m.x, m.y, m.hp]), s.party.members.map((m) => [m.x, m.y, m.hp, m.level, m.picks, m.offers, m.guard])]);

/** Plays `steps` steps of the relay; phone i taps its first card `wait[i]` steps after it is dealt (Infinity: never). `lag`: the last phone goes quiet for that many steps, over and over. */
function play(party: Seat[], steps: number, wait: number[], lag = 0) {
  const { step, phones } = relay(party), seen = phones.map(() => 0);
  let longest = 0, up = 0, slowest = Infinity;
  for (let t = 0; t < steps && phones.every((p) => p.playing); t++) {
    step();
    const before = phones[0]!.party.run.tick;
    phones.forEach((p, i) => { if (lag && i === phones.length - 1 && t % 400 < lag) return; p.advance(1000 / 30, ((t >> 5) + i * 5) % 17); });
    slowest = Math.min(slowest, t < 5 ? 1 : phones[0]!.party.run.tick - before);
    up = phones[0]!.party.members[0]!.guard ? up + 1 : 0; longest = Math.max(longest, up);
    phones.forEach((p, i) => { if (p.offers.length && ++seen[i]! >= wait[i]!) { p.choose(0); seen[i] = 0; } if (!p.offers.length) seen[i] = 0; });
  }
  for (let n = 0; n < 60; n++) phones.forEach((p) => p.advance(1000 / 30, 0));
  return { phones, longest, slowest };
}
/** A party whose first hero has just been dealt a hand. */
function dealt(shield = true): PartyRun {
  const party = partyRun(FIGHT, seats([shield, shield]), 7);
  for (let i = 0; i < 40; i++) stepParty(party, []);
  party.members[0]!.xp = party.members[0]!.xpNext;
  stepParty(party, []);
  expect(party.members[0]!.offers.length).toBe(3);
  return party;
}
const steps = (party: PartyRun, n: number, pick = -1) => { for (let i = 0; i < n; i++) { party.run.monsters = []; party.run.hazards = []; stepParty(party, [{ stick: 0, pick }]); } };
/** One blow of `dmg` on the first hero, from an arrow standing on them; the Health it cost. */
function blow(party: PartyRun, dmg: number): number {
  const m = party.members[0]!, hp = m.hp;
  party.run.monsters = [];
  party.run.hazards = [{ k: "arrow", x: m.x, y: m.y, vx: 0, vy: 0, r: 64, dmg, life: 9, slow: 0, delay: 0 }];
  stepParty(party, []);
  return hp - m.hp;
}

describe("the level-up cards of a party of real players", () => {
  it("never slows the fight down, and every phone stays on the same step", () => {
    const { phones, slowest } = play(seats([true, true, true]), 2400, [40, 15, Infinity]);
    expect(slowest).toBe(1);
    expect(phones.every((p) => !p.slowCards && p.party.shield)).toBe(true);
    expect(phones[0]!.party.members[0]!.picks).toBeGreaterThan(1);
    expect(new Set(phones.map(look)).size).toBe(1);
  }, 30_000);

  it("stays in step with a phone that loses its signal, which gets no longer shield for it", () => {
    const { phones, longest } = play(seats([true, true]), 2400, [Infinity, 25], 90);
    expect(new Set(phones.map(look)).size).toBe(1);
    expect(longest).toBeGreaterThan(CARD_SHIELD.steps - 5);
    expect(longest).toBeLessThanOrEqual(CARD_SHIELD.steps + 1);
  }, 30_000);

  it("takes the middle card itself after two seconds", () => {
    const party = dealt(), m = party.members[0]!, middle = m.offers[1]!;
    steps(party, CARD_SHIELD.steps - 2);
    expect(m.offers.length).toBe(3);
    steps(party, 4);
    expect(m.offers.length).toBe(0); expect(m.picks).toBe(1); expect(m.guard).toBeFalsy();
    expect([...m.weapons, ...m.passives, ...(m.feats ?? [])].some((x) => x.id === middle.id)).toBe(true);
  });

  it("ends the shield with the choice", () => {
    const party = dealt(), m = party.members[0]!;
    steps(party, CARD_SHIELD.early); expect(m.guard).toBeGreaterThan(0); expect(guardOf(m)).toBeGreaterThan(0.9);
    steps(party, 1, 2);
    expect(m.offers.length).toBe(0); expect(m.guard).toBe(0);
    expect(blow(party, 40)).toBeGreaterThan(20);
  });

  it("takes small blows whole, and only 15% of full Health in all: a boss's big one still hurts", () => {
    const party = dealt(), m = party.members[0]!, most = Math.floor((m.maxHp * CARD_SHIELD.pct) / 100);
    m.hp = m.maxHp;
    expect(blow(party, 5)).toBe(0);
    const left = m.guard!;
    expect(left).toBeLessThan(most); expect(left).toBeGreaterThan(0);
    const cost = blow(party, m.maxHp);
    expect(cost).toBeGreaterThan(m.maxHp / 2);
    expect(m.guard).toBe(0);
  });

  it("gives two hands in a row one shield", () => {
    const party = partyRun(FIGHT, seats([true, true]), 7), m = party.members[0]!;
    for (let i = 0; i < 40; i++) stepParty(party, []);
    m.xp = m.xpNext * 10;
    stepParty(party, []);
    expect(m.pending).toBeGreaterThan(1);
    const from = m.guardAt!;
    steps(party, 30); steps(party, 1, 0);
    expect(m.offers.length).toBe(3); expect(m.guardAt).toBe(from); expect(m.guard).toBeGreaterThan(0);
    steps(party, CARD_SHIELD.steps - 28);
    expect(m.offers.length).toBe(3); // the second hand still has its own two seconds
    expect(m.guard).toBe(0);
  });

  it("does not take a late tap for the hand before as a choice from the next one", () => {
    const party = dealt(), m = party.members[0]!;
    steps(party, 1, 0);
    expect(m.offers.length).toBe(3);
  });

  it("keeps a fallen hero's cards until they are raised", () => {
    const party = dealt(), m = party.members[0]!;
    m.alive = false; m.hp = 0; party.members[1]!.x = m.x + 100_000;
    for (let i = 0; i < CARD_SHIELD.steps * 2; i++) { party.members[1]!.hp = party.members[1]!.maxHp; m.raise = 0; steps(party, 1); }
    expect(m.alive).toBe(false); expect(m.offers.length).toBe(3);
    expect(m.picks).toBe(0);
  });

  it("changes nothing in a party with a game that does not know it", () => {
    const old = play(seats([true, false]), 1500, [30, 30]);
    expect(old.phones.every((p) => !p.party.shield && p.cardMs === 0)).toBe(true);
    expect(old.phones[0]!.party.members.every((m) => m.guard === undefined && m.cardsAt === undefined)).toBe(true);
    const party = dealt(false);
    steps(party, CARD_SHIELD.steps * 2);
    expect(party.members[0]!.offers.length).toBe(3);
  }, 30_000);
});
