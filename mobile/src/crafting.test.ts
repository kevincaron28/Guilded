import { describe, expect, it } from "vitest";
import { addRecent, craftersByToday, parseRecent, categoryIcon, categoryLabel, categoryPath, childCategories, noteWithTip, parentCategory, qualityColor, seenToday, seenTodayCount, clampQuantity, parseCrafting, parseQuantity, professionLabel, professionsOf, requestAge, sampleCrafting, splitRequests, visibleItems, type CraftableItem, type CraftRequestRow } from "./crafting";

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

describe("the recipe browser (12 Dec 2026)", () => {
  const categories = [{ id: "Weapons", count: 2 }, { id: "Weapons/Ranged", count: 2 }, { id: "Armor", count: 3 }, { id: "Armor/Plate", count: 3 }, { id: "Armor/Plate/Chest", count: 3 }];
  it("walks the category tree level by level, with French labels and icons", () => {
    expect(childCategories(categories, "").map((c) => c.id)).toEqual(["Weapons", "Armor"]);
    expect(childCategories(categories, "Armor").map((c) => c.id)).toEqual(["Armor/Plate"]);
    expect(childCategories(categories, "Armor/Plate").map((c) => c.id)).toEqual(["Armor/Plate/Chest"]);
    expect(categoryLabel("Armor/Plate/Chest", "fr")).toBe("Torse");
    expect(categoryPath("Armor/Plate/Chest", "fr")).toBe("Armure › Plaques › Torse");
    expect(categoryPath("Armor/Plate/Chest", "en")).toBe("Armor › Plate › Chest");
    expect(parentCategory("Armor/Plate/Chest")).toBe("Armor/Plate");
    expect(parentCategory("Armor")).toBe("");
    expect(categoryIcon("Consumables/Flasks")).toBe("🧪");
  });
  it("reads the optional catalogue fields and the category counts, and stays compatible with older servers", () => {
    const parsed = parseCrafting({ items: [{ itemKey: 6, itemName: "Imperial Plate Chest", profession: "Blacksmithing", crafters: ["Borin"], category: "Armor/Plate/Chest", quality: 2, level: 50,
      crafterSeen: [{ name: "Borin", seen: "2026-12-12T10:00:00Z" }, { seen: "x" }], known: true }], requests: [], categories: [{ id: "Armor", count: 3 }, { id: "", count: 1 }, { id: "Bags", count: 0 }] });
    expect(parsed.items[0]).toEqual({ itemKey: 6, itemName: "Imperial Plate Chest", profession: "Blacksmithing", crafters: ["Borin"], category: "Armor/Plate/Chest", quality: 2, level: 50,
      crafterSeen: [{ name: "Borin", seen: "2026-12-12T10:00:00Z" }] });
    expect(parsed.categories).toEqual([{ id: "Armor", count: 3 }]);
    expect(parseCrafting({ items: [], requests: [] })).not.toHaveProperty("categories");
  });
  it("counts crafters seen today, colours by quality, and puts a tip in front of the note", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    expect(seenToday("2026-12-12T01:00:00Z", now)).toBe(true);
    expect(seenToday("2026-12-10T01:00:00Z", now)).toBe(false);
    expect(seenToday(null, now)).toBe(false);
    expect(seenTodayCount({ itemKey: 1, itemName: "x", profession: "", crafters: ["A", "B"], crafterSeen: [{ name: "A", seen: "2026-12-12T11:00:00Z" }, { name: "B", seen: null }] }, now)).toBe(1);
    expect(qualityColor(2)).toBe("#1eff00");
    expect(qualityColor(1)).toBeNull();
    expect(noteWithTip("for my alt", 5, "en")).toBe("Tip 5g - for my alt");
    expect(noteWithTip("", 10, "fr")).toBe("Pourboire 10g");
    expect(noteWithTip(" thanks ", 0, "en")).toBe("thanks");
  });
  it("lets the sample guild browse a category and show every recipe", () => {
    expect(sampleCrafting("", "Consumables").items.map((i) => i.itemName)).toEqual(["Heavy Linen Bandage", "Major Healing Potion", "Flask of the Titans"]);
    expect(sampleCrafting("", "Armor/Cloth").items).toEqual([]);
    expect(sampleCrafting("", "Armor/Cloth", true).items.map((i) => `${i.itemName}:${i.known}`)).toEqual(["Mooncloth Robe:false"]);
    expect(childCategories(sampleCrafting("").categories ?? [], "").map((c) => c.id)).toEqual(["Consumables", "Bags", "Projectiles", "Armor"]);
  });
});

describe("crafting page review 5", () => {
  it("puts crafters seen today first", () => {
    const now = Date.parse("2026-12-22T15:00:00Z");
    const item = { itemKey: 1, itemName: "Bag", profession: "Tailoring", crafters: ["Ana", "Bo", "Cy"], crafterSeen: [{ name: "Bo", seen: "2026-12-22T14:00:00Z" }, { name: "Ana", seen: null }] };
    expect(craftersByToday(item, now).map((row) => row.name)).toEqual(["Bo", "Ana", "Cy"]);
  });
  it("keeps my last five searches, newest first, without repeats", () => {
    expect(addRecent(["Flask", "Bag"], "flask")).toEqual(["flask", "Bag"]);
    expect(addRecent(["a1", "a2", "a3", "a4", "a5"], "new")).toEqual(["new", "a1", "a2", "a3", "a4"]);
    expect(addRecent(["Bag"], "x")).toEqual(["Bag"]);
    expect(parseRecent("Bag\n\nFlask\n")).toEqual(["Bag", "Flask"]);
  });
});
