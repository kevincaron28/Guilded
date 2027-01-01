import { describe, expect, it } from "vitest";
import type { WhenError } from "../src/services/raid-time.js";
import { eveningSchedule, parseWeeklySchedule, shownSchedule, weeklyOccurrences, weeklyScheduleData, weeklyScheduleText } from "../src/services/core-weekly-time.js";

const zone = "America/Toronto";
const times = (text: string, now: string) => weeklyOccurrences(parseWeeklySchedule(text), zone, new Date(now)).map(row => row.scheduledAt.toISOString());

describe("weekly core times", () => {
  it("accepts Québec and English days, explicit clocks, shared days and removes duplicates", () => {
    const slots = parseWeeklySchedule("Mar/jeu 8pm; jeudi 20h; vendredi à 20h30\nMonday 12am");
    expect(weeklyScheduleText(slots)).toBe("lundi 00h00; mardi 20h00; jeudi 20h00; vendredi 20h30");
  });
  it.each(["", "off", "arrêt", "stop"])("stops generation with %s", input => {
    expect(weeklyScheduleData(input, zone, "leader")).toEqual({ schedule: null, weeklySchedule: null, weeklyTimezone: null, weeklyCreatedBy: null });
  });
  it.each(["Tue/Thu 8-11pm EST", "mardi 24h", "mardi 0am", "mardi 13pm", "mardi 20h60", "demain 20h", "2026-10-01 20h"])("rejects ambiguous or invalid schedule %s", input => {
    expect(() => parseWeeklySchedule(input)).toThrow();
  });
  it("opens only the next six local days and advances without an end-raid command", () => {
    expect(times("mardi 20h; jeudi 20h", "2026-10-01T12:00:00Z")).toEqual(["2026-10-02T00:00:00.000Z", "2026-10-07T00:00:00.000Z"]);
    // Thursday's raid just started: next Thursday is seven days away and not open yet.
    expect(times("mardi 20h; jeudi 20h", "2026-10-02T00:01:00Z")).toEqual(["2026-10-07T00:00:00.000Z"]);
  });
  it("opens next week's raid six days before it, not right after this week's", () => {
    expect(times("jeudi 20h", "2026-10-02T00:00:00Z")).toEqual([]);
    expect(times("jeudi 20h", "2026-10-02T23:59:00Z")).toEqual([]);
    expect(times("jeudi 20h", "2026-10-03T00:00:00Z")).toEqual(["2026-10-09T00:00:00.000Z"]);
  });
  it("keeps 20h across the spring and fall clock changes", () => {
    expect(times("dimanche 20h", "2026-03-07T12:00:00Z")).toEqual(["2026-03-09T00:00:00.000Z"]);
    expect(times("dimanche 20h", "2026-10-31T12:00:00Z")).toEqual(["2026-11-02T01:00:00.000Z"]);
  });
  it("skips nonexistent times and produces one occurrence at a repeated fall time", () => {
    expect(times("dimanche 2h30", "2026-03-07T12:00:00Z")).toEqual([]);
    expect(times("dimanche 1h30", "2026-10-31T12:00:00Z")).toEqual(["2026-11-01T05:30:00.000Z"]);
  });
  it("uses local dates at midnight across the year boundary", () => {
    expect(times("vendredi 0h", "2026-12-31T23:00:00Z")).toEqual(["2027-01-01T05:00:00.000Z"]);
  });
  it("rejects invalid zones and more than fourteen weekly starts", () => {
    expect(() => weeklyScheduleData("mardi 20h", "EST-fake", "leader")).toThrow(/horaire/);
    expect(() => parseWeeklySchedule(Array.from({ length: 15 }, (_, hour) => `mardi ${hour}h`).join("; "))).toThrow(/14/);
  });
  it("reads an optional end, past midnight too, and gives each date its own end", () => {
    const text = (input: string) => weeklyScheduleText(parseWeeklySchedule(input));
    expect(text("mardi/jeudi 20h à 23h")).toBe("mardi 20h00 à 23h00; jeudi 20h00 à 23h00");
    expect(text("tuesday 8pm to 12:30am; friday 20:00-23:30")).toBe("mardi 20h00 à 00h30; vendredi 20h00 à 23h30");
    expect(text("mardi 8 à 11; samedi 21h jusqu'à minuit")).toBe("mardi 20h00 à 23h00; samedi 21h00 à 00h00");
    expect(text(text("tuesday 8pm to 12:30am"))).toBe("mardi 20h00 à 00h30");
    expect(shownSchedule({ schedule: "mardi 20h00 à 00h30", weeklySchedule: "mardi 20h00 à 00h30" }, "en")).toBe("Tuesday 20:00 to 00:30");
    expect(() => parseWeeklySchedule("mardi 20h à 19h")).toThrow(/12 hours/);
    const rows = weeklyOccurrences(parseWeeklySchedule("jeudi 20h à 0h30; mardi 20h"), zone, new Date("2026-10-01T12:00:00Z"));
    expect(rows.map(row => row.plannedEndAt?.toISOString() ?? null)).toEqual(["2026-10-02T04:30:00.000Z", null]);
    // The night the clocks go back: 23h is still 23h on the clock.
    expect(weeklyOccurrences(parseWeeklySchedule("dimanche 0h à 5h"), zone, new Date("2026-10-31T12:00:00Z"))[0]!.plannedEndAt?.toISOString()).toBe("2026-11-01T10:00:00.000Z");
    expect(weeklyScheduleText(eveningSchedule("mardi 7:00 à 10:00")!)).toBe("mardi 19h00 à 22h00");
  });
  it("says what to type in both languages", () => {
    try { parseWeeklySchedule("someday 8pm"); expect.unreachable(); }
    catch (error) { expect((error as WhenError).message).toContain("Try: tuesday 8pm"); expect((error as WhenError).fr).toContain("mardi 20h"); }
  });
  it("offers the evening for a bare morning hour, and leaves 7am and evening hours alone", () => {
    expect(weeklyScheduleText(eveningSchedule("mercredi 7:00")!)).toBe("mercredi 19h00");
    expect(weeklyScheduleText(eveningSchedule("mercredi 07h00; jeudi 20h")!)).toBe("mercredi 19h00; jeudi 20h00");
    expect(eveningSchedule("wednesday 7am")).toBeNull();
    expect(eveningSchedule("wednesday 7pm; thursday 20h; friday 12h")).toBeNull();
    expect(eveningSchedule("off")).toBeNull();
  });
});
