import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { differentEditionFolders, folderEdition, isOtherEditionFolder } from "../companion/wow-folder.mjs";
import { checkInstalledAddon } from "../companion/addon-install.mjs";
import { checkSavedFile } from "../companion/live-folder.mjs";

const { detectOtherEditionSavedVariables, rankSavedVariables } = createRequire(import.meta.url)("../companion-app/detect-wow.cjs");

// The companion reads every WoW version's game folder (docs/plans/OTHER_WOW_VERSIONS.md, S1b), and keeps to the
// version of the file it watches.
describe("game folders", () => {
  it("names each game folder's WoW version; the closed beta client is Forever", () => {
    expect(folderEdition("_forever_")).toBe("forever");
    expect(folderEdition("_classic_beta_")).toBe("forever");
    expect(folderEdition("_classic_era_")).toBe("classic-era");
    expect(folderEdition("_anniversary_")).toBe("classic-tbc");
    expect(folderEdition("_retail_")).toBe("retail");
    // "_classic_" is ambiguous (Mists Classic and the live Forever client may both use it), so it is never judged.
    for (const unnamed of ["_classic_", "World of Warcraft", ""]) expect(folderEdition(unnamed)).toBeNull();
  });

  it("skips no WoW version Guilded syncs", () => {
    for (const kept of ["_retail_", "_classic_era_", "_anniversary_", "_forever_", "_classic_beta_", "_classic_", "World of Warcraft", ""]) expect(isOtherEditionFolder(kept)).toBe(false);
  });

  it("tells two versions' folders apart, and a folder that names none matches any", () => {
    expect(differentEditionFolders("_forever_", "_retail_")).toBe(true);
    expect(differentEditionFolders("_classic_era_", "_anniversary_")).toBe(true);
    expect(differentEditionFolders("_forever_", "_classic_beta_")).toBe(false);
    expect(differentEditionFolders("_classic_", "_retail_")).toBe(false);
  });
});

describe("companion", () => {
  const entry = (game: string, exists = true) => ({ path: `C:\\WoW\\${game}\\WTF\\Guilded.lua`, exists, game, modifiedMs: 1 });

  it("offers every version's saved file, WoW Forever's first", () => {
    expect(typeof detectOtherEditionSavedVariables).toBe("function");
    expect(rankSavedVariables([entry("_retail_"), entry("_forever_")]).map((item: { game: string }) => item.game)).toEqual(["_forever_", "_retail_"]);
    expect(rankSavedVariables([entry("_classic_era_")]).map((item: { game: string }) => item.game)).toEqual(["_classic_era_"]);
  });

  it("checks the addon installed in each version's folder against that version", async () => {
    expect(await checkInstalledAddon("C:\\Games\\WoW\\_retail_\\WTF\\Account\\A\\SavedVariables\\Guilded.lua")).toMatchObject({ status: "not-installed", expected: "retail" });
    expect(await checkInstalledAddon("C:\\Games\\WoW\\_classic_era_\\WTF\\Account\\A\\SavedVariables\\Guilded.lua")).toMatchObject({ status: "not-installed", expected: "classic-era" });
    expect((await checkInstalledAddon("C:\\Games\\WoW\\_forever_\\WTF\\Account\\A\\SavedVariables\\Guilded.lua")).status).toBe("not-installed");
    expect((await checkInstalledAddon("C:\\Games\\WoW\\_classic_\\WTF\\Account\\A\\SavedVariables\\Guilded.lua")).status).toBe("unchecked");
  });

  it("accepts the TOC of that version's zip and refuses another version's", async () => {
    const root = mkdtempSync(join(tmpdir(), "guilded-toc-"));
    try {
      const addon = join(root, "_classic_era_", "Interface", "AddOns", "Guilded");
      mkdirSync(addon, { recursive: true });
      const watched = join(root, "_classic_era_", "WTF", "Account", "A", "SavedVariables", "Guilded.lua");
      writeFileSync(join(addon, "Guilded.toc"), "## Interface: 11509\n## X-Guilded-Edition: classic-era\n## Version: 10.3.0\n");
      expect(await checkInstalledAddon(watched)).toMatchObject({ status: "ok", expected: "classic-era" });
      writeFileSync(join(addon, "Guilded.toc"), "## Interface: 16002\n## X-Guilded-Edition: forever\n## Version: 10.3.0\n");
      expect(await checkInstalledAddon(watched)).toMatchObject({ status: "wrong-edition", expected: "classic-era", installed: ["forever"] });
    } finally { rmSync(root, { recursive: true, force: true }); }
  });

  describe("live-folder candidates", () => {
    const roots: string[] = [];
    afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
    const save = (root: string, game: string, seconds: number) => {
      const dir = join(root, game, "WTF", "Account", "ACCT", "SavedVariables");
      mkdirSync(dir, { recursive: true });
      const file = join(dir, "Guilded.lua");
      writeFileSync(file, "x");
      utimesSync(file, seconds, seconds);
      return file;
    };

    it("moves from the beta folder to the Forever folder but never to another WoW version's file", async () => {
      const root = mkdtempSync(join(tmpdir(), "guilded-other-"));
      roots.push(root);
      const beta = save(root, "_classic_beta_", 1_000);
      save(root, "_retail_", 5_000);
      expect((await checkSavedFile(beta)).candidate).toBeNull();
      const forever = save(root, "_forever_", 3_000);
      expect((await checkSavedFile(beta)).candidate).toMatchObject({ path: forever, reason: "beta" });
    });
  });
});
