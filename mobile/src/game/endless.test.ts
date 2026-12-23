import { describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { ENDLESS_MINUTES, createEndlessRun, endlessWaves, parseBest, survived, zoneFor } from "./endless";
import { STEPS_PER_SECOND, choose, step } from "../play/engine";
import { newHero } from "../campaign/progress";
import { ZONES } from "../campaign/content";

describe("Trash Pull Endless Horde", () => {
  it("starts in the hero's zone", () => {
    expect(zoneFor(1)).toBe(0);
    expect(zoneFor(ZONES[3]!.levels[1])).toBe(3); // bands overlap: the first zone that fits
    expect(zoneFor(99)).toBe(ZONES.length - 1);
  });

  it("grows the horde and brings in later zones", () => {
    const waves = endlessWaves(0, 42);
    expect(waves.every((e) => e.t < ENDLESS_MINUTES * 60 * STEPS_PER_SECOND + 30)).toBe(true);
    const early = waves.filter((e) => e.p === "gate" && e.t < 60 * STEPS_PER_SECOND), late = waves.filter((e) => e.p === "gate" && e.t > 10 * 60 * STEPS_PER_SECOND);
    expect(Math.max(...late.map((e) => e.n))).toBeGreaterThan(Math.max(...early.map((e) => e.n)));
    expect(new Set(late.map((e) => e.m))).not.toEqual(new Set(early.map((e) => e.m)));
  });

  it("has no boss and ends when the hero falls", () => {
    const run0 = createEndlessRun("warrior", { ...newHero("warrior"), level: 5 }, 7);
    expect(run0.mods!.bossAt).toBeGreaterThan(run0.mods!.endAt);
    expect(run0.mods!.goal).toBeUndefined();
    let run = run0;
    for (let n = 0; n < ENDLESS_MINUTES * 60 * STEPS_PER_SECOND + 10 && run.phase !== "done"; n++) run = run.phase === "levelup" ? choose(run, 0) : step(run, (n >> 6) % 16 + 1);
    expect(run.phase).toBe("done");
    expect(run.bossSpawned).toBe(false);
    expect(survived(run)).toBeGreaterThan(20);
    expect(survived(run)).toBeLessThan(ENDLESS_MINUTES * 60);
  });

  it("reads a saved best defensively", () => {
    expect(parseBest({ seconds: 312, kills: 900, hero: "mage" })).toEqual({ seconds: 312, kills: 900, hero: "mage" });
    expect(parseBest({ seconds: -1, kills: 0, hero: "mage" })).toBeNull();
    expect(parseBest("x")).toBeNull();
  });
});
