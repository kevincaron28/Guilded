import { describe, expect, it } from "vitest";
import { AD_FREE_MS, adFreeActive, adFreeHoursLeft, extendAdFree, parseAdFree } from "./adFreeDay";

describe("Guilded ad-free day", () => {
  const now = Date.UTC(2026, 11, 10, 12);
  it("gives 24 hours from a watched video without stacking", () => {
    expect(extendAdFree(0, now)).toBe(now + AD_FREE_MS);
    expect(extendAdFree(now + 5 * 3600_000, now)).toBe(now + AD_FREE_MS);
    expect(extendAdFree(now + 30 * 3600_000, now)).toBe(now + 30 * 3600_000);
  });
  it("is active until the end, and reads bad storage as none", () => {
    expect(adFreeActive(now + 1, now)).toBe(true);
    expect(adFreeActive(now, now)).toBe(false);
    expect(parseAdFree(null)).toBe(0);
    expect(parseAdFree("x")).toBe(0);
    expect(parseAdFree(String(now))).toBe(now);
    expect(adFreeHoursLeft(now + 90 * 60_000, now)).toBe(2);
  });
});
