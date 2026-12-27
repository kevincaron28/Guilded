import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Guilded only knows the guilds that use it, so nothing players read may call a first kill on its boards a world first (roadmap WS3 to WS5).
const PLAYER_TEXT = ["mobile/src/stats/RaidsBoard.tsx", "mobile/src/stats/raidsView.ts", "scripts/build-og-images.mjs"];

describe("first kills on Guilded are never called world firsts", () => {
  it.each(PLAYER_TEXT)("%s", (file) => {
    const words = readFileSync(file, "utf8").split("\n").filter((line) => !/^\s*(\/\/|\/\*|\*)/.test(line)).join("\n");
    expect(words).not.toMatch(/world firsts?|worldwide|premi[eè]res? mondiales?/i);
  });
  it("the Reddit template posts first kills on Guilded", () => {
    const template = readFileSync("docs/WEEKLY_RECORDS_REDDIT_TEMPLATE.md", "utf8");
    const [post, notes] = template.split("Notes for you");
    expect(post).toContain("First kill on Guilded of [boss]");
    expect(post).not.toMatch(/world first|worldwide/i);
    expect(notes).toContain('Never write "world first"');
  });
  it("French phone pictures keep the English names of raids and bosses", () => {
    expect(readFileSync("mobile/store/capture-screenshots.mjs", "utf8")).not.toMatch(/Les Profondeurs|Fort-Braise|Le Roi des cendres/);
  });
});
