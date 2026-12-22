import { describe, expect, it } from "vitest";
import { CLOSE_CHOICES, closesIn, isOpen, newPollBody, nextPicks, nightOptions, notVotedFirst, parsePolls, share, winners } from "./pollData";

const row = { id: "p1", question: "Raid night?", options: ["Fri", "Sat"], maxChoices: 1, closed: false, closesAt: null, createdAt: "2026-12-08T00:00:00Z", counts: [2, 1], total: 3, mine: [1] };

describe("poll data", () => {
  it("reads polls and drops broken rows", () => {
    expect(parsePolls({ polls: [row, { id: "x" }, { ...row, options: ["only"] }] })).toEqual([row]);
    expect(parsePolls({})).toBeNull();
    expect(parsePolls({ polls: [{ ...row, counts: [1], mine: [9] }] })?.[0]).toMatchObject({ counts: [1, 0], mine: [] });
  });
  it("tells open from closed, including a passed closing time", () => {
    const poll = parsePolls({ polls: [row] })![0]!;
    expect(isOpen(poll)).toBe(true);
    expect(isOpen({ ...poll, closed: true })).toBe(false);
    expect(isOpen({ ...poll, closesAt: "2020-01-01T00:00:00Z" })).toBe(false);
  });
  it("picks: single replaces, multiple toggles and stops at the limit", () => {
    expect(nextPicks({ maxChoices: 1 }, [0], 2)).toEqual([2]);
    expect(nextPicks({ maxChoices: 2 }, [2], 0)).toEqual([0, 2]);
    expect(nextPicks({ maxChoices: 2 }, [0, 2], 1)).toBeNull();
    expect(nextPicks({ maxChoices: 2 }, [0, 2], 0)).toEqual([2]);
  });
  it("shares", () => { expect(share(1, 3)).toBe(33); expect(share(0, 0)).toBe(0); });
  it("builds the new poll body only when valid", () => {
    expect(newPollBody("1", { question: " Which? ", options: ["A", " B ", ""], hours: "24", multi: true })).toEqual({ guildDiscordId: "1", question: "Which?", options: ["A", "B"], closesInHours: 24, multi: false });
    expect(newPollBody("1", { question: "Which?", options: ["A", "a"], hours: "", multi: false })).toBeNull();
    expect(newPollBody("1", { question: "ab", options: ["A", "B"], hours: "", multi: false })).toBeNull();
    expect(newPollBody("1", { question: "Which?", options: ["A", "B"], hours: "9999", multi: false })).toBeNull();
    expect(newPollBody("1", { question: "Which?", options: ["A", "B", "C"], hours: "", multi: true })?.multi).toBe(true);
  });
});

describe("page review 13 helpers", () => {
  const poll = (id: string, mine: number[], counts = [0, 0]) => ({ id, question: "q", options: ["a", "b"], maxChoices: 1, closed: false, closesAt: null, createdAt: "", counts, total: counts.reduce((a, b) => a + b, 0), mine });
  it("puts polls I have not voted in first", () => {
    expect(notVotedFirst([poll("1", [0]), poll("2", []), poll("3", [1]), poll("4", [])]).map((p) => p.id)).toEqual(["2", "4", "1", "3"]);
  });
  it("finds the winner, a tie, or none", () => {
    expect(winners(poll("1", [], [3, 5]))).toEqual([1]);
    expect(winners(poll("1", [], [4, 4]))).toEqual([0, 1]);
    expect(winners(poll("1", [], [0, 0]))).toEqual([]);
  });
  it("counts down to the close", () => {
    const now = Date.parse("2026-12-22T12:00:00Z");
    expect(closesIn("2026-12-22T12:20:00Z", now)).toEqual({ n: 20, unit: "min", soon: true });
    expect(closesIn("2026-12-22T15:00:00Z", now)).toEqual({ n: 3, unit: "h", soon: true });
    expect(closesIn("2026-12-23T18:00:00Z", now)).toEqual({ n: 30, unit: "h", soon: false });
    expect(closesIn("2026-12-27T12:00:00Z", now)).toEqual({ n: 5, unit: "d", soon: false });
    expect(closesIn("2026-12-21T12:00:00Z", now)).toBeNull();
    expect(closesIn(null, now)).toBeNull();
  });
  it("offers close times and the weekdays", () => {
    expect(CLOSE_CHOICES).toEqual([24, 72, 168, 0]);
    expect(nightOptions("en")).toHaveLength(7);
    expect(nightOptions("fr")[0]).toBe("Lundi");
  });
});
