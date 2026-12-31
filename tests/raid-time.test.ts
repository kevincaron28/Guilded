import { describe, expect, it } from "vitest";
import { formatRaidTime, isValidTimeZone, nextDays, parseRaidTime, readStartTime, typedRaidTime, unclearMorning, zonedTime } from "../src/services/raid-time.js";

const tz = "America/Toronto";
// Thursday 2026-10-01, 15:00 in Toronto (19:00 UTC, EDT = UTC-4).
const now = new Date("2026-10-01T19:00:00Z");
const iso = (text: string) => parseRaidTime(text, tz, now).toISOString();

describe("friendly raid times", () => {
  it("reads a time alone as today, or tomorrow once it has passed", () => {
    expect(iso("8pm")).toBe("2026-10-02T00:00:00.000Z");
    expect(iso("20:00")).toBe("2026-10-02T00:00:00.000Z");
    expect(iso("20h30")).toBe("2026-10-02T00:30:00.000Z");
    expect(iso("9am")).toBe("2026-10-02T13:00:00.000Z");
  });

  it("understands tonight / tomorrow in English and French", () => {
    expect(iso("tonight 8pm")).toBe("2026-10-02T00:00:00.000Z");
    expect(iso("ce soir 20h")).toBe("2026-10-02T00:00:00.000Z");
    expect(iso("tomorrow 9:30pm")).toBe("2026-10-03T01:30:00.000Z");
    expect(iso("demain 21h")).toBe("2026-10-03T01:00:00.000Z");
  });

  it("reads weekdays as the next one, and treats a bare 8 as evening", () => {
    expect(iso("friday 8pm")).toBe("2026-10-03T00:00:00.000Z");
    expect(iso("vendredi 20h")).toBe("2026-10-03T00:00:00.000Z");
    expect(iso("thu 8")).toBe("2026-10-02T00:00:00.000Z");
    expect(iso("thursday 2pm")).toBe("2026-10-08T18:00:00.000Z");
    expect(iso("friday at 8pm")).toBe("2026-10-03T00:00:00.000Z");
  });

  it("reads calendar dates in the guild timezone, and exact ISO as-is", () => {
    expect(iso("2026-10-03 20:00")).toBe("2026-10-04T00:00:00.000Z");
    expect(iso("2026-12-03 20:00")).toBe("2026-12-04T01:00:00.000Z");
    expect(iso("2026-10-03T20:00:00-04:00")).toBe("2026-10-04T00:00:00.000Z");
  });

  it("handles the daylight-saving switch", () => {
    // 2026-11-01 is the fall-back day in Toronto.
    expect(zonedTime(2026, 11, 1, 20, 0, tz).toISOString()).toBe("2026-11-02T01:00:00.000Z");
  });

  it("reads a picked suggestion's label as what was typed before the arrow", () => {
    expect(iso("friday 8pm → Fri, Oct 2, 20:00")).toBe("2026-10-03T00:00:00.000Z");
    expect(iso("tomorrow 9:30pm → Fri, Oct 2, 21:30")).toBe("2026-10-03T01:30:00.000Z");
  });

  it("gives examples when it can't read the input", () => {
    expect(() => parseRaidTime("next week sometime", tz, now)).toThrow("Try: friday 8pm");
  });

  it("validates timezones and formats labels", () => {
    expect(isValidTimeZone("America/Toronto")).toBe(true);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
    expect(formatRaidTime(new Date("2026-10-03T00:00:00Z"), tz)).toContain("20:00");
  });
});

describe("times typed in the raid forms", () => {
  it("reads the usual ways to write a time, and says when the morning is a guess", () => {
    for (const text of ["7pm", "7 pm", "7 p.m.", "19:00", "19h", "19 h", "19 h 00", "7"]) expect(readStartTime(text), text).toEqual({ hour: 19, minute: 0, unclear: false });
    for (const text of ["7:00", "07:00", "7h", "7 h 00"]) expect(readStartTime(text), text).toEqual({ hour: 7, minute: 0, unclear: true });
    expect(readStartTime("7 am")).toEqual({ hour: 7, minute: 0, unclear: false });
    expect(readStartTime("12:30")).toEqual({ hour: 12, minute: 30, unclear: false });
    for (const text of ["", "soon", "25:00", "7:75"]) expect(readStartTime(text), text).toBeNull();
  });
  it("asks about a typed day with a bare morning hour, never about a full date", () => {
    expect(["friday 7:00", "vendredi 7h", "tomorrow 8:30"].map(unclearMorning)).toEqual([true, true, true]);
    expect(["friday 7pm", "friday 7am", "friday 19:00", "2027-01-02 07:00", "friday 8"].map(unclearMorning)).toEqual([false, false, false, false, false]);
  });
  it("fills a date box with text it can read back", () => {
    const date = zonedTime(2026, 11, 1, 20, 30, tz);
    expect(typedRaidTime(date, tz)).toBe("2026-11-01 20:30");
    expect(iso(typedRaidTime(date, tz))).toBe(date.toISOString());
  });
  it("lists the next days in the server's time zone, named in both languages, across a month's end", () => {
    // 03:00 UTC on 1 October is still 30 September in Toronto.
    const late = new Date("2026-10-01T03:00:00Z");
    expect(nextDays(tz, 3, "en", late)).toEqual([{ value: "2026-09-30", label: "Today · Wednesday, September 30" }, { value: "2026-10-01", label: "Tomorrow · Thursday, October 1" }, { value: "2026-10-02", label: "Friday, October 2" }]);
    expect(nextDays(tz, 3, "fr", late).map(day => day.label)).toEqual(["Aujourd'hui · mercredi 30 septembre", "Demain · jeudi 1er octobre", "Vendredi 2 octobre"]);
  });
});
