import { describe, expect, it } from "vitest";
import { cameCount, parseRaidRecap, recapFresh, sampleRecap } from "./recap";

const NOW = Date.parse("2026-12-11T15:00:00Z");

describe("raid recap", () => {
  it("reads the bot's answer and drops what it cannot use", () => {
    const recap = parseRaidRecap({ recap: {
      id: "r1", title: "Molten Core", endedAt: "2026-12-10T03:40:00.000Z",
      bosses: [{ name: "Lucifron", killed: true }, { name: 5 }, { name: "Magmadar" }],
      attendance: { present: 18, late: "2", benched: 1, absent: -3 }, me: "LATE",
      loot: [{ item: "Robe", to: "Mira", amount: 120, boss: "Lucifron", mine: false }, { item: "No owner" }, { item: "Legs", to: "Me", amount: 80, boss: null, mine: true }]
    } });
    expect(recap).toEqual({
      id: "r1", title: "Molten Core", endedAt: "2026-12-10T03:40:00.000Z",
      bosses: [{ name: "Lucifron", killed: true }, { name: "Magmadar", killed: false }],
      attendance: { present: 18, late: 0, benched: 1, absent: 0 }, me: "LATE",
      loot: [{ item: "Robe", to: "Mira", amount: 120, boss: "Lucifron", mine: false }, { item: "Legs", to: "Me", amount: 80, boss: null, mine: true }]
    });
    expect(cameCount(recap!)).toBe(19);
  });
  it("has no recap for an empty or broken answer", () => {
    expect(parseRaidRecap({ recap: null })).toBeNull();
    expect(parseRaidRecap(null)).toBeNull();
    expect(parseRaidRecap({ recap: { id: "r", title: "T", endedAt: "last night" } })).toBeNull();
    expect(parseRaidRecap({ recap: { id: "r", title: "T", endedAt: "2026-12-10T03:40:00Z", me: "HERO" } })?.me).toBeNull();
  });
  it("is shown for two days after the raid", () => {
    const at = (hoursAgo: number) => ({ ...sampleRecap(NOW), endedAt: new Date(NOW - hoursAgo * 3_600_000).toISOString() });
    expect(recapFresh(at(10), NOW)).toBe(true);
    expect(recapFresh(at(47), NOW)).toBe(true);
    expect(recapFresh(at(49), NOW)).toBe(false);
    expect(recapFresh(at(-5), NOW)).toBe(false);
    expect(recapFresh(null, NOW)).toBe(false);
  });
});
