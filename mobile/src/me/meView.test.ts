import { describe, expect, it } from "vitest";
import { charactersByServer, firstWishes, mw, wishlistLabel } from "./meView";
import type { MeCharacter } from "./meData";

const c = (name: string, serverName: string, isMain = false, level: number | null = 60): MeCharacter => ({ id: name, name, isMain, trusted: true, level, className: "warrior", race: null, serverName, inGuild: true, guildRank: null });

describe("Me main page", () => {
  it("groups by server, main first, then by level", () => {
    const groups = charactersByServer([c("Alt", "A", false, 20), c("Other", "B"), c("Main", "A", true, 30), c("Big", "A", false, 60)]);
    expect(groups.map((g) => [g.server, g.characters.map((x) => x.name)])).toEqual([["A", ["Main", "Big", "Alt"]], ["B", ["Other"]]]);
  });
  it("shows the first five wishes", () => {
    const list = [1, 2, 3, 4, 5, 6, 7];
    expect(firstWishes(list, false)).toEqual({ shown: [1, 2, 3, 4, 5], more: 2 });
    expect(firstWishes(list, true).more).toBe(0);
    expect(firstWishes([1, 2], false)).toEqual({ shown: [1, 2], more: 0 });
  });
  it("counts the wishlist in its label", () => {
    expect(wishlistLabel("Wishlist", 0, "en")).toBe("WISHLIST");
    expect(wishlistLabel("Wishlist", 1, "en")).toBe("WISHLIST · 1 ITEM");
    expect(wishlistLabel("Liste de souhaits", 4, "fr")).toBe("LISTE DE SOUHAITS · 4 OBJETS");
  });
  it("fills words", () => {
    expect(mw("en", "showAll", { n: 7 })).toBe("Show all (7)");
  });
});
