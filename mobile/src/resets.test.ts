import { describe, expect, it } from "vitest";
import { countdown, nextWeeklyReset, regionForTimeZone, upcomingUnlock } from "./resets";

const at = (iso: string) => Date.parse(iso);

describe("weekly reset", () => {
  it("is Tuesday 15:00 UTC in the Americas", () => {
    // Saturday 5 December 2026.
    expect(new Date(nextWeeklyReset(at("2026-12-05T12:00:00Z"))).toISOString()).toBe("2026-12-08T15:00:00.000Z");
    expect(new Date(nextWeeklyReset(at("2026-12-08T14:59:00Z"))).toISOString()).toBe("2026-12-08T15:00:00.000Z");
    // At or after the reset, the next one is a week later.
    expect(new Date(nextWeeklyReset(at("2026-12-08T15:00:00Z"))).toISOString()).toBe("2026-12-15T15:00:00.000Z");
    expect(new Date(nextWeeklyReset(at("2026-12-31T23:00:00Z"))).toISOString()).toBe("2027-01-05T15:00:00.000Z");
  });
  it("is Wednesday 04:00 UTC in Europe", () => {
    expect(new Date(nextWeeklyReset(at("2026-12-05T12:00:00Z"), "eu")).toISOString()).toBe("2026-12-09T04:00:00.000Z");
    expect(new Date(nextWeeklyReset(at("2026-12-09T04:00:00Z"), "eu")).toISOString()).toBe("2026-12-16T04:00:00.000Z");
  });
  it("picks Europe only for European time zones", () => {
    expect(regionForTimeZone("Europe/Paris")).toBe("eu");
    expect(regionForTimeZone("America/Toronto")).toBe("na");
    expect(regionForTimeZone(undefined)).toBe("na");
  });
});

describe("countdown text", () => {
  const M = 60_000, H = 60 * M, D = 24 * H;
  it("stays short", () => {
    expect(countdown(2 * D + 4 * H + 5 * M, "en")).toBe("2d 4h");
    expect(countdown(2 * D + 4 * H, "fr")).toBe("2j 4h");
    expect(countdown(3 * D, "en")).toBe("3d");
    expect(countdown(3 * H + 12 * M, "en")).toBe("3h 12m");
    expect(countdown(5 * H, "en")).toBe("5h");
    expect(countdown(12 * M + 30_000, "en")).toBe("12m");
    expect(countdown(30_000, "en")).toBe("now");
    expect(countdown(-5, "fr")).toBe("maintenant");
  });
});

describe("raid unlock", () => {
  const now = at("2026-12-05T12:00:00Z");
  it("counts down only to a future date", () => {
    expect(upcomingUnlock("2026-12-09T23:00:00Z", now)).toBe(at("2026-12-09T23:00:00Z"));
    expect(upcomingUnlock("2026-12-01T00:00:00Z", now)).toBeNull();
    expect(upcomingUnlock("soon", now)).toBeNull();
    expect(upcomingUnlock(null, now)).toBeNull();
  });
});
