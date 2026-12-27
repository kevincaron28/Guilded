import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { APPS, TRASH_PULL_SIGNUPS_OPEN, appsBlock, showsApps } from "../site/apps.mjs";

describe("Our games and apps block (site/apps.mjs)", () => {
  it("shows on guides and articles only, never on leaderboard or other data pages", () => {
    for (const path of ["guide/", "guide/install/", "articles/", "articles/forever-raids/"]) expect(showsApps(path)).toBe(true);
    for (const path of ["leaderboards/", "forever/leaderboards/guilds/", "recruitment/", "players/", "download/", "mobile/", "status/", "trash-pull-friend/"]) expect(showsApps(path)).toBe(false);
  });

  it("links Trash Pull only while its switch is on", () => {
    const html = appsBlock("bilingual");
    expect(html).toContain("top.kcaron.goldline");
    if (TRASH_PULL_SIGNUPS_OPEN) expect(html).toContain("top.kcaron.trashpull");
    else {
      expect(html).not.toContain("top.kcaron.trashpull");
      expect(html).toContain("Coming soon to Google Play");
    }
  });

  it("keeps the Trash Pull link off until Play sign-ups open", () => {
    // Flip this expectation in the same change that turns TRASH_PULL_SIGNUPS_OPEN on.
    expect(TRASH_PULL_SIGNUPS_OPEN).toBe(false);
    expect(APPS.find(app => app.id === "trashpull")?.live).toBe(false);
  });

  it("has English and French text, and a single-language form", () => {
    const both = appsBlock("bilingual");
    expect(both).toContain('data-fr="Nos jeux et applis"');
    expect(appsBlock("fr")).toContain("Nos jeux et applis");
    expect(appsBlock("fr")).not.toContain("data-fr=");
    expect(appsBlock("en")).toContain("Our games and apps");
  });

  it("is placed on the home page, away from the live leaderboard sections", () => {
    const home = readFileSync("site/index.html", "utf8");
    const at = home.indexOf("{{OUR_APPS}}");
    expect(at).toBeGreaterThan(home.indexOf('id="start"'));
    expect(at).toBeLessThan(home.indexOf('class="faq"'));
  });
});
