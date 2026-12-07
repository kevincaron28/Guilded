import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { albumCards } from "../src/services/companion-album.js";

// Phone badge album categories (owner, 7 December 2026): every card the bot serves lands in a named category in the
// phone app (mobile/src/album.ts CATEGORY_PREFIXES), so a new catalogue row never silently drops into "Other".
// The prefixes are read from the app's source, because the root TypeScript project does not compile mobile/.
const source = readFileSync(new URL("../mobile/src/album.ts", import.meta.url), "utf8");
const table = source.slice(source.indexOf("CATEGORY_PREFIXES"), source.indexOf("];", source.indexOf("CATEGORY_PREFIXES")));
const prefixes = [...table.matchAll(/\["([a-z0-9-]+)", "([a-z]+)"\]/g)].map((m) => [m[1]!, m[2]!] as const);

describe("phone badge album categories", () => {
  it("reads the app's prefix table", () => {
    expect(prefixes.length).toBeGreaterThan(15);
  });
  it("puts every catalogue card in a named category", () => {
    const cards = albumCards(new Map(), "en");
    expect(cards.length).toBeGreaterThan(50);
    expect(cards.filter((card) => !prefixes.some(([prefix]) => card.id.startsWith(prefix))).map((card) => card.id)).toEqual([]);
  });
});
