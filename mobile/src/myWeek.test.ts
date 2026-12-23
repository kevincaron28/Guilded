import { describe, expect, it } from "vitest";
import { addLine, leftFirst, quickLines, readTicks, tick, weekReminderAt, weekReminderBody } from "./myWeek";

describe("My week (page review 17)", () => {
  const now = Date.parse("2026-12-22T12:00:00Z");
  it("keeps a finished week's count, newest first, four at most", () => {
    let week = readTicks("", now, "na");
    week = tick(tick(week, "Onyxia"), "Molten Core");
    let raw = JSON.stringify({ ...week, total: 3 });
    let next = readTicks(raw, week.until + 1000, "na");
    expect(next.done).toEqual([]);
    expect(next.history).toEqual([{ until: week.until, done: 2, total: 3 }]);
    // Reading again in the same new week adds nothing twice.
    expect(readTicks(JSON.stringify(next), week.until + 2000, "na").history).toHaveLength(1);
    for (let i = 0; i < 6; i++) { raw = JSON.stringify({ ...next, done: ["Onyxia"], total: 2 }); next = readTicks(raw, next.until + 1000, "na"); }
    expect(next.history).toHaveLength(4);
    expect(next.history?.[0]).toEqual({ until: expect.any(Number), done: 1, total: 2 });
  });
  it("keeps the reminder switch and drops broken history", () => {
    const week = readTicks(JSON.stringify({ until: 1, done: [], extra: [], remind: true, history: [{ until: 1, done: 5, total: 2 }, "x"] }), now, "na");
    expect(week.remind).toBe(true);
    expect(week.history).toEqual([]);
  });
  it("puts what is left first", () => {
    expect(leftFirst([{ line: "a", done: true }, { line: "b", done: false }, { line: "c", done: true }, { line: "d", done: false }]).map((l) => l.line)).toEqual(["b", "d", "a", "c"]);
  });
  it("offers quick lines that are not on the list yet", () => {
    const week = addLine(readTicks("", now, "na"), "world boss");
    expect(quickLines("en", week, ["Onyxia", "world boss"])).toEqual(["Weekly quest", "Dungeon run", "Profession cooldown"]);
    expect(quickLines("fr", readTicks("", now, "na"), [])).toHaveLength(4);
  });
  it("reminds at 7 p.m. the evening before reset, only while that is ahead", () => {
    const reset = new Date(2026, 11, 29, 10, 0, 0).getTime();
    expect(weekReminderAt(reset, new Date(2026, 11, 27).getTime())).toBe(new Date(2026, 11, 28, 19, 0, 0).getTime());
    expect(weekReminderAt(reset, new Date(2026, 11, 28, 20).getTime())).toBeNull();
  });
  it("lists what is still unticked in the reminder", () => {
    expect(weekReminderBody([{ line: "Onyxia", done: false }, { line: "MC", done: true }], "en")).toBe("Before tomorrow's reset: Onyxia.");
    expect(weekReminderBody([{ line: "MC", done: true }], "en")).toBeNull();
    const many = ["a", "b", "c", "d", "e", "f"].map((line) => ({ line, done: false }));
    expect(weekReminderBody(many, "fr")).toBe("Avant la remise à zéro de demain : a, b, c, d et 2 autres.");
  });
});
