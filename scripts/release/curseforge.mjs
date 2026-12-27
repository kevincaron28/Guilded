#!/usr/bin/env node
// Uploads the zips of every WoW version (WoW Forever, Classic Era, TBC Anniversary, Mists Classic, Retail) to CurseForge (scripts/release/README.md, step 5) through scripts/curseforge-upload.mjs.
// Without --apply it runs that script's own --dry-run: it checks the token (CURSEFORGE_API_TOKEN, from .env.local or
// the environment; never printed), the game version and that every zip is in the release folder, and uploads nothing.
//   node scripts/release/curseforge.mjs                  dry run
//   node scripts/release/curseforge.mjs --apply          upload (CurseForge reviews each file before it is public)
//   --dir <folder>  --game-version 1.60.1,1.60.2  --type release|beta|alpha  --editions forever,retail   passed through
import { execute, parseArgs, releaseDir, runMain, step } from "./lib.mjs";

/** @param {{ apply?: boolean, dir?: string, gameVersion?: string, type?: string, editions?: string }} [options] */
export function uploadCommand({ apply = false, dir, gameVersion, type, editions } = {}) {
  const command = [process.execPath, "scripts/curseforge-upload.mjs", "--dir", releaseDir(undefined, dir)];
  if (gameVersion) command.push("--game-version", gameVersion);
  if (editions) command.push("--editions", editions);
  if (type) {
    if (!["release", "beta", "alpha"].includes(type)) throw new Error("--type is release, beta or alpha");
    command.push("--type", type);
  }
  if (!apply) command.push("--dry-run");
  return command;
}

export function main(argv) {
  const options = parseArgs(argv, { values: ["--dir", "--game-version", "--type", "--editions"] });
  const command = uploadCommand({ apply: options.apply, dir: options.dir, gameVersion: options["game-version"], type: options.type, editions: options.editions });
  // The dry run of curseforge-upload.mjs only reads, so it runs even without --apply.
  const code = execute([step(options.apply ? "Upload to CurseForge" : "CurseForge dry run (token, game version, files; no upload)", command)], true);
  if (code === 0 && !options.apply) console.log("\nAdd --apply to upload. After approval, put the printed links in site/releases.json (guilded.curseforge).");
  return code;
}

runMain(import.meta.url, main);
