import { describe, expect, it } from "vitest";
import { duelClasses, duelForm, filterDuels } from "./duelView";
import type { DuelPlayer } from "./publicApi";

const p = (name: string, className: string | null, ranked: boolean, guild: string | null = null): DuelPlayer =>
  ({ rank: 1, name, realm: null, className, level: 60, guild, rating: 1500, ranked, wins: 3, losses: 1, winRate: 0.75, streak: 2 });
const rows = [p("Aelira", "Priest", true, "Quebec Gold"), p("Borin", "Warrior", false), p("Cindra", "Mage", true), p("Dax", "Mage", false, "Night Owls")];

describe("Duels board view (page review 19)", () => {
  it("lists each class once", () => expect(duelClasses(rows)).toEqual(["Priest", "Warrior", "Mage"]));
  it("filters by class, ranked only and a name or guild search", () => {
    expect(filterDuels(rows, { className: "Mage" }).map((r) => r.name)).toEqual(["Cindra", "Dax"]);
    expect(filterDuels(rows, { rankedOnly: true }).map((r) => r.name)).toEqual(["Aelira", "Cindra"]);
    expect(filterDuels(rows, { query: "owls" }).map((r) => r.name)).toEqual(["Dax"]);
    expect(filterDuels(rows, {})).toHaveLength(4);
  });
  it("shows the win rate and a streak of two or more", () => {
    expect(duelForm({ winRate: 0.625, streak: 3, wins: 5, losses: 3 }, "en")).toBe("63% · 3 wins in a row");
    expect(duelForm({ winRate: 0.4, streak: -2, wins: 2, losses: 3 }, "fr")).toBe("40% · 2 défaites de suite");
    expect(duelForm({ winRate: 0.5, streak: 1, wins: 1, losses: 1 }, "en")).toBe("50%");
    expect(duelForm({ winRate: 0, streak: 0, wins: 0, losses: 0 }, "en")).toBeNull();
  });
});
