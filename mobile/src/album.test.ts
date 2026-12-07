import { describe, expect, it } from "vitest";
import { CATEGORY_ORDER, categoryOf, groupCategories, latestEarned, nextSteps, parseAlbum } from "./album";

// Phone badge album categories (owner, 7 December 2026): every card the bot serves lands in a named category,
// tests/album-categories.test.ts checks every catalogue card has a named category.
describe("phone badge album categories", () => {
  it("groups in a fixed order, earned first, and counts a hidden secret in its group", () => {
    const album = parseAlbum({ cards: [
      { id: "messages-100", name: "First Words", tier: "bronze", earnedAt: null },
      { id: "dungeon-runs-10", name: "Regular", tier: "bronze", earnedAt: null },
      { id: "dungeon-runs-1", name: "First", tier: "bronze", earnedAt: "2026-12-01T10:00:00Z" },
      { id: "secret-01", name: "???", tier: "silver", earnedAt: null, secret: true },
      { id: "future-thing-1", name: "New", tier: "gold", earnedAt: null, category: "raids" }
    ] });
    const groups = groupCategories(album.cards);
    expect(groups.map((g) => g.category)).toEqual(["dungeons", "raids", "community", "secrets"]);
    expect(groups[0]!.cards.map((c) => c.id)).toEqual(["dungeon-runs-1", "dungeon-runs-10"]);
    expect(groups[0]).toMatchObject({ earned: 1, total: 2 });
    expect(groups[3]).toMatchObject({ earned: 0, total: 1 });
    expect(groupCategories(album.cards, true).map((g) => g.category)).toEqual(["dungeons"]);
    expect(CATEGORY_ORDER.at(-1)).toBe("other");
    expect(categoryOf({ id: "wow-forever-level-60" })).toBe("levels");
    expect(categoryOf({ id: "brand-new-thing" })).toBe("other");
  });

  it("lists the newest unlocked cards first", () => {
    const album = parseAlbum({ cards: [
      { id: "a", name: "A", earnedAt: "2026-12-01T10:00:00Z" }, { id: "b", name: "B", earnedAt: "2026-12-05T10:00:00Z" }, { id: "c", name: "C", earnedAt: null }
    ] });
    expect(latestEarned(album.cards).map((c) => c.id)).toEqual(["b", "a"]);
  });
});

describe("phone badge album next steps", () => {
  it("shows unlocked cards and the next locked step of each ladder, the rest later", () => {
    const album = parseAlbum({ cards: [
      { id: "messages-100", name: "a", earnedAt: "2026-12-01T10:00:00Z" }, { id: "messages-500", name: "b", earnedAt: null },
      { id: "messages-1000", name: "c", earnedAt: null }, { id: "voice-hours-1", name: "d", earnedAt: null }, { id: "voice-hours-10", name: "e", earnedAt: null },
      { id: "duel-beat-top", name: "f", earnedAt: null }
    ] });
    const { now, later } = nextSteps(album.cards);
    expect(now.map((c) => c.id)).toEqual(["messages-100", "messages-500", "voice-hours-1", "duel-beat-top"]);
    expect(later.map((c) => c.id)).toEqual(["messages-1000", "voice-hours-10"]);
  });
});
