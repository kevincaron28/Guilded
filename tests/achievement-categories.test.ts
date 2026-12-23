import { describe, expect, it } from "vitest";
import { badgeCategoryOf, CATEGORY_LABEL, CATEGORY_ORDER, nextUpByCategory, recentlyUnlocked, tierCounts } from "../src/services/achievement-categories.js";
import { ACHIEVEMENTS } from "../src/services/achievements-catalogue.js";

// Website pick WP9 (23 December 2026, from phone #1864): the album's categories, "Next up" per category, tier counts and recent unlocks.
const badge = (id: string, over: Partial<{ tier: string; earnedAt: Date | null; value: number; threshold: number; masked: boolean; ready: boolean }> = {}) =>
  ({ id, tier: "bronze", earnedAt: null, value: 0, threshold: 10, ...over });

describe("badge categories", () => {
  it("files every catalogue badge the way the phone album does, with a label in both languages", () => {
    expect(badgeCategoryOf("dungeon-runs-10")).toBe("dungeons");
    expect(badgeCategoryOf("raid-clears-1")).toBe("raids");
    expect(badgeCategoryOf("duel-wins-10")).toBe("pvp");
    expect(badgeCategoryOf("wow-forever-level-60")).toBe("levels");
    expect(badgeCategoryOf("wow-forever-profession-300")).toBe("professions");
    expect(badgeCategoryOf("gold-held-1")).toBe("gold");
    expect(badgeCategoryOf("messages-100")).toBe("community");
    expect(badgeCategoryOf("secret-01")).toBe("secrets");
    expect(badgeCategoryOf("something-new")).toBe("other");
    for (const def of ACHIEVEMENTS) expect(CATEGORY_ORDER).toContain(badgeCategoryOf(def.id));
    for (const key of CATEGORY_ORDER) expect(CATEGORY_LABEL[key].fr.length).toBeGreaterThan(0);
  });

  it("offers the next badge of each started category, closest to done first, never a masked secret or a higher rung", () => {
    const badges = [
      badge("dungeon-runs-1", { earnedAt: new Date("2026-12-01T00:00:00Z") }),
      badge("dungeon-runs-10", { value: 4 }), badge("dungeon-variety-5", { value: 4, threshold: 5 }), badge("dungeon-runs-25", { value: 4, threshold: 25, ready: false }),
      badge("raids-1"), // a category nobody started: no next up
      badge("secret-01", { value: 1, threshold: 1, masked: true }),
      badge("duel-wins-10", { value: 2 })
    ];
    expect(nextUpByCategory(badges).map(({ category, badge: b }) => `${category}:${b.id}`)).toEqual(["dungeons:dungeon-variety-5", "pvp:duel-wins-10"]);
    expect(nextUpByCategory(badges, 1)).toHaveLength(1);
    // Without progress (a visitor's view) the first ready rung in catalogue order.
    expect(nextUpByCategory([badge("dungeon-runs-1", { earnedAt: new Date() }), badge("dungeon-runs-10"), badge("dungeon-variety-5")]).map(({ badge: b }) => b.id)).toEqual(["dungeon-runs-10"]);
  });

  it("counts unlocked badges by tier, highest first, and lists the latest unlocks newest first", () => {
    const at = (day: number) => new Date(Date.UTC(2026, 11, day));
    const badges = [badge("a", { tier: "bronze", earnedAt: at(1) }), badge("b", { tier: "gold", earnedAt: at(3) }), badge("c", { tier: "bronze", earnedAt: at(2) }), badge("d", { tier: "epic" })];
    expect(tierCounts(badges)).toEqual([{ tier: "gold", n: 1 }, { tier: "bronze", n: 2 }]);
    expect(recentlyUnlocked(badges).map((b) => b.id)).toEqual(["b", "c", "a"]);
    expect(recentlyUnlocked(badges, 1).map((b) => b.id)).toEqual(["b"]);
  });
});
