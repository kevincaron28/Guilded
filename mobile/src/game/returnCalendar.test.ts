import { describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { CALENDAR_EMBERS, calendarToday, claimCalendar, parseCalendar } from "./returnCalendar";
import { newAccount, parseAccount } from "../campaign/account";

describe("Trash Pull 7-day return calendar", () => {
  it("pays one claim a day, in order, and starts over after day 7", () => {
    let a = newAccount();
    expect(calendarToday(a.calendar, "2027-01-12")).toEqual({ day: 1, embers: 10, open: true });
    a = claimCalendar(a, "2027-01-12").account;
    expect(a.embers).toBe(10);
    expect(calendarToday(a.calendar, "2027-01-12")).toEqual({ day: 1, embers: 10, open: false });
    expect(claimCalendar(a, "2027-01-12").embers).toBe(0);
    // a missed day takes nothing away
    a = claimCalendar(a, "2027-01-15").account;
    expect(calendarToday(a.calendar, "2027-01-15").day).toBe(2);
    for (let d = 16; d <= 20; d++) a = claimCalendar(a, `2027-01-${d}`).account;
    expect(a.embers).toBe(CALENDAR_EMBERS.reduce((n, e) => n + e, 0));
    expect(calendarToday(a.calendar, "2027-01-21")).toEqual({ day: 1, embers: 10, open: true });
  });

  it("survives a save and drops a bad record", () => {
    const a = claimCalendar(newAccount(), "2027-01-12").account;
    expect(parseAccount(JSON.stringify(a)).calendar).toEqual({ claimed: 1, last: "2027-01-12" });
    expect(parseCalendar({ claimed: -1, last: "2027-01-12" })).toBeNull();
    expect(parseCalendar({ claimed: 2, last: "today" })).toBeNull();
  });
});
