// The standalone Guilded addons (Guilded Dungeons 7.0, Guilded Duels 9.6) are built from Guilded's own files so there is one
// source. Each one is described by `standaloneAddon({ ... })`:
//   name     the addon folder and .toc name (addon/<name>/<name>.toc)
//   shared   files copied into addon/<name>/Shared/ byte for byte (after a one-line header): a path under addon/Guilded/, or
//            { from, to } for a file of another folder (Guilded Duels takes Guilded Dungeons' generic Shim.lua).
//            Locale.lua is the exception: its copy keeps only the translations the addon can ask for (trim-locale.mjs)
//   media    Media files copied byte for byte: { from: "Media/Dungeons", files: /\.blp$/ } copies a folder,
//            { from: "Media", files: ["DuelCard.blp"] } copies the named files
//   extra    files of the addon's own folder the zip carries besides the .toc's files (README.md, LICENSE.txt)
// sync() writes the copies, check() fails when a copy differs from its source, zip() builds dist/<name>-v<version>.zip.
// Never publishes.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync, unzipSync } from "fflate";
import luaparse from "luaparse";
import { luaStrings, trimLocale } from "./trim-locale.mjs";

export const repo = join(dirname(fileURLToPath(import.meta.url)), "..");
const guilded = join(repo, "addon", "Guilded");
const readLua = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

// Every string of Guilded's own code (not its translations), read once.
let allStrings;
const guildedStrings = () => (allStrings ??= luaStrings(readdirSync(guilded, { recursive: true })
  .filter((file) => file.endsWith(".lua") && file !== "Locale.lua").map((file) => readLua(join(guilded, file)))));

export function standaloneAddon({ name, shared, media = [], extra = ["README.md", "LICENSE.txt"], script, syncCommand }) {
  const target = join(repo, "addon", name);
  const entries = shared.map((entry) => (typeof entry === "string"
    ? { key: entry, from: join(guilded, entry), label: `addon/Guilded/${entry}`, to: entry.replace(/^Modules\//, "") }
    : { key: entry.from, from: join(repo, entry.from), label: entry.from, to: entry.to }));
  const entryOf = (entry) => (typeof entry === "string" ? entries.find((known) => known.key === entry) : entry);
  const header = (label) => `-- Copied from ${label} by ${script}. Edit the original, then run npm run ${syncCommand}.\n`;
  let ownStrings;
  /** The strings of the addon's own files and of the files copied into it, read once. */
  const addonStrings = () => (ownStrings ??= luaStrings([
    ...entries.filter((entry) => entry.key !== "Locale.lua").map((entry) => entry.from),
    ...readdirSync(target).filter((file) => file.endsWith(".lua")).map((file) => join(target, file))
  ].map(readLua)));
  const body = (known) => {
    const source = readLua(known.from);
    return known.key === "Locale.lua" ? trimLocale(source, (key) => !addonStrings().has(key) && guildedStrings().has(key)) : source;
  };
  /** The copy's expected text, for an entry or one of the `shared` strings. */
  const expectedCopy = (entry) => { const known = entryOf(entry); return header(known.label) + body(known); };
  const copyPath = (entry) => join(target, "Shared", entryOf(entry).to);

  // Media: [{ source, target, files }] with the file names resolved now (a folder lists itself).
  const mediaSets = () => media.map((set) => {
    const source = join(guilded, set.from), into = join(target, set.from);
    const files = Array.isArray(set.files) ? [...set.files].sort() : existsSync(source) ? readdirSync(source).filter((file) => set.files.test(file)).sort() : [];
    return { source, into, from: set.from, files, folder: !Array.isArray(set.files) };
  });

  function sync() {
    mkdirSync(join(target, "Shared"), { recursive: true });
    for (const entry of entries) writeFileSync(copyPath(entry), expectedCopy(entry));
    for (const set of mediaSets()) {
      if (set.folder) rmSync(set.into, { recursive: true, force: true });
      mkdirSync(set.into, { recursive: true });
      for (const file of set.files) writeFileSync(join(set.into, file), readFileSync(join(set.source, file)));
    }
  }

  function check() {
    const stale = entries.filter((entry) => !existsSync(copyPath(entry)) || readFileSync(copyPath(entry), "utf8").replace(/\r\n/g, "\n") !== expectedCopy(entry)).map((entry) => `Shared/${entry.to}`);
    for (const set of mediaSets()) {
      if (set.folder) {
        const have = existsSync(set.into) ? readdirSync(set.into).sort() : [];
        if (set.files.join() !== have.join()) { stale.push(`${set.from} (file list)`); continue; }
      }
      for (const file of set.files) {
        const copy = join(set.into, file);
        if (!existsSync(copy) || !readFileSync(join(set.source, file)).equals(readFileSync(copy))) stale.push(`${set.from}/${file}`);
      }
    }
    if (stale.length) throw new Error(`${name} copies differ from their sources: ${stale.join(", ")}. Run npm run ${syncCommand}.`);
  }

  function tocFiles() {
    const toc = readFileSync(join(target, `${name}.toc`), "utf8");
    return toc.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.endsWith(".lua") && !line.startsWith("#")).map((line) => line.replace(/\\/g, "/"));
  }

  function zip() {
    const toc = readFileSync(join(target, `${name}.toc`), "utf8");
    const version = toc.match(/^## Version:\s*(\S+)/m)?.[1];
    if (!version) throw new Error(`${name}.toc has no version.`);
    if (/## (?:RequiredDeps|Dependencies):/i.test(toc)) throw new Error(`${name} must not require Guilded.`);
    const files = {};
    for (const file of [`${name}.toc`, ...tocFiles(), ...extra]) {
      const text = readFileSync(join(target, file), "utf8");
      if (file.endsWith(".lua")) luaparse.parse(text, { luaVersion: "5.1" });
      files[`${name}/${file}`] = new TextEncoder().encode(text);
    }
    for (const set of mediaSets()) for (const file of set.files) files[`${name}/${set.from}/${file}`] = new Uint8Array(readFileSync(join(set.into, file)));
    const packed = zipSync(files, { level: 9 });
    const unpacked = unzipSync(packed);
    for (const file of tocFiles()) if (!unpacked[`${name}/${file}`]) throw new Error(`Missing ${file}`);
    mkdirSync(join(repo, "dist"), { recursive: true });
    writeFileSync(join(repo, "dist", `${name}-v${version}.zip`), packed);
    console.log(`Built and verified dist/${name}-v${version}.zip (${Object.keys(unpacked).length} files). Real-client acceptance pending.`);
  }

  /** The command line: no flag syncs, --check checks, --zip syncs, checks and zips. */
  function main(argv = process.argv) {
    if (argv.includes("--check")) { check(); console.log(`${name} copies match their sources.`); return; }
    sync();
    console.log(`Copied ${entries.length} files into addon/${name}/Shared/.`);
    if (argv.includes("--zip")) { check(); zip(); }
  }

  return { name, target, entries, SHARED: shared, expectedCopy, copyPath, mediaSets, sync, check, tocFiles, zip, main };
}

/** True when `metaUrl` is the script node was started with. */
export const isMain = (metaUrl) => Boolean(process.argv[1]) && fileURLToPath(metaUrl) === process.argv[1];
