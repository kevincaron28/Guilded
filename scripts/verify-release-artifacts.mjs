// Verify the actual local release files and regenerate their publication checksums.
// No credentials, production writes, installer execution, or bot startup.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, join } from "node:path";
import { unzipSync } from "fflate";
import { releaseMetadata } from "./release-metadata.mjs";
import { releaseSource } from "./release-source.mjs";

const version = JSON.parse(readFileSync("package.json", "utf8")).version;
const release = releaseMetadata();
for (const path of ["package-lock.json", "companion-app/package.json", "companion-app/package-lock.json"]) {
  assert.equal(JSON.parse(readFileSync(path, "utf8")).version, version, `${path}: version mismatch`);
}
const zipPath = `dist/Guilded-v${version}.zip`;
const dungeonsZipPath = `dist/GuildedDungeons-v${version}.zip`;
const duelsZipPath = `dist/GuildedDuels-v${version}.zip`;
const installerPath = `dist/companion/Guilded Companion Setup ${version}.exe`;
const notesPath = `dist/Guilded-v${version}-Release-Notes.md`;
const files = unzipSync(readFileSync(zipPath));
const toc = Buffer.from(files["Guilded/Guilded.toc"]).toString("utf8");
assert.match(toc, new RegExp(`^## Version: ${version.replaceAll(".", "\\.")}$`, "m"));
assert.ok(files["Guilded/INSTALL.md"], "Missing member installation guide");
for (const path of Object.keys(files)) {
  assert.ok(path.startsWith("Guilded/") && !path.includes(".."), `Unsafe archive path: ${path}`);
  assert.ok(!/(?:^|\/)(?:\.env[^/]*|config\.json|SavedVariables|RaidTools\.lua)$/i.test(path), `Private or removed file: ${path}`);
}
for (const path of toc.split(/\r?\n/).map(line => line.trim()).filter(line => line.endsWith(".lua"))) {
  assert.ok(files[`Guilded/${path.replaceAll("\\", "/")}`], `Missing TOC file: ${path}`);
}
const standings = Buffer.from(files["Guilded/Standings.lua"]).toString("utf8");
for (const path of ["Core.lua", "Modules/Loot.lua", "Modules/Council.lua", "Modules/LootRoll.lua", "Modules/Sync.lua"]) {
  assert.deepEqual(Buffer.from(files[`Guilded/${path}`] ?? []), readFileSync(`addon/Guilded/${path}`), `Missing or stale raid pricing module: ${path}`);
}
assert.match(standings, /players = \{\}/);
assert.match(standings, /GuildedLedgerAccepted = \{\}/);
assert.doesNotMatch(standings, /credential|discordId|sourceRef|GuildedDB/i);
// Guilded Dungeons is part of the same release, not an optional unchecked ZIP.
const dungeonsFiles = unzipSync(readFileSync(dungeonsZipPath));
const dungeonsToc = Buffer.from(dungeonsFiles["GuildedDungeons/GuildedDungeons.toc"]).toString("utf8");
assert.match(dungeonsToc, new RegExp(`^## Version: ${version.replaceAll(".", "\\.")}$`, "m"));
assert.doesNotMatch(dungeonsToc, /^## (?:RequiredDeps|Dependencies):/mi);
for (const path of Object.keys(dungeonsFiles)) {
  assert.ok(/^GuildedDungeons\/[A-Za-z0-9_./-]+$/.test(path) && !path.includes(".."), `Unsafe dungeon archive path: ${path}`);
  assert.ok(!/(?:^|\/)(?:\.env[^/]*|config\.json|SavedVariables)$/i.test(path), `Private dungeon file: ${path}`);
  assert.deepEqual(Buffer.from(dungeonsFiles[path]), readFileSync(join("addon", path)), `Stale dungeon artifact: ${path}`);
}
for (const path of dungeonsToc.split(/\r?\n/).map(line => line.trim()).filter(line => line.endsWith(".lua") && !line.startsWith("#"))) {
  assert.ok(dungeonsFiles[`GuildedDungeons/${path.replaceAll("\\", "/")}`], `Missing dungeon TOC file: ${path}`);
}
assert.ok(dungeonsFiles["GuildedDungeons/README.md"] && dungeonsFiles["GuildedDungeons/LICENSE.txt"], "Missing standalone instructions/license");
assert.equal(Buffer.from(dungeonsFiles["GuildedDungeons/Accepted.lua"]).toString("utf8").replaceAll("\r\n", "\n"),
  "-- Replaced by your paired companion. Keeps Guilded's list when both addons are installed.\nGuildedDungeonAccepted = GuildedDungeonAccepted or {}\n",
  "Standalone package contains personal accepted/public scores");
// Guilded Duels (docs/plans/GUILDED_DUELS_ADDON.md) ships with the same release and the same checks.
const duelsFiles = unzipSync(readFileSync(duelsZipPath));
const duelsToc = Buffer.from(duelsFiles["GuildedDuels/GuildedDuels.toc"]).toString("utf8");
assert.match(duelsToc, new RegExp(`^## Version: ${version.replaceAll(".", "\\.")}$`, "m"));
assert.doesNotMatch(duelsToc, /^## (?:RequiredDeps|Dependencies):/mi);
for (const path of Object.keys(duelsFiles)) {
  assert.ok(/^GuildedDuels\/[A-Za-z0-9_./-]+$/.test(path) && !path.includes(".."), `Unsafe duel archive path: ${path}`);
  assert.ok(!/(?:^|\/)(?:\.env[^/]*|config\.json|SavedVariables)$/i.test(path), `Private duel file: ${path}`);
  assert.deepEqual(Buffer.from(duelsFiles[path]), readFileSync(join("addon", path)), `Stale duel artifact: ${path}`);
}
for (const path of duelsToc.split(/\r?\n/).map(line => line.trim()).filter(line => line.endsWith(".lua") && !line.startsWith("#"))) {
  assert.ok(duelsFiles[`GuildedDuels/${path.replaceAll("\\", "/")}`], `Missing duel TOC file: ${path}`);
}
assert.ok(duelsFiles["GuildedDuels/README.md"] && duelsFiles["GuildedDuels/LICENSE.txt"], "Missing duel addon instructions/license");
const require = createRequire(new URL("../companion-app/package.json", import.meta.url));
const { extractFile } = require("@electron/asar");
const asar = "dist/companion/win-unpacked/resources/app.asar";
assert.equal(JSON.parse(extractFile(asar, "package.json").toString()).version, version);
for (const path of ["main.cjs", "preload.cjs", "detect-wow.cjs", "update-check.cjs", "i18n.cjs", "locales/fr.json", "ipc-security.cjs", "sign-in-loopback.cjs", "renderer/main.html", "renderer/main.js", "renderer/main.css", "renderer/ui-bundle.js"]) {
  assert.deepEqual(extractFile(asar, path), readFileSync(join("companion-app", path)), `Stale packaged companion: ${path}`);
}
const companionPackage = JSON.parse(readFileSync("companion-app/package.json", "utf8"));
for (const resource of companionPackage.build.extraResources.filter(resource => resource.from === "../companion")) {
  for (const path of resource.filter) {
    assert.deepEqual(readFileSync(join("dist/companion/win-unpacked/resources", resource.to, path)),
      readFileSync(join("companion", path)), `Stale packaged engine: ${path}`);
  }
}
// Signed releases (9.5.12, scripts/release-sign.mjs): a signature on site/releases.json must match the companion's built-in keys.
// A missing one is only reported until the owner turns enforcement on (docs/COMPANION_AUTO_UPDATE.md, "Signed releases").
{
  const { verifyRelease } = require("./release-signature.cjs");
  const { RELEASE_PUBLIC_KEYS, REQUIRE_RELEASE_SIGNATURE } = require("./release-keys.cjs");
  const feed = JSON.parse(readFileSync("site/releases.json", "utf8")).guilded;
  const signed = verifyRelease(feed, RELEASE_PUBLIC_KEYS).status;
  assert.notEqual(signed, "invalid", "site/releases.json: the release signature does not match (run npm run release:sign)");
  if (REQUIRE_RELEASE_SIGNATURE) assert.equal(signed, "valid", "site/releases.json must be signed: the companion requires signatures");
  if (signed !== "valid") console.warn(`site/releases.json signature: ${signed} (sign it with npm run release:sign after its checksums are updated).`);
}
const installer = readFileSync(installerPath);
assert.equal(installer.subarray(0, 2).toString(), "MZ", "Installer is not a Windows executable");
writeFileSync(notesPath, release.notesText);
const artifacts = [zipPath, dungeonsZipPath, duelsZipPath, installerPath, notesPath].map(path => ({
  // GitHub normalizes spaces in uploaded asset names to periods.
  name: basename(path).replaceAll(" ", "."), localPath: path, bytes: readFileSync(path).length,
  sha256: createHash("sha256").update(readFileSync(path)).digest("hex"),
}));
// The stable direct-download link (https://github.com/kevincaron28/Guilded/releases/latest/download/Guilded.Companion.Setup.exe)
// needs a fixed-name copy of the installer on every release: same bytes, same checksum.
artifacts.push({ ...artifacts.find(file => file.localPath === installerPath), name: "Guilded.Companion.Setup.exe" });
writeFileSync(`dist/Guilded-v${version}-SHA256SUMS.txt`, artifacts.map(file => `${file.sha256}  ${file.name}`).join("\n") + "\n");
const { sourceCommit, sourceDirty, changedPaths, untrackedPaths } = releaseSource();
if (process.env.CI) assert.equal(sourceDirty, false, `CI packaging changed source: ${[...changedPaths, ...untrackedPaths].join(", ")}`);
writeFileSync(`dist/Guilded-v${version}-Artifact-Verification.json`, JSON.stringify({
  version, channel: release.channel, acceptance: release.acceptance, sourceCommit, sourceDirty, changedPaths, untrackedPaths, verifiedAt: new Date().toISOString(),
  archiveFiles: Object.keys(files).length, dungeonsArchiveFiles: Object.keys(dungeonsFiles).length, duelsArchiveFiles: Object.keys(duelsFiles).length, artifacts,
  limitations: ["Unverified real-client follow-up is tracked separately", "Windows installer is unsigned", "Installer execution is not verified by this check"],
}, null, 2) + "\n");
console.log(`Verified ${version} ${release.channel} addons (${Object.keys(files).length} + ${Object.keys(dungeonsFiles).length} + ${Object.keys(duelsFiles).length} files), packaged companion source and installer; regenerated notes and SHA-256 sums. Source dirty: ${sourceDirty}.`);
