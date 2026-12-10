import { describe, expect, it } from "vitest";
import { freshUnmatched } from "../src/services/import-followup.js";

// Owner, 10 Dec 2026: the officer channel got the same "Linked raid unavailable" line on every calendar sync.
describe("freshUnmatched", () => {
  const event = { title: "Raid", startsAt: new Date("2026-12-13T01:00:00Z"), reason: "no raid" };
  it("says an unmatched event once a day per guild", () => {
    const now = 1_800_000_000_000;
    expect(freshUnmatched("g-repeat", [event], now)).toHaveLength(1);
    expect(freshUnmatched("g-repeat", [event], now + 60_000)).toHaveLength(0);
    expect(freshUnmatched("g-other", [event], now + 60_000)).toHaveLength(1);
    expect(freshUnmatched("g-repeat", [{ ...event, title: "Other" }], now + 60_000)).toHaveLength(1);
    expect(freshUnmatched("g-repeat", [event], now + 24 * 3_600_000)).toHaveLength(1);
  });
});
