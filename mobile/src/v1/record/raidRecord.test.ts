import { describe, expect, it } from "vitest";
import { myLootRanks, parseRaidRecord, percentText } from "./raidRecord";

describe("raid record parsing", () => {
  it("reads a full answer and rejects a foreign shape", () => {
    expect(parseRaidRecord({ nope: 1 })).toBeNull();
    expect(parseRaidRecord(null)).toBeNull();
    const record = parseRaidRecord({
      attendance: { last4Weeks: { rate: 0.5, raids: 2 }, last3Months: { rate: 2, raids: 3 }, season: null, present: 1, streak: 4 },
      habits: { noShows: 1 }, raids: [{ id: "r1", title: "MC", at: "2026-12-05T20:00:00Z", status: "WEIRD", late: true }, { title: "no id" }],
      loot: [{ id: "l1", item: "Sulfuras", raid: null }, { id: "l2" }], points: { pools: [{ name: "Core A", ep: 10, gp: 5, pr: 2 }] }
    })!;
    expect(record.attendance.last3Months.rate).toBe(1);
    expect(record.attendance.season).toBeNull();
    expect(record.raids).toEqual([{ id: "r1", title: "MC", at: "2026-12-05T20:00:00Z", status: "NOT_RECORDED", answered: null, late: true, noShow: false }]);
    expect(record.loot).toHaveLength(1);
    expect(record.points).toEqual({ method: "EPGP", pools: [{ name: "Core A", ep: 10, gp: 5, pr: 2 }] });
  });
  it("shows percentages", () => { expect(percentText(0.756)).toBe("76%"); expect(percentText(null)).toBe("-"); });
});

describe("my loot priority rank (page review 3)", () => {
  it("finds me in each team's order", () => {
    expect(myLootRanks([
      { name: "Core A", rows: [{ rank: 1, me: false }, { rank: 2, me: false }, { rank: 3, me: false }, { rank: 4, me: true }] },
      { name: "Core B", rows: [{ rank: 1, me: false }] }
    ])).toEqual([{ core: "Core A", rank: 4, of: 4 }]);
  });
});
