import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("weekly metrics stay hidden at zero", () => {
  it("does not reveal the home strip when this week has no rated runs", () => {
    const source = readFileSync("site/site.js", "utf8");
    const guard = source.indexOf("data.ratedRunsThisWeek <= 0) return");
    const reveal = source.indexOf("live.hidden = false");
    expect(guard).toBeGreaterThan(0);
    expect(reveal).toBeGreaterThan(guard);
    const home = readFileSync("site/index.html", "utf8");
    expect(home).toContain('id="live" class="live-strip"');
    expect(home).toMatch(/id="live"[^>]*hidden/);
    expect(home).not.toMatch(/data-live="runs">0</);
  });
});

describe("home page scores", () => {
  it("say what the number beside a top run is, and what it means, in both languages", () => {
    const source = readFileSync("site/site.js", "utf8");
    expect(source).toContain("points.textContent = `score\\u00a0${run.score}`");
    for (const file of ["site/index.html", "site/editions.mjs"]) {
      const page = readFileSync(file, "utf8");
      expect(page).toContain('data-live="score-note"');
      expect(page).toContain("200 is right on the target, 400 is the most.");
      expect(page).toContain("200 correspond à la cible, 400 est le maximum.");
      expect(page).toContain('href="/leaderboards/scoring/"');
    }
  });
  it("the sample dungeon card explains its +41 wherever it shows", () => {
    for (const file of ["features", "features.fr", "guide-dungeons", "guide-dungeons.fr"]) expect(readFileSync(`site/pages/${file}.md`, "utf8")).toMatch(/\+41 ?[”»]/);
  });
});

describe("ad wording", () => {
  // The Worker puts the ad script in the page from the start, non-personalised until Accept (worker/consent-script.mjs, 11 December 2026).
  it("no page says ads wait for a choice, and every page says they are not personalised before it", () => {
    for (const file of ["site/pages/about.md", "site/pages/terms.md"]) {
      const page = readFileSync(file, "utf8").replace(/\s+/g, " ");
      expect(page).toContain("not personalised unless you press Accept");
      expect(page).not.toMatch(/only after (?:you make a|the) consent choice/);
    }
    for (const file of ["site/pages/about.fr.md", "site/pages/terms.fr.md"]) {
      const page = readFileSync(file, "utf8").replace(/\s+/g, " ");
      expect(page).toContain("ne sont pas personnalisées, sauf si vous appuyez sur Accepter");
      expect(page).not.toMatch(/qu’après le choix|seulement après/);
    }
    const privacy = readFileSync("docs/PRIVACY.md", "utf8").replace(/\s+/g, " ");
    expect(privacy).toContain("Ads never appear on the leaderboards, player and guild pages");
    expect(privacy).toContain("Aucune publicité n'apparaît sur les classements, les pages de joueurs et de guildes");
  });
});

describe("recent activity carousel", () => {
  it("stays hidden until the feed answers, is marked beta in both languages, and links only to site paths", () => {
    const home = readFileSync("site/index.html", "utf8");
    expect(home).toMatch(/id="recent"[^>]*data-recent-feed="\/leaderboards\/recent\.json"[^>]*hidden/);
    expect(home).toContain('data-en="Beta" data-fr="Bêta"');
    const source = readFileSync("site/site.js", "utf8");
    expect(source).toContain("if (!fresh.length) { box.hidden = true;");
    expect(source).toContain("sameSite(item.card) && sameSite(item.url)");
    expect(source).toContain("prefers-reduced-motion");
  });
});
