#!/usr/bin/env node
/* global FormData, Blob */
// Uploads release zips to CurseForge through the official upload API, without the authors website.
//
//   node scripts/curseforge-upload.mjs --dry-run                 (checks token, versions, files; uploads nothing)
//   node scripts/curseforge-upload.mjs                           (uploads the zips of every WoW version for package.json's version)
//   node scripts/curseforge-upload.mjs --dir <folder> --game-version 1.60.1,1.60.2 --type release
//   --editions forever,retail       only these WoW versions (default: all five)
//   --game-version-<edition> <name> CurseForge game version for that WoW version (--game-version is Forever's);
//                                   one name, or several with commas when one zip covers them
//   node scripts/curseforge-upload.mjs --goldcandle --dry-run    (GoldCandle alone: its own project, as a Beta, with
//                                                                 docs/curseforge/GOLDCANDLE_<version>_CHANGELOG.md;
//                                                                 build the zip first with npm run goldcandle:zip)
//
// Token: CURSEFORGE_API_TOKEN in .env.local (create it at https://legacy.curseforge.com/account/api-tokens).
// The token is sent only in the X-Api-Token header to wow.curseforge.com and is never printed.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { gameVersionIds as idsFor, gameVersionNames as namesIn } from "./release/game-versions.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : fallback;
};
const dryRun = args.includes("--dry-run");
const goldCandle = args.includes("--goldcandle");

function readEnvToken() {
  if (process.env.CURSEFORGE_API_TOKEN) return process.env.CURSEFORGE_API_TOKEN.trim();
  if (!existsSync(".env.local")) return "";
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*CURSEFORGE_API_TOKEN\s*=\s*"?([^"\r\n]*)"?\s*$/);
    if (m) return m[1].trim();
  }
  return "";
}

