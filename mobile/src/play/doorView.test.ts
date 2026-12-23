import { describe, expect, it } from "vitest";
import { doorShareText, pinMine, playedToday } from "./doorView";

describe("Play door", () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({ name: `P${i}`, me: i === 22 }));
  it("pins my row past the top rows", () => {
    const { top, mine } = pinMine(rows);
    expect(top).toHaveLength(20);
    expect(mine).toEqual({ row: rows[22], rank: 23 });
  });
  it("pins nothing when I am in the top rows or not on the board", () => {
    expect(pinMine(rows.map((r, i) => ({ ...r, me: i === 3 }))).mine).toBeNull();
    expect(pinMine(rows.map((r) => ({ ...r, me: false }))).mine).toBeNull();
  });
  it("counts who played today", () => {
    expect(playedToday("en", 0)).toBeNull();
    expect(playedToday("en", 1)).toBe("1 guildmate played today");
    expect(playedToday("en", 8)).toBe("8 guildmates played today");
    expect(playedToday("fr", 8)).toBe("8 membres de la guilde ont joué aujourd'hui");
  });
  it("writes the share line", () => {
    const text = doorShareText("en", "2026-12-22", "The Crypt", { score: 12340, seconds: 58, kills: 42, won: true });
    expect(text.split("\n")[0]).toBe("Guilded · Daily Dungeon Run 2026-12-22 · The Crypt");
    expect(text).toContain("42 kills");
    expect(text).toContain("Crypt Lord down");
  });
});
