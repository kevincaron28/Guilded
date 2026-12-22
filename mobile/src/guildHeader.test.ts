import { describe, expect, it } from "vitest";
import { OLD_AFTER_MS, isOldData, parseServerParts, partFor, rememberPart } from "./guildHeader";

describe("guild header (page review 16)", () => {
  it("counts the guild copy as old after an hour", () => {
    expect(isOldData(null, 10)).toBe(false);
    expect(isOldData(1000, 1000 + OLD_AFTER_MS)).toBe(false);
    expect(isOldData(1000, 1001 + OLD_AFTER_MS)).toBe(true);
  });
  // Discord ids are too long to be array indexes, so a stored map keeps them in the order they were written.
  it("remembers the part open on each server, newest last", () => {
    let parts = rememberPart({}, "111111111111111111", "bank");
    parts = rememberPart(parts, "222222222222222222", "map");
    parts = rememberPart(parts, "111111111111111111", "polls");
    expect(parts).toEqual({ "222222222222222222": "map", "111111111111111111": "polls" });
    expect(Object.keys(parts)).toEqual(["222222222222222222", "111111111111111111"]);
  });
  it("keeps only a few servers", () => {
    let parts = {};
    for (let i = 0; i < 12; i++) parts = rememberPart(parts, `1000000000000000${String(i).padStart(2, "0")}`, "bank");
    expect(Object.keys(parts)).toHaveLength(8);
  });
  it("opens a remembered part only when the app still knows it", () => {
    const parts = { "111111111111111111": "bank", "222222222222222222": "gone" };
    const known = ["raids", "bank"] as const;
    expect(partFor(parts, "111111111111111111", known, "raids")).toBe("bank");
    expect(partFor(parts, "222222222222222222", known, "raids")).toBe("raids");
    expect(partFor(parts, "333333333333333333", known, "raids")).toBe("raids");
  });
  it("reads only well-formed stored parts", () => {
    expect(parseServerParts("not json")).toEqual({});
    expect(parseServerParts("[]")).toEqual({});
    expect(parseServerParts(JSON.stringify({ "123456": "bank", bad: "map", "654321": 5 }))).toEqual({ "123456": "bank" });
  });
});
