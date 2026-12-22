#!/usr/bin/env node
// Builds every addon zip of a release and gathers them, with the companion installer if it is built, in the release
// folder with a SHA256SUMS file (scripts/release/README.md, step 1).
//   node scripts/release/build-zips.mjs            print the plan
//   node scripts/release/build-zips.mjs --apply    build: Guilded, Guilded Dungeons and Guilded Duels zips, one zip per WoW
//                                                  version (npm run addon:editions) and their check; then gather
//   node scripts/release/build-zips.mjs --apply --gather-only   only copy what dist/ already holds
//   --out <folder>   instead of %USERPROFILE%\Desktop\guilded-release-<version>
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { execute, parseArgs, releaseDir, repo, runMain, sha256, step, version } from "./lib.mjs";

/** The WoW versions a release ships a zip for, in the order of scripts/build-addon-editions.mjs. */
export const RELEASE_EDITIONS = ["forever", "classic-era", "classic-tbc", "classic-mists", "retail"];

/** The files of a release, from dist/, by the names GitHub, the website and CurseForge use. */
export function releaseFiles(v, root = repo) {
  const installer = join(root, "dist", "companion", `Guilded Companion Setup ${v}.exe`);
  return [
    { from: join(root, "dist", `Guilded-v${v}.zip`) },
    { from: join(root, "dist", `GuildedDungeons-v${v}.zip`) },
    { from: join(root, "dist", `GuildedDuels-v${v}.zip`) },
    ...RELEASE_EDITIONS.flatMap((edition) => [
      { from: join(root, "dist", "editions", `Guilded-v${v}-${edition}.zip`) },
      { from: join(root, "dist", "editions", `GuildedDungeons-v${v}-${edition}.zip`) },
      { from: join(root, "dist", "editions", `GuildedDuels-v${v}-${edition}.zip`), optional: true }
    ]),
    { from: installer, name: `Guilded.Companion.Setup.${v}.exe`, optional: true },
    { from: installer, name: "Guilded.Companion.Setup.exe", optional: true }
  ].map((file) => ({ ...file, name: file.name ?? basename(file.from) }));
}

export function buildSteps() {
  return [
    step("Guilded zip", ["npm", "run", "addon:zip"]),
    step("Guilded Dungeons zip (its sync may rewrite line endings of Shared/*.lua: `git checkout` them afterwards)", ["npm", "run", "dungeons:zip"]),
    step("Guilded Duels zip", ["npm", "run", "duels:zip"]),
    step("The edition zips CurseForge and the companion install (WoW Forever, Classic Era, TBC Anniversary, Mists Classic, Retail)", ["npm", "run", "addon:editions"]),
    step("Check the edition zips", ["npm", "run", "addon:verify-editions"])
  ];
}

/** Copies the files into the release folder and writes SHA256SUMS. Returns the missing required files. */
export function gather(files, out) {
  const missing = files.filter((file) => !file.optional && !existsSync(file.from)).map((file) => file.from);
  if (missing.length) return missing;
  mkdirSync(out, { recursive: true });
  for (const file of files) if (existsSync(file.from)) copyFileSync(file.from, join(out, file.name));
  const names = readdirSync(out).filter((name) => name !== "SHA256SUMS" && /\.(zip|exe)$/.test(name)).sort();
  writeFileSync(join(out, "SHA256SUMS"), names.map((name) => `${sha256(join(out, name))}  ${name}`).join("\n") + "\n");
  return [];
}

export function main(argv) {
  const options = parseArgs(argv, { values: ["--out"], flags: ["--gather-only"] });
  const v = version();
  const out = releaseDir(v, options.out);
  const files = releaseFiles(v);
  if (!options["gather-only"] && execute(buildSteps(), options.apply) !== 0) return 1;
  console.log(`\nGather into ${out}:`);
  for (const file of files) console.log(`   ${file.name}${file.optional ? " (if built)" : ""}${existsSync(file.from) ? "" : "   [not built yet]"}`);
  if (!files.some((file) => file.name.endsWith(".exe") && existsSync(file.from))) {
    console.log("   The installer is built separately: npm run dist --prefix companion-app (then npm run companion:selftest).");
  }
  if (!options.apply) return 0;
  const missing = gather(files, out);
  if (missing.length) { console.error(`Missing:\n  ${missing.join("\n  ")}`); return 1; }
  console.log(`Done: ${out}\\SHA256SUMS lists every file. Next: scripts/release/README.md step 2.`);
  return 0;
}

runMain(import.meta.url, main);
