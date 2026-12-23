import { describe, expect, it } from "vitest";
import { mapRate, searchPvp, worldLine } from "./pvpView";

describe("PvP board view (page review 21)", () => {
  it("searches a name or a guild", () => {
    const rows = [{ name: "Aelira", guild: "Quebec Gold" }, { name: "Borin", guild: null }];
    expect(searchPvp(rows, "gold").map((r) => r.name)).toEqual(["Aelira"]);
    expect(searchPvp(rows, " bor ").map((r) => r.name)).toEqual(["Borin"]);
    expect(searchPvp(rows, "")).toHaveLength(2);
  });
  it("shows kill/death, defends and helps", () => {
    expect(worldLine({ kills: 16, deaths: 5, defends: 4, helped: 1 }, "en")).toBe("K/D 3.2 · 4 defends · 1 help");
    expect(worldLine({ kills: 3, deaths: 0, defends: 0, helped: 2 }, "fr")).toBe("K/D 3 · 2 aides");
  });
  it("gives a map's win rate", () => {
    expect(mapRate({ games: 4, wins: 3 })).toBe(0.75);
    expect(mapRate({ games: 0, wins: 0 })).toBe(0);
  });
});
