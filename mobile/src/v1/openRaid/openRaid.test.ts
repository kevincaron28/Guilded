import { describe, expect, it } from "vitest";
import { hoursText, openRaidBody, parseOpenRaidAnswer, parseOpenRaidForm } from "./openRaid";

const form = { refusal: null, raids: [{ id: "barrow", name: "Barrow Deeps", size: 10, tanks: 2, healers: 2, dps: 6 }, { id: 4 }], loot: [{ id: "SOFT_RES", name: "Soft reserve" }], defaultLoot: "SOFT_RES",
  days: [{ value: "2027-01-02", label: "Tomorrow · Saturday" }], timeZone: "America/Toronto" };

describe("posting an open raid from the phone", () => {
  it("reads the bot's form, and nothing from a bot without it", () => {
    expect(parseOpenRaidForm(form)).toMatchObject({ raids: [{ id: "barrow", name: "Barrow Deeps", size: 10 }], defaultLoot: "SOFT_RES", refusal: null });
    expect(parseOpenRaidForm(null)).toBeNull();
    expect(parseOpenRaidForm({ raids: [], days: [] })).toBeNull();
    expect(parseOpenRaidForm({ ...form, refusal: "Only Raid Leaders post raids here." })!.refusal).toContain("Raid Leaders");
  });
  it("sends the day, the hours with an end, the loot and a note only when there is one", () => {
    expect(hoursText(" 20:00 ", "")).toBe("20:00");
    expect(openRaidBody({ raid: "barrow", day: "2027-01-02", start: "8pm", end: "11pm", loot: "SOFT_RES", note: " " })).toEqual({ raid: "barrow", day: "2027-01-02", time: "8pm to 11pm", loot: "SOFT_RES" });
    expect(openRaidBody({ raid: "barrow", day: "2027-01-02", start: "7:00", end: "", loot: "SOFT_RES", note: "alts", half: "pm" })).toMatchObject({ time: "7:00", note: "alts", half: "pm" });
  });
  it("tells a posted raid from the morning or evening question", () => {
    expect(parseOpenRaidAnswer({ ok: true, raid: { id: "r1", title: "Barrow Deeps", at: "2027-01-03T01:00:00.000Z", end: null } })).toEqual({ kind: "posted", raid: { id: "r1", title: "Barrow Deeps", at: "2027-01-03T01:00:00.000Z", end: null } });
    expect(parseOpenRaidAnswer({ ask: [{ half: "pm", label: "7:00 PM" }, { half: "am", label: "7:00 AM" }, { half: "x", label: "?" }] })).toEqual({ kind: "ask", choices: [{ half: "pm", label: "7:00 PM" }, { half: "am", label: "7:00 AM" }] });
    expect(parseOpenRaidAnswer({})).toBeNull();
  });
});
