import { describe, expect, it } from "vitest";
import { isOpen, newPollBody, nextPicks, parsePolls, share } from "./pollData";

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
