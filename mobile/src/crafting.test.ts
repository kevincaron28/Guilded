import { describe, expect, it } from "vitest";
import { clampQuantity, parseCrafting, parseQuantity, professionLabel, professionsOf, requestAge, sampleCrafting, splitRequests, visibleItems, type CraftableItem, type CraftRequestRow } from "./crafting";

describe("crafting answers", () => {
  it("keeps good items and open or claimed requests only", () => {
    const parsed = parseCrafting({
      items: [{ itemKey: 1, itemName: "Bandage", profession: "First Aid", crafters: ["Mira", 3] }, { itemKey: "x", itemName: "Bad" }],
      requests: [{ id: "a", item: "Bag", quantity: 2, status: "OPEN", mine: true }, { id: "b", item: "Old", status: "DONE" }]
    });
    expect(parsed.items).toEqual([{ itemKey: 1, itemName: "Bandage", profession: "First Aid", crafters: ["Mira"] }]);
    expect(parsed.requests.map((r) => r.id)).toEqual(["a"]);
    expect(parseCrafting(null)).toEqual({ items: [], requests: [] });
  });
  it("names professions in French and searches the sample guild locally", () => {
    expect(professionLabel("First Aid", "fr")).toBe("Premiers soins");
    expect(professionLabel("Tailoring", "en")).toBe("Tailoring");
    expect(sampleCrafting("potion").items.map((i) => i.itemName)).toEqual(["Major Healing Potion"]);
    expect(sampleCrafting("p").items).toEqual([]);
  });
});

const item = (itemKey: number, itemName: string, profession: string, crafters: string[]): CraftableItem => ({ itemKey, itemName, profession, crafters });

describe("crafting list helpers", () => {
  const items = [item(1, "Greater Healing Potion", "Alchemy", ["A"]), item(2, "Healing Potion", "Alchemy", ["A"]), item(3, "Healing Bandage", "First Aid", ["A", "B"]), item(4, "Mana", "", [])];
  it("clamps quantities to what the server accepts", () => {
    expect(clampQuantity(0)).toBe(1); expect(clampQuantity(999)).toBe(200); expect(clampQuantity(NaN)).toBe(1); expect(clampQuantity(3.4)).toBe(3);
    expect(parseQuantity("")).toBe(1); expect(parseQuantity("1x2")).toBe(12); expect(parseQuantity("500")).toBe(200);
  });
  it("lists professions by item count and filters and ranks results", () => {
    expect(professionsOf(items)).toEqual(["Alchemy", "First Aid"]);
    expect(visibleItems(items, "heal", null).map((i) => i.itemKey)).toEqual([3, 2, 1, 4]);
    expect(visibleItems(items, "heal", "Alchemy").map((i) => i.itemKey)).toEqual([2, 1]);
  });
  it("splits my requests from the ones I craft, oldest first", () => {
    const row = (id: string, mine: boolean, createdAt: string): CraftRequestRow => ({ id, item: "x", quantity: 1, status: "OPEN", crafter: null, mine, createdAt });
    const { asked, crafting } = splitRequests([row("b", true, "2026-12-02"), row("a", true, "2026-12-01"), row("c", false, "2026-12-01")]);
    expect(asked.map((r) => r.id)).toEqual(["a", "b"]);
    expect(crafting.map((r) => r.id)).toEqual(["c"]);
  });
  it("words a request's age", () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    expect(requestAge("2026-12-10T11:59:50Z", now, "en")).toBe("just now");
    expect(requestAge("2026-12-10T09:00:00Z", now, "en")).toBe("3 h ago");
    expect(requestAge("2026-12-08T12:00:00Z", now, "fr")).toBe("il y a 2 j");
    expect(requestAge("", now, "en")).toBe("");
  });
});
