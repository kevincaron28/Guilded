#!/usr/bin/env node
// Points the website at a finished release (scripts/release/README.md, step 6): site/releases.json, the addon zips in site/downloads and
// the two tests that hold the shown version. It reads the release folder build-zips.mjs filled; run it after the GitHub release is out.
//   node scripts/release/site-feed.mjs            say what would change
//   node scripts/release/site-feed.mjs --apply    change the files (then sign with sign-feed.mjs --apply)
//   --dir <folder>  --day YYYY-MM-DD (default: today, UTC)
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs, releaseDir, repo, runMain, sha256, version } from "./lib.mjs";

const ADDONS = ["Guilded", "GuildedDungeons", "GuildedDuels"], EDITIONS = ["forever", "classic-era", "classic-tbc", "classic-mists", "retail"];
export const zipNames = (v) => EDITIONS.flatMap((edition) => ADDONS.map((addon) => `${addon}-v${v}-${edition}.zip`));

/** The feed for release v: the new checksums first, then the two versions before it, for companions that have not updated yet. */
export function nextFeed(feed, { v, day, installer, zips }) {
  const old = feed.guilded, kept = Object.entries(old.addonZips).filter(([name]) => !name.includes(`-v${v}-`));
  const versions = [...new Set(kept.map(([name]) => name.match(/-v([\d.]+)-/)?.[1]))].slice(0, 2);
  return { ...feed, guilded: { ...old,
    github: { ...old.github, version: v, publishedAt: day, url: `https://github.com/kevincaron28/Guilded/releases/tag/v${v}` },
    companionDirect: { ...old.companionDirect, version: v, size: installer.size, sha256: installer.sha256 },
    addonZips: { ...zips, ...Object.fromEntries(kept.filter(([name]) => versions.includes(name.match(/-v([\d.]+)-/)?.[1]))) } } };
}

const words = (day, lang) => new Date(`${day}T00:00:00Z`).toLocaleDateString(lang === "fr" ? "fr-CA" : "en-US", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
const time = (day) => `<time datetime="${day}" data-en="${words(day, "en")}" data-fr="${words(day, "fr")}">${words(day, "en")}</time>`;

/** The tests that hold the shown version, moved with it. A text that is not there exactly is an error, never a silent skip. */
export function movedTests(files, from, to) {
  const swap = (text, pairs) => pairs.reduce((out, [a, b]) => { if (!out.includes(a)) throw new Error(`Not found in the tests: ${a}`); return out.replaceAll(a, b); }, text);
  return {
    "tests/site-release-line.test.mjs": swap(files["tests/site-release-line.test.mjs"], [
      [`toEqual(["${from.v}", "${from.day}"])`, `toEqual(["${to.v}", "${to.day}"])`], [time(from.day), time(to.day)]]),
    "tests/curseforge-pointer.test.mjs": swap(files["tests/curseforge-pointer.test.mjs"], [
      [`GitHub at ${from.v}`, `GitHub at ${to.v}`], [`github.version).toBe("${from.v}")`, `github.version).toBe("${to.v}")`],
      [`companionDirect.version).toBe("${from.v}")`, `companionDirect.version).toBe("${to.v}")`]])
  };
}

export function main(argv) {
  const options = parseArgs(argv, { values: ["--dir", "--day"] });
  const v = version(), dir = releaseDir(v, options.dir), day = options.day ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("--day is YYYY-MM-DD");
  const exe = join(dir, `Guilded.Companion.Setup.${v}.exe`), names = zipNames(v);
  const missing = [exe, ...names.map((name) => join(dir, name))].filter((file) => !existsSync(file));
  if (missing.length) { console.error(`Missing:\n  ${missing.join("\n  ")}`); return 1; }
  const path = join(repo, "site", "releases.json"), feed = JSON.parse(readFileSync(path, "utf8")), was = feed.guilded.github;
  if (was.version === v) { console.error(`site/releases.json already says ${v}.`); return 1; }
  const next = nextFeed(feed, { v, day, installer: { size: statSync(exe).size, sha256: sha256(exe) }, zips: Object.fromEntries(names.map((name) => [name, sha256(join(dir, name))])) });
  const read = (file) => readFileSync(join(repo, file), "utf8");
  const tests = movedTests({ "tests/site-release-line.test.mjs": read("tests/site-release-line.test.mjs"), "tests/curseforge-pointer.test.mjs": read("tests/curseforge-pointer.test.mjs") },
    { v: was.version, day: was.publishedAt }, { v, day });
  const downloads = join(repo, "site", "downloads"), old = readdirSync(downloads).filter((name) => /^Guilded(Dungeons|Duels)?-v[\d.]+-[\w-]+\.zip$/.test(name) && !names.includes(name));
  console.log(`${was.version} -> ${v} (${day}). Installer ${next.guilded.companionDirect.size} bytes, sha256 ${next.guilded.companionDirect.sha256}.`);
  console.log(`site/downloads: ${names.length} zips in, ${old.length} older ones out. CurseForge stays at ${feed.guilded.curseforge.version} until its files are approved.`);
  if (!options.apply) { console.log("DRY RUN: nothing is changed. Add --apply."); return 0; }
  writeFileSync(path, JSON.stringify(next, null, 2) + "\n");
  for (const name of names) copyFileSync(join(dir, name), join(downloads, name));
  for (const name of old) rmSync(join(downloads, name));
  for (const [file, text] of Object.entries(tests)) writeFileSync(join(repo, file), text);
  console.log("Done. The signature no longer matches: run node scripts/release/sign-feed.mjs --apply next.");
  return 0;
}

runMain(import.meta.url, main);
