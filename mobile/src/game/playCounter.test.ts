import { describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { variant: "game" } } } }));
import { ZONES } from "../campaign/content";
import { addToQueue, fightEvents, localDay, openEvents } from "./playCounter";

describe("Trash Pull play counter on the phone", () => {
  it("counts a first open, the day-1 and day-7 returns, and one open a day", () => {
    expect(openEvents(null, null, "2027-01-12")).toEqual(["new", "open"]);
    expect(openEvents("2027-01-12", "2027-01-12", "2027-01-12")).toEqual([]);
    expect(openEvents("2027-01-12", "2027-01-12", "2027-01-13")).toEqual(["open", "d1"]);
    expect(openEvents("2027-01-12", "2027-01-15", "2027-01-19")).toEqual(["open", "d7"]);
    expect(openEvents("2027-01-12", "2027-01-15", "2027-01-16")).toEqual(["open"]);
  });

  it("adds to the queue and caps each event", () => {
    expect(addToQueue({ open: 1 }, ["open", "camp_win"])).toEqual({ open: 2, camp_win: 1 });
    expect(addToQueue({ open: 200 }, ["open"])).toEqual({ open: 200 });
  });

  it("counts a fight with its zone, and only a phone's very first win as the first win", () => {
    const first = { won: true, zone: 0, stage: 0, hard: false, firstEver: true };
    expect(fightEvents(first)).toEqual(["camp_win", "camp_win_z1", "camp_first_win"]);
    expect(fightEvents({ ...first, firstEver: false })).toEqual(["camp_win", "camp_win_z1"]);
    expect(fightEvents({ ...first, won: false })).toEqual(["camp_loss", "camp_loss_z1"]);
    expect(fightEvents({ won: false, zone: 7, stage: 4, hard: false, firstEver: false })).toEqual(["camp_loss", "camp_loss_z8"]);
    // Heroic and keyed fights say nothing about where the road is too hard; a raid is not on the road
    expect(fightEvents({ won: false, zone: 2, stage: 4, hard: true, firstEver: false })).toEqual(["camp_loss"]);
    expect(fightEvents({ won: false, zone: -1, stage: 0, hard: false, firstEver: false })).toEqual(["camp_loss"]);
  });

  it("has a name for every zone of the road", () => {
    expect(ZONES).toHaveLength(8);
    expect(ZONES.map((_, zone) => fightEvents({ won: false, zone, stage: 0, hard: false, firstEver: false })[1])).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((z) => `camp_loss_z${z}`));
  });

  it("uses the phone's local date", () => {
    expect(localDay(new Date(2027, 0, 5, 23, 59))).toBe("2027-01-05");
  });
});
