import { describe, expect, it } from "vitest";
import { calendarEventInstant, instantOf, parseWall, wallOf, wallText } from "../src/services/calendar-time.js";

// 14 Dec 2026, owner: "Read hours as server time zone". Nekthrax's in-game raid shows 19:00 on 15 Dec and is meant as 19:00 in
// Quebec (00:00 UTC on the 16th), not 19:00 realm time (US Central, 01:00 UTC).
describe("calendar hours read in the server's time zone", () => {
  it("reads the calendar hour an addon sends (wall) in the guild's zone", () => {
    const event = { startsAt: new Date("2026-12-16T01:00:00Z"), wall: "2026-12-15T19:00" };
    expect(calendarEventInstant(event, "America/Toronto").toISOString()).toBe("2026-12-16T00:00:00.000Z");
    expect(calendarEventInstant(event, "Europe/Paris").toISOString()).toBe("2026-12-15T18:00:00.000Z");
  });

  it("recovers the realm hour from an older addon's instant (no wall)", () => {
    const event = { startsAt: new Date("2026-12-16T01:00:00Z") };
    expect(calendarEventInstant(event, "America/Toronto").toISOString()).toBe("2026-12-16T00:00:00.000Z");
    // In summer the realm (CDT) and Toronto (EDT) are both an hour earlier: still the same hour, read in Toronto.
    expect(calendarEventInstant({ startsAt: new Date("2026-07-01T00:00:00Z") }, "America/Toronto").toISOString()).toBe("2026-06-30T23:00:00.000Z");
  });

  it("falls back to Toronto for a missing or unknown zone, and ignores a malformed wall", () => {
    const event = { startsAt: new Date("2026-12-16T01:00:00Z"), wall: "tomorrow" };
    expect(calendarEventInstant(event, null).toISOString()).toBe("2026-12-16T00:00:00.000Z");
    expect(calendarEventInstant(event, "Not/AZone").toISOString()).toBe("2026-12-16T00:00:00.000Z");
    expect(parseWall("2026-13-01T10:00")).toBeNull();
  });

  it("writes a raid's hour in the zone and reads it back across a daylight saving change", () => {
    expect(wallText(new Date("2026-12-16T00:00:00Z"), "America/Toronto")).toBe("2026-12-15T19:00");
    expect(wallText(new Date("2026-03-09T00:00:00Z"), "America/Toronto")).toBe("2026-03-08T20:00");
    const wall = wallOf(new Date("2026-11-01T05:30:00Z"), "America/Toronto");
    expect(instantOf(wall, "America/Toronto").toISOString()).toBe("2026-11-01T05:30:00.000Z");
  });
});
