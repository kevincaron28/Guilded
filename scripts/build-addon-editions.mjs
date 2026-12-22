import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { TextDecoder, TextEncoder } from "node:util";
import { zipSync, unzipSync } from "fflate";
import luaparse from "luaparse";
import { editionFromInterface } from "../companion/game-edition.mjs";
import { check } from "./build-dungeons-addon.mjs";
import { check as checkDuels } from "./build-duels-addon.mjs";
import { releaseMetadata } from "./release-metadata.mjs";
import { releaseSource } from "./release-source.mjs";

// Guilded supports WoW Forever only (docs/plans/FOREVER_ONLY_REMOVAL.md). Packaging baseline, not client
// acceptance: the live client (.build.info product wowf, 1.60.1.70790) is 16001, as the beta was; patch 1.60.2
// (on the PTR since 16 December 2026) is 16002, so the zips list both and load before and after that patch.
// Release operators can supply observed GetBuildInfo() interfaces with --interface=forever:<n>[,<n>...]. Run
// `npm run addon:verify-editions` before uploading a zip.
export const EDITION_INTERFACES = { forever: [16001, 16002] };
const EMPTY = "-- No guild data is shipped. Your paired companion supplies this file.\nGuildedStandings = { updatedAt = nil, baseGp = 0, players = {} }\nGuildedLedgerAccepted = {}\nGuildedItems = nil\nGuildedLoot = nil\nGuildedNextRaid = nil\nGuildedRaids = nil\nGuildedDungeonAccepted = {}\nGuildedDungeonBoard = nil\n";

export function packageEdition(addon, edition, interfaces = EDITION_INTERFACES[edition]) {
  const apis = Array.isArray(interfaces) ? interfaces : [interfaces];
  if (!Object.hasOwn(EDITION_INTERFACES, edition) || apis.length === 0 || apis.some((one) => editionFromInterface(one) !== edition)) throw new Error("Interface does not belong to the selected edition.");
  const api = apis.join(", ");
  const source = join("addon", addon), files = {};
  function collect(dir, prefix = "") {
    for (const entry of readdirSync(dir, {withFileTypes:true})) {
      const relative = prefix + entry.name;
      if (entry.isDirectory()) collect(join(dir,entry.name), relative + "/");
      else if (!entry.name.endsWith(".mjs")) files[`${addon}/${relative}`] = new Uint8Array(readFileSync(join(dir,entry.name)));
    }
  }
  collect(source);
  const tocPath = `${addon}/${addon}.toc`;
  let toc = new TextDecoder().decode(files[tocPath]);
  const version = /^## Version:\s*(\S+)/m.exec(toc)?.[1];
  if (!version) throw new Error("Missing version");
  toc = toc.replace(/^## Interface:.*$/m, `## Interface: ${api}\n## X-Guilded-Edition: ${edition}`).replaceAll("WoW Forever", edition);
  files[tocPath] = new TextEncoder().encode(toc);
  if (addon === "Guilded") files[`${addon}/Standings.lua`] = new TextEncoder().encode(EMPTY);
  const release = releaseMetadata();
  files[`${addon}/EDITION.txt`] = new TextEncoder().encode(`Guilded ${version}\nEdition: ${edition}\nInterface: ${api}\nChannel: ${release.channel}\nReal-client and two-PC checks remain pending; provisional benchmarks require in-game calibration.\nInstall this folder into this edition's Interface/AddOns. Pair a separate companion connection for each in-game guild.\n`);
  for (const [file,data] of Object.entries(files)) if(file.endsWith(".lua")) luaparse.parse(new TextDecoder().decode(data),{luaVersion:"5.1"});
  const packed = zipSync(files,{level:9}), unpacked=unzipSync(packed);
  for(const line of toc.split(/\r?\n/).map(s=>s.trim()).filter(s=>s.endsWith(".lua")&&!s.startsWith("#"))) {
    if(!unpacked[`${addon}/${line.replaceAll("\\","/")}`]) throw new Error(`Missing ${line}`);
  }
  return {filename:`${addon}-v${version}-${edition}.zip`,packed,version,edition,interface:api,sha256:createHash("sha256").update(packed).digest("hex")};
}

export function buildEditionPackages(args=process.argv.slice(2)) {
  check();
  checkDuels();
  const apis={...EDITION_INTERFACES};
  for(const arg of args) {
    const match=/^--interface=([a-z-]+):(\d+(?:,\d+)*)$/.exec(arg);
    if(!match || !Object.hasOwn(EDITION_INTERFACES, match[1])) throw new Error(`Unknown argument: ${arg}`);
    apis[match[1]]=match[2].split(",").map(Number);
  }
  const dir="dist/editions"; mkdirSync(dir,{recursive:true});
  const sourceState=releaseSource();
  if(process.env.CI && sourceState.sourceDirty) throw new Error(`CI packaging changed source: ${[...sourceState.changedPaths,...sourceState.untrackedPaths].join(", ")}`);
  const manifest={sourceCommit:sourceState.sourceCommit,dirty:sourceState.sourceDirty,clientAcceptance:"pending",packages:[]};
  for(const edition of Object.keys(EDITION_INTERFACES)) for(const addon of ["Guilded","GuildedDungeons","GuildedDuels"]) {
    const {packed,...record}=packageEdition(addon,edition,apis[edition]);
    writeFileSync(join(dir,record.filename),packed); manifest.packages.push(record);
  }
  writeFileSync(join(dir,"manifest.json"),JSON.stringify(manifest,null,2)+"\n");
  console.log(`Built and verified ${manifest.packages.length} WoW Forever packages in ${dir}. Client acceptance remains pending.`);
}
if(process.argv[1]===fileURLToPath(import.meta.url)) buildEditionPackages();