// GoldCandle has its own version (its .toc) and its own CurseForge project; it is still a beta.
const GOLDCANDLE_PROJECT_ID = 1856816;
const goldCandleVersion = readFileSync("addon/GoldCandle/GoldCandle.toc", "utf8").match(/^## Version:\s*(\S+)/m)?.[1];
const version = goldCandle ? goldCandleVersion : JSON.parse(readFileSync("package.json", "utf8")).version;
const dir = flag("dir", goldCandle ? "dist/preview" : path.join(process.env.USERPROFILE ?? "", "Desktop", `guilded-release-${version}`));
// The CurseForge game versions each WoW version's zip is filed under (the client versions, warcraft.wiki.gg 22 December 2026).
// Forever's zips list both of its interfaces (16001, 16002), so they are filed under both.
// The dry run checks that each name is exactly one CurseForge game version before anything is uploaded.
const DEFAULT_GAME_VERSIONS = { forever: "1.60.1,1.60.2", "classic-era": "1.15.9", "classic-tbc": "2.5.6", "classic-mists": "5.5.4", retail: "12.1.7" };
const EDITION_NAMES = { forever: "WoW Forever", "classic-era": "Classic Era", "classic-tbc": "TBC Anniversary", "classic-mists": "Mists Classic", retail: "Retail" };
const editionVersions = Object.fromEntries(Object.entries(DEFAULT_GAME_VERSIONS).map(([edition, name]) =>
  [edition, namesIn(flag(`game-version-${edition}`, edition === "forever" ? flag("game-version", name) : name))]));
const editions = flag("editions", Object.keys(DEFAULT_GAME_VERSIONS).join(",")).split(",").map(e => e.trim()).filter(Boolean);
const unknownEdition = editions.find(e => !Object.hasOwn(DEFAULT_GAME_VERSIONS, e));
if (unknownEdition) {
  console.error(`Unknown WoW version ${unknownEdition}. Use ${Object.keys(DEFAULT_GAME_VERSIONS).join(", ")}.`);
  process.exit(1);
}
const releaseType = flag("type", goldCandle ? "beta" : "release");
const API = "https://wow.curseforge.com/api";

const notesFile = goldCandle
  ? `docs/curseforge/GOLDCANDLE_${version.replaceAll(".", "_")}_CHANGELOG.md`
  : `docs/V${version.replaceAll(".", "_")}_RELEASE_NOTES.md`;
if (goldCandle && !existsSync(notesFile)) {
  console.error(`Missing ${notesFile}: write GoldCandle ${version}'s CurseForge changelog first.`);
  process.exit(1);
}
const changelog = existsSync(notesFile) ? readFileSync(notesFile, "utf8") : `Guilded ${version}`;

// Guilded Duels (docs/plans/GUILDED_DUELS_ADDON.md): the CurseForge project the owner created on 3 December 2026. Set it to null to
// leave its zip out of an upload (it is still on GitHub and the website).
const DUELS_PROJECT_ID = 1849264;
const uploads = goldCandle ? [
  { projectId: GOLDCANDLE_PROJECT_ID, file: `GoldCandle-v${version}-preview.zip`, displayName: `GoldCandle ${version} beta`, gameVersions: editionVersions.forever },
] : editions.flatMap(edition => [
  { edition, projectId: 1712677, file: `Guilded-v${version}-${edition}.zip`, displayName: `Guilded ${version} (${EDITION_NAMES[edition]})`, gameVersions: editionVersions[edition] },
  { edition, projectId: 1754138, file: `GuildedDungeons-v${version}-${edition}.zip`, displayName: edition === "forever" ? undefined : `Guilded Dungeons ${version} (${EDITION_NAMES[edition]})`, gameVersions: editionVersions[edition] },
  ...(DUELS_PROJECT_ID ? [{ edition, projectId: DUELS_PROJECT_ID, file: `GuildedDuels-v${version}-${edition}.zip`, displayName: edition === "forever" ? undefined : `Guilded Duels ${version} (${EDITION_NAMES[edition]})`, gameVersions: editionVersions[edition] }] : []),
]);
if (!goldCandle && !DUELS_PROJECT_ID) console.log("Guilded Duels has no CurseForge project yet (DUELS_PROJECT_ID): its zip is not uploaded.");

const uploadedIds = [];
const token = readEnvToken();
if (!token) {
  console.error("CURSEFORGE_API_TOKEN is missing. Create one at https://legacy.curseforge.com/account/api-tokens and add it to .env.local.");
  process.exit(1);
}
const headers = { "X-Api-Token": token };

const versionsRes = await fetch(`${API}/game/versions`, { headers });
if (!versionsRes.ok) {
  console.error(`Game versions request failed: HTTP ${versionsRes.status}. Check the token.`);
  process.exit(1);
}
const versions = await versionsRes.json();
let gameVersionIds;
try {
  gameVersionIds = idsFor(uploads.flatMap(u => u.gameVersions), versions);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
console.log(`${goldCandle ? "GoldCandle" : "Guilded"} ${version}: game versions ${Object.entries(gameVersionIds).map(([name, id]) => `${name} = id ${id}`).join(", ")}, type ${releaseType}, changelog from ${existsSync(notesFile) ? notesFile : "fallback text"}`);

// Check every file before the first upload, so a missing zip never leaves a release half uploaded.
const missing = uploads.map(u => path.join(dir, u.file)).filter(full => !existsSync(full));
if (missing.length) {
  console.error(`Missing ${missing.join(", ")}`);
  process.exit(1);
}
for (const u of uploads) {
  const full = path.join(dir, u.file);
  const bytes = readFileSync(full);
  console.log(`${u.file}: ${bytes.length} bytes -> project ${u.projectId}${u.displayName ? ` as "${u.displayName}"` : ""}, game version${u.gameVersions.length > 1 ? "s" : ""} ${u.gameVersions.join(" and ")}`);
  if (dryRun) continue;

  const metadata = { changelog, changelogType: "markdown", gameVersions: u.gameVersions.map(name => gameVersionIds[name]), releaseType };
  if (u.displayName) metadata.displayName = u.displayName;
  const form = new FormData();
  form.append("metadata", JSON.stringify(metadata));
  form.append("file", new Blob([bytes], { type: "application/zip" }), u.file);
  const res = await fetch(`${API}/projects/${u.projectId}/upload-file`, { method: "POST", headers, body: form });
  const body = await res.text();
  if (!res.ok) {
    console.error(`Upload failed for ${u.file}: HTTP ${res.status} ${body.slice(0, 300)}`);
    process.exit(1);
  }
  console.log(`Uploaded ${u.file}: ${body}`);
  try {
    const id = JSON.parse(body).id;
    if (id) uploadedIds.push({ edition: u.edition, projectId: u.projectId, id });
  } catch { /* the id is also on the public file page */ }
}
console.log(dryRun ? "Dry run only: nothing uploaded." : "Done. CurseForge reviews new files before they appear publicly.");
if (goldCandle) {
  if (!dryRun) console.log(`GoldCandle ${version}: CurseForge file id ${uploadedIds[0]?.id ?? "(see the project's Files page)"} on project ${GOLDCANDLE_PROJECT_ID}.`);
  process.exit(0);
}
const fileLink = (edition, projectId, slug) => `https://www.curseforge.com/wow/addons/${slug}/files/${uploadedIds.find(row => row.edition === edition && row.projectId === projectId)?.id ?? `<${slug}-${edition}-file-id>`}`;
const snippet = {
  version,
  editions: Object.fromEntries(editions.map(edition => [edition, {
    guilded: fileLink(edition, 1712677, "guilded"),
    dungeons: fileLink(edition, 1754138, "guilded-dungeons"),
    ...(DUELS_PROJECT_ID ? { duels: fileLink(edition, DUELS_PROJECT_ID, "guilded-duels") } : {})
  }]))
};
console.log("After the files are public, put this in site/releases.json under guilded.curseforge (check https://api.cfwidget.com/1712677 and https://api.cfwidget.com/1754138):");
console.log(JSON.stringify(snippet, null, 2));
