import { describe, expect, it } from "vitest";
import { addDays, isAbsences, parseAbsences, spanDays, stepEnd, stepStart, todayOf } from "./absences";

describe("absence planner logic", () => {
  it("parses mine and the officer view, dropping bad rows", () => {
    const parsed = parseAbsences({ officer: true, mine: [{ id: "a1", startsOn: "2026-12-20", endsOn: "2026-12-27", note: "" }, { id: 3 }],
      away: [{ id: "a2", startsOn: "2026-12-21", endsOn: "2026-12-22", note: "trip", name: "Thrall", mine: false }, { id: "a3", startsOn: "2026-12-21", endsOn: "2026-12-22" }] });
    expect(parsed.officer).toBe(true);
    expect(parsed.mine).toEqual([{ id: "a1", startsOn: "2026-12-20", endsOn: "2026-12-27", note: null }]);
    expect(parsed.away).toEqual([{ id: "a2", startsOn: "2026-12-21", endsOn: "2026-12-22", note: "trip", name: "Thrall", mine: false }]);
    expect(parseAbsences(null)).toEqual({ mine: [], away: null, officer: false });
    expect(isAbsences({ mine: [], away: null, officer: false })).toBe(true);
    expect(isAbsences({ mine: [] })).toBe(false);
  });
  it("steps dates across months and keeps the range legal", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(spanDays("2026-12-01", "2026-12-01")).toBe(1);
    const today = "2026-12-10";
    expect(stepStart({ startsOn: "2026-12-10", endsOn: "2026-12-12" }, -1, today)).toEqual({ startsOn: "2026-12-10", endsOn: "2026-12-12" });
    expect(stepStart({ startsOn: "2026-12-10", endsOn: "2026-12-12" }, 5, today)).toEqual({ startsOn: "2026-12-15", endsOn: "2026-12-15" });
    expect(stepEnd({ startsOn: "2026-12-10", endsOn: "2026-12-12" }, -7)).toEqual({ startsOn: "2026-12-10", endsOn: "2026-12-10" });
    const long = stepEnd({ startsOn: "2026-12-10", endsOn: "2027-03-01" }, 30);
    expect(spanDays(long.startsOn, long.endsOn)).toBe(90);
  });
  it("formats today from local parts", () => {
    expect(todayOf(new Date(2026, 11, 8, 23, 30))).toBe("2026-12-08");
  });
});
