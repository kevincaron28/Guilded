import { describe, expect, it } from "vitest";
import { countdown, parseRaidPrep, timeToIso } from "./prep";

describe("raid prep answers", () => {
  it("keeps good rows and drops bad ones", () => {
    const parsed = parseRaidPrep({
      attunements: ["Onyxia's Lair", 3],
      characters: [{ name: "Mira", className: "Mage", isMain: true, done: ["Onyxia's Lair"], missing: ["Hyjal Summit", 4] }, { className: "x" }],
      buffs: [{ id: "ONYXIA", label: { en: "Onyxia" } }, { label: {} }],
      drops: [{ id: "d1", buff: "ONYXIA", label: { en: "Onyxia", fr: "Onyxia" }, at: "2026-12-08T20:15:00Z", location: "Stormwind", mine: true }, { id: "d2", at: "nope" }],
      officerMissing: [{ name: "Borin", role: "DPS", missing: ["Hyjal Summit"] }, { role: "x" }]
    });
    expect(parsed?.attunements).toEqual(["Onyxia's Lair"]);
    expect(parsed?.characters).toEqual([{ name: "Mira", className: "Mage", isMain: true, done: ["Onyxia's Lair"], missing: ["Hyjal Summit"] }]);
    expect(parsed?.buffs).toEqual([{ id: "ONYXIA", label: { en: "Onyxia", fr: "Onyxia" } }]);
    expect(parsed?.drops.map((d) => d.id)).toEqual(["d1"]);
    expect(parsed?.officerMissing).toEqual([{ name: "Borin", role: "DPS", missing: ["Hyjal Summit"] }]);
    expect(parseRaidPrep({ officerMissing: null, attunements: [], characters: [] })?.officerMissing).toBeNull();
    expect(parseRaidPrep(null)).toBeNull();
  });
});

describe("countdown", () => {
  const at = "2026-12-08T20:00:00Z";
  const base = Date.parse(at);
  it("counts down in hours, minutes and seconds, in both languages", () => {
    expect(countdown(at, base - (2 * 3600 + 5 * 60) * 1000, "en")).toBe("in 2 h 05 min");
    expect(countdown(at, base - (4 * 60 + 9) * 1000, "fr")).toBe("dans 4 min 09 s");
    expect(countdown(at, base - 30_000, "en")).toBe("in 30 s");
    expect(countdown(at, base + 1000, "fr")).toBe("maintenant");
  });
});

describe("timeToIso", () => {
  it("reads 20:15 or 20h15 as the next such time, and refuses anything else", () => {
    const now = new Date(2026, 11, 8, 12, 0, 0).getTime();
    expect(new Date(timeToIso("20:15", now)!).getHours()).toBe(20);
    expect(Date.parse(timeToIso("20h15", now)!)).toBeGreaterThan(now);
    expect(Date.parse(timeToIso("08:00", now)!)).toBeGreaterThan(now);
    expect(timeToIso("25:00", now)).toBeNull();
    expect(timeToIso("soon", now)).toBeNull();
  });
});
