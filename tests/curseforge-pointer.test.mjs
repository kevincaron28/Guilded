import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";


describe("CurseForge pointer", () => {
  const releases = JSON.parse(readFileSync("site/releases.json", "utf8"));

  it("points at the 10.1.0 Forever files and GitHub at 10.4.0", () => {
    expect(releases.verifiedAt).toBe("2026-11-17");
    expect(releases.guilded.github.version).toBe("10.4.0");
    expect(releases.guilded.curseforge.version).toBe("10.1.0");
    expect(releases.guilded.curseforge.url).toBe("https://www.curseforge.com/wow/addons/guilded");
    expect(releases.guilded.curseforge.editions.forever).toEqual({
      guilded: "https://www.curseforge.com/wow/addons/guilded/files/10383077",
      dungeons: "https://www.curseforge.com/wow/addons/guilded-dungeons/files/10383078",
      duels: "https://www.curseforge.com/wow/addons/guilded-duels/files/10383079"
    });
    expect(releases.guilded.companionDirect.version).toBe("10.4.0");
  });

  it("shows CurseForge 10.1.0 on the creator page and links the files from the edition page", () => {
    const creator = readFileSync("dist/site/creator/index.html", "utf8");
    expect(creator).toContain("CurseForge");
    expect(creator).toContain(">10.1.0<");
    const forever = readFileSync("dist/site/editions/forever/index.html", "utf8");
    // The edition page links the CurseForge files only while CurseForge carries the same version as the release.
    const linked = releases.guilded.curseforge.version === releases.guilded.github.version;
    expect(forever.includes("10383077")).toBe(linked);
    expect(forever.includes("10383078")).toBe(linked);
    expect(readFileSync("docs/RELEASE_CURSEFORGE.md", "utf8")).toContain("https://api.cfwidget.com/1712677");
    expect(readFileSync("scripts/curseforge-upload.mjs", "utf8")).toContain("api.cfwidget.com/1754138");
    expect(readFileSync("scripts/curseforge-upload.mjs", "utf8")).toContain('forever: "1.60.1,1.60.2"');
  });
});
