import { describe, expect, it } from "vitest";
import { WhenError, discordStartsIn, discordWhen, formatRaidTime, isValidTimeZone, nextDays, parseRaidTime, readEnd, readStartTime, readWhen, typedRaidTime, typedWhen, whenLabel, zonedTime } from "../src/services/raid-time.js";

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
    const answers = (text: string) => readWhen(text, tz, now).length;
    expect(["friday 7:00", "vendredi 7h", "tomorrow 8:30"].map(answers)).toEqual([2, 2, 2]);
    expect(["friday 7pm", "friday 7am", "friday 19:00", "2027-01-02 07:00", "friday 8", "tonight 7:00"].map(answers)).toEqual([1, 1, 1, 1, 1, 1]);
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

describe("any date, with an optional end", () => {
  const said = (text: string, options = {}) => readWhen(text, tz, now, options).map(when => whenLabel(when, tz, "en", now)).join(" | ");
  it("reads dates the way people write them in English and French", () => {
    for (const text of ["jan 15 8pm", "January 15th at 8 p.m.", "15 janvier 20h", "le 15 janvier 2027 à 20 h", "vendredi le 15 janvier 20h", "8pm jan 15", "15/01 20h", "01/15 8pm", "2027-01-15 20:00"]) {
      expect(said(text), text).toBe("Friday, January 15, 8:00 PM");
    }
    expect(said("next friday 8pm")).toBe("Friday, October 2, 8:00 PM");
    expect(said("vendredi prochain 20h30")).toBe("Friday, October 2, 8:30 PM");
    expect(said("après-demain 20h")).toBe("Saturday, October 3, 8:00 PM");
    // "Next Thursday" on a Thursday is never today; "mar" is mardi, not March.
    expect(said("next thursday 8pm")).toBe("Thursday, October 8, 8:00 PM");
    for (const text of ["mar 20h", "mar 8", "mar 8pm", "mar 8 to 11"]) expect(said(text), text).toMatch(/^Tuesday, October 6, 8:00 PM/);
    for (const text of ["mar 12 8pm", "12 mar 20h", "Mar 12th at 8pm", "12 mars 20h"]) expect(said(text), text).toBe("Friday, March 12, 8:00 PM");
    expect(said("8pm", { date: "Mar 12" })).toBe("Friday, March 12, 8:00 PM");
    // A day already past is next year's, and says so.
    expect(said("sep 30 8pm")).toBe("Thursday, September 30, 2027, 8:00 PM");
  });
  it("reads an end, always after the start", () => {
    expect(said("friday 8pm to 11pm")).toBe("Friday, October 2, 8:00 PM to 11:00 PM");
    expect(said("vendredi 20h à 0h30")).toBe("Friday, October 2, 8:00 PM to 12:30 AM");
    expect(said("friday 8pm until 12:30")).toBe("Friday, October 2, 8:00 PM to 12:30 AM");
    expect(said("de 20h30 à minuit")).toBe("Thursday, October 1, 8:30 PM to 12:00 AM");
    expect(said("friday 8 to 11")).toBe("Friday, October 2, 8:00 PM to 11:00 PM");
    expect(readWhen("friday 8pm to 12:30am", tz, now)[0]!.end!.toISOString()).toBe("2026-10-03T04:30:00.000Z");
  });
  it("offers both halves of the day with their own end, unless only one makes sense", () => {
    expect(said("friday 7:00 to 10:00")).toBe("Friday, October 2, 7:00 PM to 10:00 PM | Friday, October 2, 7:00 AM to 10:00 AM");
    expect(said("friday 7:00 to 10pm")).toBe("Friday, October 2, 7:00 PM to 10:00 PM");
    expect(said("7:00", { date: "2026-10-01" })).toBe("Thursday, October 1, 7:00 PM");
    expect(said("7:00", { date: "2026-10-02" })).toContain(" | ");
  });
  it("keeps the raid's day when only an hour is typed while moving it", () => {
    expect(said("9pm", { sameDay: zonedTime(2026, 10, 10, 20, 0, tz) })).toBe("Saturday, October 10, 9:00 PM");
    expect(said("sunday 9pm", { sameDay: zonedTime(2026, 10, 10, 20, 0, tz) })).toBe("Sunday, October 4, 9:00 PM");
  });
  it("says what to type, in both languages, and never guesses between two days", () => {
    const refused = (text: string, options = {}) => { try { readWhen(text, tz, now, options); return null; } catch (error) { return error instanceof WhenError ? [error.message, error.fr] : null; } };
    expect(refused("05/01 20h")).toEqual([expect.stringContaining("two different days"), expect.stringContaining("deux jours différents")]);
    expect(refused("jan 15")).toEqual([expect.stringContaining("At what time?"), expect.stringContaining("À quelle heure ?")]);
    expect(refused("feb 30 8pm")![0]).toContain("no such day");
    expect(refused("saturday jan 15 8pm")![0]).toContain("Friday, January 15, 2027");
    expect(refused("8pm to 7pm")![1]).toContain("12 heures");
    expect(refused("2026-09-30 20:00")![0]).toContain("already passed");
    expect(refused("8pm", { date: "someday" })).toEqual([expect.stringContaining("Try: jan 15"), expect.stringContaining("Essaie : 15 janvier")]);
    expect(refused("soon")![1]).toContain("Essaie : vendredi 20h");
  });
  it("asks for one time only where an end means nothing, and reads an event's own end", () => {
    expect(() => parseRaidTime("friday 8pm to 11pm", tz, now)).toThrow("only one time");
    const start = zonedTime(2026, 10, 10, 20, 0, tz);
    expect(readEnd("11pm", start, tz, now).toISOString()).toBe("2026-10-11T03:00:00.000Z");
    expect(readEnd("0h30", start, tz, now).toISOString()).toBe("2026-10-11T04:30:00.000Z");
    expect(readEnd("oct 11 9am", start, tz, now).toISOString()).toBe("2026-10-11T13:00:00.000Z");
  });
  it("fills the edit box with text that reads back the same, and shows no end where there is none", () => {
    const start = zonedTime(2026, 10, 9, 20, 0, tz), end = zonedTime(2026, 10, 10, 0, 30, tz);
    for (const lang of ["en", "fr"] as const) for (const when of [{ start, end }, { start, end: null }, { start: zonedTime(2026, 10, 9, 7, 0, tz), end: null }]) expect(readWhen(typedWhen(when, tz, lang), tz, now)).toEqual([when]);
    expect(discordWhen({ start, end: null }, "en")).toBe(`<t:${start.getTime() / 1000}:F> (<t:${start.getTime() / 1000}:R>)`);
    expect(discordWhen({ start, end }, "fr")).toContain(` à <t:${end.getTime() / 1000}:t> `);
    expect(discordStartsIn({ scheduledAt: start }, "en")).toBe(`<t:${start.getTime() / 1000}:R>`);
    expect(discordStartsIn({ scheduledAt: start, plannedEndAt: end }, "en")).toBe(`<t:${start.getTime() / 1000}:R> (<t:${start.getTime() / 1000}:t> to <t:${end.getTime() / 1000}:t>)`);
  });
});
