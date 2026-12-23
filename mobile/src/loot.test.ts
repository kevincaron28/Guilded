import { describe, expect, it } from "vitest";
import type { ReserveView } from "./api";
import { contested, itemSuggestions, myReserveCount, reserveSummary } from "./loot";

const view: ReserveView = {
  list: { active: true, open: true, title: "MC", perPlayer: 2, syncedAt: null },
  items: [
    { itemName: "Onslaught Girdle", characters: ["A", "B", "C"], mine: false },
    { itemName: "Band of Accuria", characters: ["Mira"], mine: true },
    { itemName: "Azuresong Mageblade", characters: ["D"], mine: false }
  ],
  mineCount: 1,
  cores: [{ name: "Main", lootMode: "RESERVE", reservesPerPlayer: 2 }, { name: "Alt", lootMode: "EPGP", reservesPerPlayer: null }],
  remote: { pending: [] }
};

describe("loot page (review 9)", () => {
  it("sorts the reserve list by how many reserved, mine first on a tie", () => {
    expect(contested(view.items).map((i) => i.itemName)).toEqual(["Onslaught Girdle", "Band of Accuria", "Azuresong Mageblade"]);
  });

  it("counts my reserves against the list's limit, else the raid team's", () => {
    expect(myReserveCount(view)).toEqual({ used: 1, limit: 2 });
    expect(myReserveCount({ ...view, list: { ...view.list!, perPlayer: null } })).toEqual({ used: 1, limit: 2 });
    expect(myReserveCount({ ...view, list: null, cores: [] })).toEqual({ used: 1, limit: null });
  });

  it("suggests my wishlist first, then reserved items, none already mine", () => {
    expect(itemSuggestions("", ["Band of Accuria", "Talisman of Ephemeral Power"], view.items, ["Band of Accuria"]).map((s) => s.name))
      .toEqual(["Talisman of Ephemeral Power", "Onslaught Girdle", "Azuresong Mageblade"]);
    expect(itemSuggestions("azur", [], view.items, [])).toEqual([{ name: "Azuresong Mageblade", from: "reserved" }]);
  });

  it("summarises the teams using soft reserves", () => {
    expect(reserveSummary(view.cores)).toEqual([{ name: "Main", perPlayer: 2 }]);
  });
});
