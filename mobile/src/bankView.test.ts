import { describe, expect, it } from "vitest";
import { bankTabs, inTab, quickAmounts, sortBank, staleDays } from "./bankView";
import type { BankItemRow } from "./guildData";

const items: BankItemRow[] = [
  { id: 1, name: "Linen Cloth", count: 140, quality: 1, tabs: ["Mats"] },
  { id: 2, name: "Bruiseweed", count: 22, quality: 1, tabs: ["Herbs", "Mats"] },
  { id: 3, name: "Aquamarine", count: 3, quality: 2, tabs: ["Gems"] }
];

describe("bank view", () => {
  it("lists tabs in first-seen order and filters by one", () => {
    expect(bankTabs(items)).toEqual(["Mats", "Herbs", "Gems"]);
    expect(inTab(items, "Mats").map((i) => i.id)).toEqual([1, 2]);
    expect(inTab(items, null)).toHaveLength(3);
  });
  it("sorts by name, stock and quality", () => {
    expect(sortBank(items, "name").map((i) => i.id)).toEqual([3, 2, 1]);
    expect(sortBank(items, "stock").map((i) => i.id)).toEqual([1, 2, 3]);
    expect(sortBank(items, "quality").map((i) => i.id)).toEqual([3, 2, 1]);
  });
  it("offers quick amounts up to what the bank holds", () => {
    expect(quickAmounts(140)).toEqual([1, 5, 10, 20, 140]);
    expect(quickAmounts(3)).toEqual([1, 3]);
    expect(quickAmounts(1)).toEqual([1]);
    expect(quickAmounts(0)).toEqual([1]);
  });
  it("warns only after two days", () => {
    const now = Date.parse("2026-12-22T12:00:00Z");
    expect(staleDays("2026-12-21T12:00:00Z", now)).toBeNull();
    expect(staleDays("2026-12-17T11:00:00Z", now)).toBe(5);
    expect(staleDays(null, now)).toBeNull();
  });
});
