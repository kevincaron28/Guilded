// The War Banner pack in a fight: its pictures exist, the crown has a place on every hero, gear tier, painted set and outfit, and the
// fall, the stand and the burning follow each other without a hole.
import { describe, expect, it } from "vitest";
import { CROWN_BIG } from "../game/crownSpots";
import { ATLAS } from "./atlas";
import { BANNER_ATLAS, CLOTH_MS, CROWN_SPOTS, FALL_MS } from "./atlas-banner";
import { SET_IDS } from "./atlas-shop";
import { GONE_MS, STAND_MS, bannerAt, crownFlare, crownSpot, crownTurn } from "./banner";
import { HEROES, PULL_STEPS, STEPS_PER_SECOND } from "./engine";

describe("the War Banner in a fight", () => {
  it("falls from above, lands on the blow, stands, then burns away", () => {
    expect([bannerAt(-FALL_MS - 1), bannerAt(STAND_MS + GONE_MS)]).toEqual([null, null]);
    let up = Infinity;
    for (let ms = -FALL_MS; ms < 0; ms += 10) { const b = bannerAt(ms)!; expect(b.up).toBeLessThan(up); up = b.up; }
    expect(bannerAt(0)!.up).toBeCloseTo(0);
    for (let ms = -FALL_MS; ms < STAND_MS + GONE_MS; ms += 7) { const b = bannerAt(ms)!; expect(BANNER_ATLAS[(b.cloth ?? b.gone)!], `${ms}`).toBeDefined(); expect(!b.cloth).toBe(ms >= STAND_MS); }
    // it falls while the crowd is dragged in, never before the button
    expect(FALL_MS).toBeLessThan((PULL_STEPS / STEPS_PER_SECOND) * 1000);
    expect([...CLOTH_MS].sort((a, b) => a - b)).toEqual(CLOTH_MS);
  });
  it("knows every head: each hero, gear tier, painted set and outfit, in a fight and on the big pictures", () => {
    const heroes = HEROES.map((h) => h.id);
    const looks = [...heroes, ...heroes.flatMap((h) => [1, 2, 3].filter((n) => `hero:${h}_t${n}:r0` in ATLAS).map((n) => `${h}_t${n}`)), ...heroes.map((h) => `skin-${h}`), ...SET_IDS];
    expect(looks.filter((l) => CROWN_SPOTS[l]?.length !== 10)).toEqual([]);
    expect([...heroes, ...heroes.map((h) => `skin-${h}`), ...SET_IDS].flatMap((l) => [l, `${l}!`]).filter((l) => !CROWN_BIG[l])).toEqual([]);
    expect(heroes.flatMap((h) => [1, 2, 3].map((n) => `${h}_t${n}!`)).filter((l) => !CROWN_BIG[l])).toEqual([]);
  });
  it("sits on the upper half of the hero, mirrored when it turns, and nowhere on an unknown one", () => {
    const right = { ...crownSpot("warrior", 0, false, 100, 100, 60, 0, 19)! }, left = { ...crownSpot("warrior", 0, true, 100, 100, 60, 0, 19)! };
    expect(right.y).toBeLessThan(80);
    expect([left.y, left.x - 100]).toEqual([right.y, 100 - right.x]);
    expect(crownSpot("a hero from the next version", 0, false, 0, 0, 60, 0, 19)).toBeNull();
  });
  it("turns through its sixteen pictures and flares only around a PULL", () => {
    for (let now = 0; now < 5000; now += 37) expect(BANNER_ATLAS[`wb:crown${crownTurn(now, now / 2, now / 2 - 500)}`]).toBeDefined();
    expect([crownFlare(0, -500), crownFlare(400, -100), crownFlare(2000, 1500)]).toEqual([0, 1, 0]);
  });
});
