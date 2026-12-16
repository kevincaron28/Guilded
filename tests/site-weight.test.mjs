import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Website leftovers of the 10 December review: WebP sample cards and no bot-only fonts in the deployed site.
describe("site weight", () => {
  it("shows the Quebec Gold sample cards as WebP", () => {
    for (const page of ["site/pages/quebec-gold.md", "site/pages/quebec-gold.fr.md"]) {
      const text = readFileSync(page, "utf8");
      expect(text).toMatch(/images\/cards\/sample-race\.webp/);
      expect(text).not.toMatch(/images\/cards\/[^"]+\.png/);
    }
    for (const name of ["sample-race", "sample-duels", "sample-achievements"]) expect(existsSync(`site/images/cards/${name}.webp`)).toBe(true);
  });

  it("keeps the Discord-card TTFs out of the built site but in the repo for the bot", () => {
    expect(existsSync("site/fonts/Carlito-Regular.ttf")).toBe(true);
    const built = readdirSync("dist/site/fonts");
    expect(built).toEqual(expect.arrayContaining(["inter-latin.woff2", "source-serif-latin.woff2"]));
    expect(built.filter((name) => /\.(ttf|conf)$/i.test(name))).toEqual([]);
  });
});
