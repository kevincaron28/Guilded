/* eslint-disable no-control-regex */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { zipSync, unzipSync } from "fflate";
import luaparse from "luaparse";
const root = "addon/GoldCandle";
// GoldCandle was Guilded Market up to 0.1.0: the small GuildedMarket folder ships beside it so the old saved data
// (GuildedMarket.lua) still loads and GoldCandle can take it over.
const shim = "addon/GuildedMarket";
const toc = readFileSync(`${root}/GoldCandle.toc`, "utf8");
const version = toc.match(/^## Version:\s*(\S+)/m)?.[1];
if (!version || /## (?:RequiredDeps|Dependencies):/i.test(toc)) throw new Error("Market must have a version and no required addon dependency.");
// The game takes Data\Recipes.lua; the zip and this disk take Data/Recipes.lua.
const luaFiles = toc.split(/\r?\n/).map(s => s.trim()).filter(s => s.endsWith(".lua")).map(s => s.replace(/\\/g, "/"));
const files = {};
for (const file of ["GoldCandle.toc", ...luaFiles, "Bindings.xml", "README.md", "LICENSE.txt"]) {
  const source = readFileSync(`${root}/${file}`, "utf8");
  // The game shows raw bytes as garbage: Lua and Markdown stay ASCII (accents as \195\169-style escapes).
  if (!file.endsWith(".toc") && /[^\x09\x0A\x0D\x20-\x7E]/.test(source)) throw new Error(`Non-ASCII or control characters in ${file}`);
  if (file.endsWith(".lua")) luaparse.parse(source, { luaVersion: "5.1" });
  files[`GoldCandle/${file}`] = new TextEncoder().encode(source);
}
files["GoldCandle/Media/Logo.tga"] = new Uint8Array(readFileSync(`${root}/Media/Logo.tga`));
files["GoldCandle/Media/Chime.ogg"] = new Uint8Array(readFileSync(`${root}/Media/Chime.ogg`));
const shimToc = readFileSync(`${shim}/GuildedMarket.toc`, "utf8");
if (!/^## SavedVariables: GuildedMarketDB\s*$/m.test(shimToc) || shimToc.match(/^## Version:\s*(\S+)/m)?.[1] !== version) throw new Error("The GuildedMarket folder must load GuildedMarketDB and carry GoldCandle's version.");
// A folder that lacks one of GoldCandle's game versions is out of date there: WoW skips it, and the old data with it.
const interfaceOf = (text) => text.match(/^## Interface:\s*(.+?)\s*$/m)?.[1];
if (!interfaceOf(toc) || interfaceOf(shimToc) !== interfaceOf(toc)) throw new Error(`The GuildedMarket folder must list GoldCandle's game versions (${interfaceOf(toc)}), not ${interfaceOf(shimToc)}.`);
if (!/^## OptionalDeps:.*\bGuildedMarket\b/m.test(toc)) throw new Error("GoldCandle must load after GuildedMarket to take its data over.");
files["GuildedMarket/GuildedMarket.toc"] = new TextEncoder().encode(shimToc);
files["GuildedMarket/Moved.lua"] = new TextEncoder().encode(readFileSync(`${shim}/Moved.lua`, "utf8"));
const zip = zipSync(files, { level: 9 });
const unpacked = unzipSync(zip);
for (const file of luaFiles) if (!unpacked[`GoldCandle/${file}`]) throw new Error(`Missing ${file}`);
const alpha = process.argv.includes("--alpha");
const directory = alpha ? "dist/goldcandle" : "dist/preview";
mkdirSync(directory, { recursive: true });
const target = `${directory}/GoldCandle-v${version}-${alpha ? "alpha" : "preview"}.zip`;
writeFileSync(target, zip);
console.log(`Built and verified ${target}. Real-client acceptance pending.`);
