import { describe, expect, it } from "vitest";
import { ALLY_FALLBACK_AFTER, ALLY_FALLBACK_COUNTDOWN, fallbackFight, fallbackPhase } from "./quickFallback";

describe("quick match falls back to AI allies", () => {
  it("waits 20 seconds, counts down, then starts", () => {
    expect(fallbackPhase(0, false)).toEqual({ kind: "wait", left: ALLY_FALLBACK_AFTER });
    expect(fallbackPhase(19.2, false)).toEqual({ kind: "wait", left: 1 });
    expect(fallbackPhase(20, false)).toEqual({ kind: "count", left: ALLY_FALLBACK_COUNTDOWN });
    expect(fallbackPhase(25.5, false)).toEqual({ kind: "count", left: 5 });
    expect(fallbackPhase(ALLY_FALLBACK_AFTER + ALLY_FALLBACK_COUNTDOWN, false)).toEqual({ kind: "go" });
    expect(fallbackPhase(90, false)).toEqual({ kind: "go" });
  });
  it("keeps only a button once the countdown is stopped", () => {
    expect(fallbackPhase(5, true).kind).toBe("wait");
    expect(fallbackPhase(22, true)).toEqual({ kind: "offer" });
    expect(fallbackPhase(300, true)).toEqual({ kind: "offer" });
  });
  it("takes the first fight the search asked for", () => {
    expect(fallbackFight([{ id: "a", level: 10 }, { id: "b", level: 20 }])).toBe("a");
    expect(fallbackFight([])).toBeNull();
  });
});
