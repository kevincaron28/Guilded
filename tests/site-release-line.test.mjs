import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { releaseDay, releaseLine } from "../site/release-line.mjs";

describe("home version line", () => {
  it("shows one version and a date, and the lag note only while CurseForge differs", () => {
    expect(releaseLine({ github: "9.1.5", curseforge: "9.0.3", publishedAt: "2026-11-09" })).toEqual({ version: "9.1.5", date: "2026-11-09", lag: true });
    expect(releaseLine({ github: "9.1.5", curseforge: "9.1.5", publishedAt: "2026-11-10" })).toEqual({ version: "9.1.5", date: "2026-11-10", lag: false });
    expect(releaseLine({ github: "9.1.5", curseforge: "", publishedAt: "not-a-date" })).toEqual({ version: "9.1.5", date: "", lag: false });
    const home = readFileSync("site/index.html", "utf8");
    expect(home).not.toContain("GUILDED_CURSEFORGE_VERSION");
    expect(home).toContain("data-release-version>{{GUILDED_VERSION}}");
    expect(home).toContain("CurseForge updates can take a day");
    expect(home).toContain('data-release-lag hidden');
    expect(readFileSync("site/site.js", "utf8")).toContain("curseforge !== version");
  });

  // The home page printed 17 November beside 10.3.0 (released 23 December): the date now belongs to the version.
  it("prints the day the shown version came out, in words, in both languages", () => {
    expect([releaseDay("2026-12-23", "en"), releaseDay("2026-12-23", "fr"), releaseDay("soon", "en")]).toEqual(["December 23, 2026", "23 décembre 2026", ""]);
    const { github } = JSON.parse(readFileSync("site/releases.json", "utf8")).guilded;
    expect(github.publishedAt, "set guilded.github.publishedAt with the version").toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Change both together at each release.
    expect([github.version, github.publishedAt]).toEqual(["10.3.0", "2026-12-23"]);
    expect(readFileSync("dist/site/index.html", "utf8")).toContain('<time datetime="2026-12-23" data-en="December 23, 2026" data-fr="23 décembre 2026">December 23, 2026</time>');
  });
});
