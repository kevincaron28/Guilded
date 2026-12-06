/* eslint-disable no-control-regex */
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { zipSync, unzipSync } from "fflate";
import luaparse from "luaparse";
const root = "addon/GuildedMarket";
const toc = readFileSync(`${root}/GuildedMarket.toc`, "utf8");
const version = toc.match(/^## Version:\s*(\S+)/m)?.[1];
if (!version || /## (?:RequiredDeps|Dependencies):/i.test(toc)) throw new Error("Market must have a version and no required addon dependency.");
const luaFiles = toc.split(/\r?\n/).map(s => s.trim()).filter(s => s.endsWith(".lua"));
const files = {};
for (const file of ["GuildedMarket.toc", ...luaFiles, "Bindings.xml", "README.md", "LICENSE.txt"]) {
  const source = readFileSync(`${root}/${file}`, "utf8");
  // The game shows raw bytes as garbage: Lua and Markdown stay ASCII (accents as \195\169-style escapes).
  if (!file.endsWith(".toc") && /[^\x09\x0A\x0D\x20-\x7E]/.test(source)) throw new Error(`Non-ASCII or control characters in ${file}`);
  if (file.endsWith(".lua")) luaparse.parse(source, { luaVersion: "5.1" });
  files[`GuildedMarket/${file}`] = new TextEncoder().encode(source);
}
files["GuildedMarket/Media/Logo.tga"] = new Uint8Array(readFileSync(`${root}/Media/Logo.tga`));
const zip = zipSync(files, { level: 9 });
const unpacked = unzipSync(zip);
for (const file of luaFiles) if (!unpacked[`GuildedMarket/${file}`]) throw new Error(`Missing ${file}`);
const alpha = process.argv.includes("--alpha");
const directory = alpha ? "dist/guilded-market" : "dist/preview";
mkdirSync(directory, { recursive: true });
const target = `${directory}/GuildedMarket-v${version}-${alpha ? "alpha" : "preview"}.zip`;
writeFileSync(target, zip);
console.log(`Built and verified ${target}. Real-client acceptance pending.`);
