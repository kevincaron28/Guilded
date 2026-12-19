#!/usr/bin/env node
/* global FormData, Blob */
// Uploads release zips to CurseForge through the official upload API, without the authors website.
//
//   node scripts/curseforge-upload.mjs --dry-run                 (checks token, versions, files; uploads nothing)
//   node scripts/curseforge-upload.mjs                           (uploads the Forever zips for package.json's version)
//   node scripts/curseforge-upload.mjs --dir <folder> --game-version 1.60.1 --type release
//   node scripts/curseforge-upload.mjs --goldcandle --dry-run    (GoldCandle alone: its own project, as a Beta, with
//                                                                 docs/curseforge/GOLDCANDLE_<version>_CHANGELOG.md;
//                                                                 build the zip first with npm run goldcandle:zip)
//
// Token: CURSEFORGE_API_TOKEN in .env.local (create it at https://legacy.curseforge.com/account/api-tokens).
// The token is sent only in the X-Api-Token header to wow.curseforge.com and is never printed.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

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
const gameVersionName = flag("game-version", "1.60.1");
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
  { projectId: GOLDCANDLE_PROJECT_ID, file: `GoldCandle-v${version}-preview.zip`, displayName: `GoldCandle ${version} beta` },
] : [
  { projectId: 1712677, file: `Guilded-v${version}-forever.zip`, displayName: `Guilded ${version} (WoW Forever)` },
  { projectId: 1754138, file: `GuildedDungeons-v${version}-forever.zip`, displayName: undefined },
  ...(DUELS_PROJECT_ID ? [{ projectId: DUELS_PROJECT_ID, file: `GuildedDuels-v${version}-forever.zip`, displayName: undefined }] : []),
];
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
const matches = versions.filter(v => v.name === gameVersionName);
if (matches.length !== 1) {
  console.error(`Expected exactly one game version named ${gameVersionName}, found ${matches.length}:`, matches.map(v => `${v.id} (type ${v.gameVersionTypeID})`).join(", "));
  process.exit(1);
}
const gameVersionId = matches[0].id;
console.log(`${goldCandle ? "GoldCandle" : "Guilded"} ${version}: game version ${gameVersionName} = id ${gameVersionId}, type ${releaseType}, changelog from ${existsSync(notesFile) ? notesFile : "fallback text"}`);

for (const u of uploads) {
  const full = path.join(dir, u.file);
  if (!existsSync(full)) {
    console.error(`Missing ${full}`);
    process.exit(1);
  }
  const bytes = readFileSync(full);
  console.log(`${u.file}: ${bytes.length} bytes -> project ${u.projectId}${u.displayName ? ` as "${u.displayName}"` : ""}`);
  if (dryRun) continue;

  const metadata = { changelog, changelogType: "markdown", gameVersions: [gameVersionId], releaseType };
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
    if (id) uploadedIds.push({ projectId: u.projectId, id });
  } catch { /* the id is also on the public file page */ }
}
console.log(dryRun ? "Dry run only: nothing uploaded." : "Done. CurseForge reviews new files before they appear publicly.");
if (goldCandle) {
  if (!dryRun) console.log(`GoldCandle ${version}: CurseForge file id ${uploadedIds[0]?.id ?? "(see the project's Files page)"} on project ${GOLDCANDLE_PROJECT_ID}.`);
  process.exit(0);
}
const byProject = Object.fromEntries(uploadedIds.map(row => [row.projectId, row.id]));
const snippet = {
  version,
  editions: {
    forever: {
      guilded: `https://www.curseforge.com/wow/addons/guilded/files/${byProject[1712677] ?? "<guilded-file-id>"}`,
      dungeons: `https://www.curseforge.com/wow/addons/guilded-dungeons/files/${byProject[1754138] ?? "<dungeons-file-id>"}`,
      ...(DUELS_PROJECT_ID ? { duels: `https://www.curseforge.com/wow/addons/guilded-duels/files/${byProject[DUELS_PROJECT_ID] ?? "<duels-file-id>"}` } : {})
    }
  }
};
console.log("After the files are public, put this in site/releases.json under guilded.curseforge (check https://api.cfwidget.com/1712677 and https://api.cfwidget.com/1754138):");
console.log(JSON.stringify(snippet, null, 2));
