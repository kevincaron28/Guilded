import { describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
import { WEEKLY_CHEST, WEEKLY_HARDER, createWeeklyRun, finishWeekly, parseWeekly, weekKey, weeklySeed } from "./weeklyCrypt";
import { choose, createDailyRun, scoreOf, step } from "../play/engine";
import { newAccount } from "../campaign/account";

describe("Trash Pull weekly crypt", () => {
  it("turns on Monday with the Dungeon day (10:00 UTC)", () => {
    expect(weekKey(new Date("2027-01-11T12:00:00Z"))).toBe("2027-01-11"); // Monday after 10:00
    expect(weekKey(new Date("2027-01-11T09:00:00Z"))).toBe("2027-01-04"); // still Sunday's Dungeon day
    expect(weekKey(new Date("2027-01-17T23:00:00Z"))).toBe("2027-01-11");
    expect(weeklySeed("2027-01-11")).toBe(weeklySeed("2027-01-11"));
    expect(weeklySeed("2027-01-11")).not.toBe(weeklySeed("2027-01-18"));
  });

  it("is the week's rush, tougher than the same seed's daily crypt", () => {
    const week = "2027-01-11";
    const weekly = createWeeklyRun(week, "mage"), daily = createDailyRun(weeklySeed(week), "mage");
    expect(weekly.mods.foeHp).toBe(daily.mods.foeHp + WEEKLY_HARDER.foeHp);
    expect(weekly.mods.bossHp).toBe(daily.mods.bossHp + WEEKLY_HARDER.bossHp);
    expect(weekly.rush?.omen).toBe(daily.rush?.omen);
    let run = weekly;
    for (let n = 0; n < 30 * 90 && run.phase !== "done"; n++) run = run.phase === "levelup" ? choose(run, 0) : step(run, (n >> 5) % 16 + 1);
    expect(run.phase).toBe("done");
    expect(scoreOf(run)).toBeGreaterThanOrEqual(0);
  });

  it("pays the chest once a week, keeps the best, and ignores a run quit at once", () => {
    let rec = parseWeekly(null, "2027-01-11");
    const quit = finishWeekly(rec, newAccount(), 0);
    expect(quit.embers).toBe(0);
    let out = finishWeekly(rec, newAccount(), 1200);
    expect(out.embers).toBe(WEEKLY_CHEST);
    expect(out.account.embers).toBe(WEEKLY_CHEST);
    rec = out.record;
    out = finishWeekly(rec, out.account, 900);
    expect(out.embers).toBe(0);
    expect(out.record.best).toBe(1200);
    expect(parseWeekly({ week: "2027-01-04", best: 5000, chest: true }, "2027-01-11")).toEqual({ week: "2027-01-11", best: 0, chest: false });
  });
});
