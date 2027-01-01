import { describe, expect, it } from "vitest";
import { generatedPageNoindex } from "../src/services/index-policy.js";

const q = (text = "") => new URLSearchParams(text);

describe("generated pages kept out of Google's index (AdSense low value content, 22 Dec 2026)", () => {
  it("marks guild, character, run and player profile pages", () => {
    for (const path of ["/leaderboards/guild/quebec-gold", "/leaderboards/guild/quebec-gold/duels", "/leaderboards/character/Kev-Doomhowl", "/leaderboards/run/abc", "/players/cmwchp9z10a3ygfntdyh012vy"]) {
      expect(generatedPageNoindex(path, q())).toBe(true);
    }
  });
  it("marks filtered or paginated boards, never the language switch or a source tag alone", () => {
    expect(generatedPageNoindex("/leaderboards/dungeons/", q("dungeon=230&season=s2"))).toBe(true);
    expect(generatedPageNoindex("/players/", q("after=xyz"))).toBe(true);
    expect(generatedPageNoindex("/recruitment/guilds/", q("role=healer&lang=fr"))).toBe(true);
    expect(generatedPageNoindex("/leaderboards/guilds/", q("lang=fr"))).toBe(false);
    expect(generatedPageNoindex("/leaderboards/guilds/", q())).toBe(false);
    expect(generatedPageNoindex("/leaderboards/guilds/", q("ref=curseforge&utm_medium=addon"))).toBe(false);
    // The Worker forwards every /forever/ page with ?edition=forever: the plain boards must stay indexable.
    expect(generatedPageNoindex("/leaderboards/guilds/", q("edition=forever"))).toBe(false);
    expect(generatedPageNoindex("/leaderboards/", q("edition=forever&lang=fr"))).toBe(false);
    expect(generatedPageNoindex("/leaderboards/dungeons/", q("edition=forever&dungeon=230"))).toBe(true);
  });
  it("lists a guild's page once its officers published it, never with filters", () => {
    expect(generatedPageNoindex("/leaderboards/guild/quebec-gold", q("edition=forever&lang=fr"), true)).toBe(false);
    expect(generatedPageNoindex("/leaderboards/guild/quebec-gold", q("edition=forever&period=week"), true)).toBe(true);
  });
  it("leaves guides, articles, written guild pages and the rest alone", () => {
    for (const path of ["/", "/guide/start/", "/articles/forever-raids/", "/g/quebec-gold/", "/players/", "/recruitment/", "/me/"]) {
      expect(generatedPageNoindex(path, q("utm_source=x"))).toBe(false);
    }
  });
});
