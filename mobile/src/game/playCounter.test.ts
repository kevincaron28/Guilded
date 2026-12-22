import { describe, expect, it, vi } from "vitest";
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { extra: { variant: "game" } } } }));
import { addToQueue, localDay, openEvents } from "./playCounter";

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

  it("uses the phone's local date", () => {
    expect(localDay(new Date(2027, 0, 5, 23, 59))).toBe("2027-01-05");
  });
});
