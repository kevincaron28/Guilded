import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkInstalledAddon } from "../companion/addon-install.mjs";
import { buildVersion, editionFromVersion, flavorProduct, gameFolderEdition } from "../companion/client-build.mjs";
import { checkSavedFile } from "../companion/live-folder.mjs";

const { decideAddonInstall, releaseAssets } = createRequire(import.meta.url)("../companion-app/addon-installer.cjs");

// AN4: "_classic_" does not say which WoW version it holds; the files Battle.net writes there do.
const roots: string[] = [];
afterEach(() => { for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const HEAD = "Branch!STRING:0|Active!DEC:1|Build Key!HEX:16|CDN Hosts!STRING:0|Last Activated!STRING:0|Version!STRING:0|Product!STRING:0";
const row = (version: string, product: string, active = 1) => `us|${active}|aaaa|level3.example us.cdn.example||${version}|${product}`;

function install(options: { flavor?: string | null; build?: string[] | null; toc?: string } = {}) {
  const root = join(mkdtempSync(join(tmpdir(), "guilded-build-")), "World of Warcraft"); roots.push(join(root, ".."));
  mkdirSync(join(root, "_classic_"), { recursive: true });
  const { flavor = "wow_classic", build = [row("5.5.4.71317", "wow_classic"), row("1.60.1.70532", "wowf"), row("1.15.9.70576", "wow_classic_era")], toc } = options;
  if (flavor !== null) writeFileSync(join(root, "_classic_", ".flavor.info"), `Product Flavor!STRING:0\r\n${flavor}\r\n`);
  if (build !== null) writeFileSync(join(root, ".build.info"), [HEAD, ...build].join("\n"));
  if (toc) { const dir = join(root, "_classic_", "Interface", "AddOns", "Guilded"); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, "Guilded.toc"), toc); }
  return { root, watch: join(root, "_classic_", "WTF", "Account", "ACCT#1", "SavedVariables", "Guilded.lua") };
}

describe("what Battle.net says is in a game folder", () => {
  it("reads the product and its version, whatever the columns' order or the line ends", () => {
    expect(flavorProduct("\uFEFFProduct Flavor!STRING:0\r\n\r\n  WoW_Classic \r\n")).toBe("wow_classic");
    expect(flavorProduct("")).toBeNull();
    expect(flavorProduct("Product Flavor!STRING:0\n../..\n")).toBeNull();
    const text = "Product!STRING:0|Active!DEC:1|Version!STRING:0\r\nwow_classic|0|4.4.2.60000\r\nwow_classic|1|5.5.4.71317\r\nwow|1|12.1.7.70000\r\n";
    expect(buildVersion(text, "wow_classic")).toBe("5.5.4.71317");
    expect(buildVersion(text, "wowf")).toBeNull();
    // Battle.net lists a preloaded game with no version yet.
    expect(buildVersion(`${HEAD}\n${row("", "wow_classic")}`, "wow_classic")).toBeNull();
  });

  it("turns a client version into the WoW version Guilded knows", () => {
    expect(["5.5.4.71317", "1.60.1.70532", "1.15.9.70576", "2.5.6.1", "12.1.7.2", "4.4.2.60000", "", null].map(editionFromVersion))
      .toEqual(["classic-mists", "forever", "classic-era", "classic-tbc", "retail", null, null, null]);
  });

  it("judges _classic_ from the install, named folders by their name, and nothing without the files", async () => {
    expect(await gameFolderEdition(install().root, "_classic_")).toBe("classic-mists");
    expect(await gameFolderEdition(install({ build: [row("1.60.3.80000", "wow_classic")] }).root, "_classic_")).toBe("forever");
    expect(await gameFolderEdition(install({ flavor: null }).root, "_classic_")).toBeNull();
    expect(await gameFolderEdition(install({ build: null }).root, "_classic_")).toBeNull();
    expect(await gameFolderEdition(install({ build: [row("6.0.1.90000", "wow_classic")] }).root, "_classic_")).toBeNull();
    expect(await gameFolderEdition("nowhere", "_retail_")).toBe("retail");
  });
});

describe("a Mists Classic install gets the addon from the companion", () => {
  it("offers the Mists zip when the addon is missing, older, or built for another version", async () => {
    const missing = await checkInstalledAddon(install().watch);
    expect(missing).toMatchObject({ status: "not-installed", expected: "classic-mists" });
    expect(decideAddonInstall({ addon: missing, companionVersion: "10.4.0" })).toMatchObject({ action: "install" });
    expect(releaseAssets("10.4.0", "Guilded", missing.expected).zipName).toBe("Guilded-v10.4.0-classic-mists.zip");

    const older = await checkInstalledAddon(install({ toc: "## Interface: 50504\n## Version: 10.3.0\n## X-Guilded-Edition: classic-mists\n" }).watch);
    expect(decideAddonInstall({ addon: older, companionVersion: "10.4.0" })).toMatchObject({ action: "update", reason: "older" });
    expect(await checkInstalledAddon(install({ toc: "## Interface: 16001\n## Version: 10.4.0\n## X-Guilded-Edition: forever\n" }).watch)).toMatchObject({ status: "wrong-edition", expected: "classic-mists" });
  });

  it("leaves a _classic_ folder alone when the install does not tell its version", async () => {
    expect((await checkInstalledAddon(install({ flavor: null }).watch)).status).toBe("unchecked");
  });

  it("never offers a Forever player the Mists saved file, however new it is", async () => {
    const { root, watch } = install();
    const save = (file: string, days: number) => { mkdirSync(join(file, ".."), { recursive: true }); writeFileSync(file, "x"); const at = Date.now() / 1000 - days * 86400; utimesSync(file, at, at); return file; };
    const forever = save(join(root, "_forever_", "WTF", "Account", "ACCT#1", "SavedVariables", "Guilded.lua"), 10);
    save(watch, 0);
    expect((await checkSavedFile(forever)).candidate).toBeNull();
    // Without the version it was offered: that is what the file is for.
    rmSync(join(root, "_classic_", ".flavor.info"));
    expect((await checkSavedFile(forever)).candidate).toMatchObject({ path: watch });
  });

  it("ships with the companion app", () => {
    expect(readFileSync("companion-app/package.json", "utf8")).toContain('"client-build.mjs"');
  });
});
