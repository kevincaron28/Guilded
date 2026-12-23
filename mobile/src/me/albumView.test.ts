import { describe, expect, it } from "vitest";
import type { AlbumCard } from "../album";
import { badgeShareText, nextUp, recentUnlocked, searchCards, sortCards, tierCounts } from "./albumView";

const card = (id: string, tier: AlbumCard["tier"], earnedAt: string | null, extra: Partial<AlbumCard> = {}): AlbumCard => ({
  id, name: id, description: `Do ${id}`, tier, tierLabel: tier[0]!.toUpperCase() + tier.slice(1), tierColor: "#fff", set: "s", rank: null, threshold: 1, earnedAt, emblem: null, ...extra
});
const cards = [
  card("dungeon-runs-10", "bronze", "2026-12-01T00:00:00Z"), card("dungeon-runs-50", "silver", null),
  card("raids-5", "gold", "2026-12-20T00:00:00Z"), card("raids-10", "platinum", null),
  card("duel-wins-1", "bronze", null), card("secret-x", "epic", null, { secret: true, name: "???" })
];

describe("badge album extras", () => {
  it("finds the next card in each started category", () => {
    expect(nextUp(cards).map((n) => [n.category, n.card.id])).toEqual([["dungeons", "dungeon-runs-50"], ["raids", "raids-10"]]);
  });
  it("counts unlocked cards by tier, highest first", () => {
    expect(tierCounts(cards).map((t) => [t.tier, t.n])).toEqual([["gold", 1], ["bronze", 1]]);
  });
  it("lists the newest unlocked", () => {
    expect(recentUnlocked(cards).map((c) => c.id)).toEqual(["raids-5", "dungeon-runs-10"]);
  });
  it("searches names and how to earn, never a masked secret", () => {
    expect(searchCards(cards, "raids").map((c) => c.id)).toEqual(["raids-5", "raids-10"]);
    expect(searchCards(cards, "???")).toEqual([]);
    expect(searchCards(cards, " ")).toEqual([]);
    expect(searchCards([card("x", "gold", null, { name: "Élite" })], "elite")).toHaveLength(1);
  });
  it("sorts by newest and by tier", () => {
    expect(sortCards(cards, "newest").slice(0, 2).map((c) => c.id)).toEqual(["raids-5", "dungeon-runs-10"]);
    expect(sortCards(cards, "tier").slice(0, 2).map((c) => c.id)).toEqual(["raids-5", "dungeon-runs-10"]);
    expect(sortCards(cards, "usual")).toBe(cards);
  });
  it("writes a share line", () => {
    expect(badgeShareText(cards[2]!, "en")).toBe('I unlocked "raids-5" (Gold) in Guilded.');
  });
});
