import { describe, expect, it } from "vitest";
import { fillKnownGuilds } from "../src/services/card-known-guilds.js";

const NOW = new Date("2026-12-13T22:00:00Z");

describe("guild names for the run card from other uploads", () => {
  it("fills a full-named player with no guild from the newest public row, never a first name alone or a known guild", async () => {
    let asked: unknown;
    const db = { publicRunPlayer: { findMany: async (query: unknown) => {
      asked = query;
      return [
        { character: "Zaraveil", displayName: "Zaraveil Thesoulbound", guild: "Never Say Die Records" },
        { character: "Zaraveil Thesoulbound", displayName: null, guild: "Older Guild" },
        { character: "Milk Sláp", displayName: null, guild: "BIack Sabbath" }
      ];
    } } };
    const details = [
      { character: "Zaraveil Thesoulbound", deaths: 0, presentSec: 1, points: 0 },
      { character: "Milk", deaths: 0, presentSec: 1, points: 0 },
      { character: "Pogneux Deku", guild: "Québec Gold", deaths: 0, presentSec: 1, points: 0 },
      { character: "Solo", deaths: 0, presentSec: 1, points: 0 }
    ];
    const filled = await fillKnownGuilds(db as never, [{ playerDetails: details, fullNames: { Milk: "Milk Sláp" } }], NOW);
    expect(filled).toBe(2);
    expect(details.map((d) => (d as { guild?: string }).guild)).toEqual(["Never Say Die Records", "BIack Sabbath", "Québec Gold", undefined]);
    expect(JSON.stringify(asked)).not.toContain("Solo");
  });

  it("asks nothing when every player has a guild, and survives a failed read", async () => {
    let calls = 0;
    const db = { publicRunPlayer: { findMany: async () => { calls++; throw new Error("down"); } } };
    expect(await fillKnownGuilds(db as never, [{ playerDetails: [{ character: "A B", guild: "X", deaths: 0, presentSec: 1, points: 0 }] }], NOW)).toBe(0);
    expect(calls).toBe(0);
    expect(await fillKnownGuilds(db as never, [{ playerDetails: [{ character: "A B", deaths: 0, presentSec: 1, points: 0 }] }], NOW)).toBe(0);
    expect(calls).toBe(1);
  });
});
