import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { variant: "game" } } } }));

const loads: number[] = [];
vi.mock("@shopify/react-native-skia", () => ({
  Skia: { Image: { MakeImageFromEncoded: (data: number) => ({ of: data }) } },
  loadData: async (asset: number, make: (data: number) => unknown) => { loads.push(asset); if (asset < 0) throw new Error("gone"); return make(asset); }
}));

import { newHero } from "../campaign/progress";
import { seatAccountOf } from "../campaign/account";
import { DUNGEONS, type Seat } from "../coop/party";
import type { CoopLink } from "../coop/relay";
import { CoopSession } from "../coop/session";
import { FrameWatch, StartGate } from "./fx";
import { loadGameImage } from "./gameImages";

describe("a fight's first second", () => {
  const opensAt = (dts: number[]) => { const gate = new StartGate(); let now = 1000; for (const [i, dt] of dts.entries()) { now += dt; if (gate.open(now, dt)) return i; } return -1; };
  it("waits for the freeze of the first picture to pass, then starts at once", () => {
    expect(opensAt([16, 600, 16, 16, 16, 16, 16])).toBe(5);
    expect(opensAt([16, 16, 16, 16, 16, 16])).toBe(4);
  });
  it("starts anyway after a second and a half on a phone that never draws evenly", () => {
    const at = opensAt(Array.from({ length: 60 }, () => 60));
    expect(at * 60).toBeGreaterThan(1500);
    expect(at * 60).toBeLessThan(1700);
  });
  it("starts with the lighter drawing on a phone already known to be slow", () => {
    expect(new FrameWatch(true).tick(1 / 60)).toBe(true);
    expect(new FrameWatch().tick(1 / 60)).toBe(false);
  });
});

describe("the fight's pictures", () => {
  it("unpacks a sheet once, however many fights ask for it, even at the same moment", async () => {
    const [a, b] = await Promise.all([loadGameImage(1), loadGameImage(1)]);
    expect(a).toBe(b);
    expect(await loadGameImage(1)).toBe(a);
    expect(loads.filter((n) => n === 1)).toHaveLength(1);
  });
  it("keeps nine at most, dropping the one used longest ago", async () => {
    for (let n = 2; n <= 9; n++) await loadGameImage(n);
    await loadGameImage(1); // used again: 2 is now the oldest
    await loadGameImage(10);
    loads.length = 0;
    await loadGameImage(1); await loadGameImage(2);
    expect(loads).toEqual([2]);
  });
  it("tries again after a picture failed to load", async () => {
    expect(await loadGameImage(-1)).toBeNull();
    expect(await loadGameImage(-1)).toBeNull();
    expect(loads.filter((n) => n === -1)).toHaveLength(2);
  });
});

describe("online play on an uneven line", () => {
  const party: Seat[] = (["warrior", "priest"] as const).map((hero, i) => ({ name: `P${i}`, hero, save: { ...newHero(hero), level: 12 }, account: seatAccountOf({ hall: {}, renown: 0 }) }));
  /** Steps arrive two at a time, every fifteenth pair `late` ms late (and what follows behind it); answers how many frames the fight stood still in the first and in the last eight seconds of 24. */
  const still = (late: number) => {
    const frames: number[][] = [], link = { start: { seed: 7, dungeon: DUNGEONS[0]!.stage.id, heroic: false, in: 0, seats: [] }, frames, done: () => undefined, input: () => undefined } as unknown as CoopLink;
    const s = new CoopSession(link, party, 0), stops: number[] = [];
    let sent = 0, was = 0;
    for (let f = 0; f < 60 * 24; f++) {
      const ms = (f * 1000) / 60, pair = Math.floor(ms / (2000 / 30)), wait = pair % 15 < 5 ? late : 0, due = 2 * (wait && ms < Math.floor(pair / 15) * 1000 + wait ? Math.floor(pair / 15) * 15 : pair);
      while (sent < due) { frames.push([4, 8]); sent++; }
      for (const m of s.party.members) m.hp = m.maxHp;
      s.advance(1000 / 60, 1);
      if (s.offers.length) s.party.members.forEach((m) => { m.offers = []; m.pending = 0; });
      const at = s.party.run.tick + s.alpha; if (f > 60 && at - was < 0.05) stops.push(f); was = at;
    }
    const third = 60 * 8;
    return [stops.filter((f) => f < third).length, stops.filter((f) => f >= third * 2).length] as const;
  };
  it("never stops on a steady line", () => { expect(still(0)).toEqual([0, 0]); });
  it("learns to keep more in hand when steps come late, and then stops far less", () => {
    const [first, last] = still(200);
    expect(first).toBeGreaterThan(0);
    expect(last).toBeLessThanOrEqual(first / 2);
  });
});
