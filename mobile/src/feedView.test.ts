import { describe, expect, it } from "vitest";
import type { FeedItem } from "./feed";
import { filterFeed, foldGifts, rowCharacter, weekSummary } from "./feedView";

const at = (days: number) => new Date(Date.parse("2026-12-22T12:00:00Z") - days * 86_400_000).toISOString();
const items: FeedItem[] = [
  { kind: "join", at: at(1), actor: "Kael" },
  { kind: "donation", at: at(1), actor: "Bria", item: "Linen Cloth", count: 20 },
  { kind: "promote", at: at(2), actor: "Aelira", target: "Kael", rank: "Raider" },
  { kind: "donation", at: at(2), actor: "Bria", item: "Wool Cloth" },
  { kind: "leave", at: at(3), actor: "Old" },
  { kind: "donation", at: at(3), actor: "Bria", copper: 5000 },
  { kind: "raidKill", at: at(9), actor: "Onyxia", boss: "Onyxia" }
];

describe("activity view", () => {
  it("filters by kind", () => {
    expect(filterFeed(items, "members").map((i) => i.kind)).toEqual(["join", "leave"]);
    expect(filterFeed(items, "gifts")).toHaveLength(3);
    expect(filterFeed(items, "all")).toHaveLength(7);
  });
  it("sums up the last seven days", () => {
    expect(weekSummary(items, Date.parse("2026-12-22T12:00:00Z"))).toEqual({ joined: 1, left: 1, gifts: 3, kills: 0 });
  });
  it("folds three or more gifts from one person", () => {
    const rows = foldGifts(items);
    expect(rows.map((r) => r.kind)).toEqual(["one", "gifts", "one", "one", "one"]);
    const folded = rows[1];
    expect(folded?.kind === "gifts" ? folded.gifts.length : 0).toBe(3);
    expect(foldGifts(items.slice(0, 4)).filter((r) => r.kind === "gifts")).toHaveLength(0);
  });
  it("names the character a row is about", () => {
    expect(rowCharacter(items[0]!)).toBe("Kael");
    expect(rowCharacter(items[2]!)).toBe("Kael");
    expect(rowCharacter(items[6]!)).toBeNull();
  });
});
