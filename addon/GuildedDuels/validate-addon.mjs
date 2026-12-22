/* eslint-disable no-control-regex */
// Static checks for Guilded Duels (docs/plans/GUILDED_DUELS_ADDON.md). Run on its own or from addon/Guilded/validate-addon.mjs.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { validateCombatLog } from "../../scripts/validate-combat-log.mjs";
import { validateMixinHooks } from "../../scripts/validate-mixin-hooks.mjs";
import { check as copiesMatch, tocFiles } from "../../scripts/build-duels-addon.mjs";

const root = fileURLToPath(new URL(".", import.meta.url));
const toc = readFileSync(join(root, "GuildedDuels.toc"), "utf8");
// WoW Forever only (docs/plans/FOREVER_ONLY_REMOVAL.md): 1.60.1 is 16001, 1.60.2 (PTR, Dec 2026) is 16002;
// Classic Era 1.15.9 is 11509, TBC Anniversary 2.5.6 is 20506 and Mists Classic 5.5.4 is 50504, Retail 12.1.7 is 120107 and 12.2.0 (PTR) is 120200 (in game only,
// docs/plans/OTHER_WOW_VERSIONS.md).
const interfaceLine = (/^## Interface:\s*(.+)$/m.exec(toc)?.[1] ?? "").trim();
if (interfaceLine !== "16001, 16002, 11509, 20506, 50504, 120107, 120200") throw new Error(`GuildedDuels.toc must list WoW Forever's interfaces 16001, 16002 Classic Era's 11509, TBC Anniversary's 20506 Mists Classic's 50504 and Retail's 120107, 120200, not "${interfaceLine}"`);
if (!toc.includes("## SavedVariables: GuildedDuelsDB")) throw new Error("GuildedDuels.toc is missing SavedVariables metadata");
if (/## (?:RequiredDeps|Dependencies):/i.test(toc)) throw new Error("GuildedDuels must work without Guilded (no required dependency)");
if (!/## OptionalDeps: Guilded, GuildedDungeons/.test(toc)) throw new Error("GuildedDuels must load after Guilded and Guilded Dungeons (OptionalDeps) so it can stay quiet");
// One source: the shared files are exact copies of Guilded's (and of Guilded Dungeons' shim).
copiesMatch();

const files = tocFiles();
if (files[0] !== "Shared/Shim.lua" || files.at(-1) !== "Main.lua") throw new Error("GuildedDuels.toc must load Shared/Shim.lua first and Main.lua last");
for (const entry of readdirSync(root, { recursive: true })) {
  const file = String(entry).replaceAll("\\", "/");
  if (!/\.(lua|toc|md)$/.test(file)) continue;
  const text = readFileSync(join(root, file), "utf8");
  if (file.endsWith(".toc") ? text.charCodeAt(0) === 0xFEFF : /[^\x00-\x7F]/.test(text)) throw new Error(`Non-ASCII content in GuildedDuels/${file}`);
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(text)) throw new Error(`Control characters in GuildedDuels/${file}`);
  if (file.endsWith(".lua") && !files.includes(file)) throw new Error(`GuildedDuels/${file} is not listed in GuildedDuels.toc`);
}
let luaparse = null;
try { luaparse = (await import("luaparse")).default; } catch { console.warn("luaparse not installed; skipping the GuildedDuels syntax check."); }
for (const file of files) {
  const source = readFileSync(join(root, file), "utf8");
  validateCombatLog(source.replaceAll("\r\n", "\n"));
  validateMixinHooks(source, `GuildedDuels/${file}`);
  if (file !== "Shared/Util.lua" && /SendAddonMessage\(/.test(source)) throw new Error(`GuildedDuels/${file} calls SendAddonMessage directly; use ns.comm.send`);
  // Its own data only: never write Guilded's or Guilded Dungeons' SavedVariables.
  if (file === "Main.lua" && /Guilded(?:Dungeons)?DB\b/.test(source)) throw new Error(`GuildedDuels/${file} touches another addon's saved table`);
  if (luaparse) {
    try { luaparse.parse(source, { luaVersion: "5.1" }); } catch (error) { throw new Error(`GuildedDuels/${file}: Lua syntax error: ${error.message}`, { cause: error }); }
  }
}
console.log("Guilded Duels addon static validation passed.");
