import { describe, expect, it } from "vitest";
import { addDays, awayByRaid, isAbsences, parseAbsences, quickRange, raidsIn, spanDays, stepEnd, stepStart, todayOf } from "./absences";

describe("absence planner logic", () => {
  it("parses mine and the officer view, dropping bad rows", () => {
    const parsed = parseAbsences({ officer: true, mine: [{ id: "a1", startsOn: "2026-12-20", endsOn: "2026-12-27", note: "" }, { id: 3 }],
      away: [{ id: "a2", startsOn: "2026-12-21", endsOn: "2026-12-22", note: "trip", name: "Kaelen", mine: false }, { id: "a3", startsOn: "2026-12-21", endsOn: "2026-12-22" }] });
    expect(parsed.officer).toBe(true);
    expect(parsed.mine).toEqual([{ id: "a1", startsOn: "2026-12-20", endsOn: "2026-12-27", note: null }]);
    expect(parsed.away).toEqual([{ id: "a2", startsOn: "2026-12-21", endsOn: "2026-12-22", note: "trip", name: "Kaelen", mine: false }]);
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

describe("quick dates and raids in an absence (page review 3)", () => {
  it("picks tonight, the weekend and the next 7 days", () => {
    expect(quickRange("tonight", "2026-12-22")).toEqual({ startsOn: "2026-12-22", endsOn: "2026-12-22" });
    expect(quickRange("week", "2026-12-22")).toEqual({ startsOn: "2026-12-22", endsOn: "2026-12-28" });
    expect(quickRange("weekend", "2026-12-22")).toEqual({ startsOn: "2026-12-26", endsOn: "2026-12-27" }); // a Tuesday
    expect(quickRange("weekend", "2026-12-26")).toEqual({ startsOn: "2026-12-26", endsOn: "2026-12-27" }); // a Saturday
    expect(quickRange("weekend", "2026-12-27")).toEqual({ startsOn: "2026-12-27", endsOn: "2026-12-27" }); // a Sunday
  });
  it("lists the raids an absence covers and groups who is away by raid", () => {
    const noon = (day: string) => new Date(`${day}T12:00:00`).toISOString();
    const raids = [{ id: "b", title: "BWL", at: noon("2026-12-24") }, { id: "a", title: "MC", at: noon("2026-12-23") }, { id: "c", title: "ZG", at: noon("2026-12-30") }];
    expect(raidsIn(raids, { startsOn: "2026-12-23", endsOn: "2026-12-26" }).map((raid) => raid.id)).toEqual(["a", "b"]);
    const away = [{ id: "1", startsOn: "2026-12-24", endsOn: "2026-12-24", note: null, name: "Borin", mine: false },
      { id: "2", startsOn: "2027-01-10", endsOn: "2027-01-12", note: null, name: "Kael", mine: false }];
    const grouped = awayByRaid(raids, away);
    expect(grouped.byRaid).toEqual([{ raid: raids[0], names: ["Borin"] }]);
    expect(grouped.other.map((a) => a.name)).toEqual(["Kael"]);
  });
});
