import { describe, expect, it } from "vitest";
import { addRecentSearch, parseRecentSearches, pickToCompare, sortFollowed } from "./playersView";

describe("Players page (page review 22)", () => {
  it("keeps the last five searches, newest first, each once", () => {
    let list: string[] = [];
    for (const q of ["Ael", "bor", "AEL", "c", "Dax", "Eve", "Fin", "Gus"]) list = addRecentSearch(list, q);
    expect(list).toEqual(["Gus", "Fin", "Eve", "Dax", "AEL"]);
    expect(parseRecentSearches(JSON.stringify(list))).toEqual(list);
    expect(parseRecentSearches("bad")).toEqual([]);
  });
  it("sorts followed players by best rank, unranked last", () => {
    const list = [{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }];
    expect(sortFollowed(list, { a: null, b: 12, c: 3 }).map((f) => f.name)).toEqual(["C", "B", "A", "D"]);
  });
  it("picks two players to compare", () => {
    let picked = pickToCompare([], "Aelira");
    picked = pickToCompare(picked, "Borin");
    expect(picked).toEqual(["Aelira", "Borin"]);
    expect(pickToCompare(picked, "Cindra")).toEqual(["Borin", "Cindra"]);
    expect(pickToCompare(picked, "aelira")).toEqual(["Borin"]);
  });
});
