import { describe, expect, it } from "vitest";
import { currentStreak, parseStreakPaid, payStreak } from "./streakRewards";
import { newAccount, parseAccount } from "../campaign/account";
import { previousDay } from "../play/engine";

const run = (last: string, n: number): string[] => { const out: string[] = []; let at = last; for (let i = 0; i < n; i++) { out.push(at); at = previousDay(at); } return out; };

describe("Trash Pull crypt streak rewards", () => {
  it("finds the streak alive today, or yesterday's when today isn't played yet", () => {
    expect(currentStreak(run("2027-01-12", 4), "2027-01-12", previousDay)).toEqual({ start: "2027-01-09", length: 4 });
    expect(currentStreak(run("2027-01-11", 3), "2027-01-12", previousDay)).toEqual({ start: "2027-01-09", length: 3 });
    expect(currentStreak(run("2027-01-10", 3), "2027-01-12", previousDay)).toBeNull();
  });

  it("pays each milestone once per streak", () => {
    const first = payStreak(newAccount(), run("2027-01-12", 3), "2027-01-12", previousDay);
    expect(first.paid).toEqual([{ days: 3, embers: 25 }]);
    expect(first.account.embers).toBe(25);
    const again = payStreak(first.account, run("2027-01-12", 3), "2027-01-12", previousDay);
    expect(again.paid).toEqual([]);
    expect(again.account).toBe(first.account);
    const week = payStreak(first.account, run("2027-01-16", 7), "2027-01-16", previousDay);
    expect(week.paid).toEqual([{ days: 7, embers: 60 }]);
    expect(week.account.embers).toBe(85);
  });

  it("starts over after a broken streak, and pays every milestone reached at once", () => {
    const old = { ...newAccount(), streakPaid: { start: "2026-12-01", got: [3, 7] } };
    const fresh = payStreak(old, run("2027-01-14", 14), "2027-01-14", previousDay);
    expect(fresh.paid.map((p) => p.days)).toEqual([3, 7, 14]);
    expect(fresh.account.streakPaid).toEqual({ start: "2027-01-01", got: [3, 7, 14] });
  });

  it("keeps the record through a save and drops a bad one", () => {
    const saved = parseAccount(JSON.stringify({ ...newAccount(), streakPaid: { start: "2027-01-01", got: [3, 3, 9] } }));
    expect(saved.streakPaid).toEqual({ start: "2027-01-01", got: [3] });
    expect(parseStreakPaid({ start: "soon", got: [] })).toBeNull();
    expect(parseAccount(JSON.stringify(newAccount())).streakPaid).toBeUndefined();
  });
});
