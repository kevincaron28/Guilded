// Guilded preview stills, step 1: runs the whole addon (Guilded.toc order) under fengari against frames that measure
// (frames.lua), with a made-up guild (scenes/world.lua), plays scenes, and writes what is on screen as JSON for render.py.
// Usage: node scripts/guilded-preview/dump.mjs <out-dir> [--lang en|fr|de|es] [--member] [--api 16001] [--empty] [--scale 0.6 to 1.5] [--wider 1.11] [--resize] [scene ...]
//   --resize: the window is built at 100% and gets its size while it is open, as with its - and + buttons.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fengari from "fengari";
import { rosterLua, worldLua } from "./world.mjs";

const { lua, lauxlib, lualib, to_luastring, to_jsstring } = fengari;
const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const addon = process.env.GUILDED_ADDON_DIR || join(repo, "addon", "Guilded");
const argv = process.argv.slice(2);
const flag = (name, value) => { const i = argv.indexOf(name); if (i < 0) return value ? undefined : false; return argv.splice(i, value ? 2 : 1)[value ? 1 : 0]; };
const lang = flag("--lang", true) ?? "en";
const member = Boolean(flag("--member"));
const empty = Boolean(flag("--empty"));
const scale = Number(flag("--scale", true) ?? 1);
const wider = Number(flag("--wider", true) ?? 1);
const resize = Boolean(flag("--resize"));
const api = Number(flag("--api", true) ?? 16001);
const [outDir, ...only] = argv;
if (!outDir) throw new Error("Usage: node scripts/guilded-preview/dump.mjs <out-dir> [--lang fr] [--member] [--empty] [scene ...]");
mkdirSync(outDir, { recursive: true });

const prelude = readFileSync(join(repo, "tests", "lua", "harness.ts"), "utf8").match(/const PRELUDE = String\.raw`([\s\S]*?)`;/)?.[1];
if (!prelude) throw new Error("Could not read the test harness.");
const L = lauxlib.luaL_newstate();
lualib.luaL_openlibs(L);
function exec(code, label) {
  const bytes = to_luastring(code);
  if (lauxlib.luaL_loadbuffer(L, bytes, bytes.length, to_luastring(`=${label}`)) !== lua.LUA_OK || lua.lua_pcall(L, 0, 1, 0) !== lua.LUA_OK) {
    const message = to_jsstring(lua.lua_tostring(L, -1));
    lua.lua_pop(L, 1);
    throw new Error(`${label}: ${message}`);
  }
  const value = lua.lua_isstring(L, -1) ? to_jsstring(lua.lua_tostring(L, -1)) : "";
  lua.lua_pop(L, 1);
  return value;
}
const widths = JSON.parse(readFileSync(join(here, "font-widths.json"), "utf8"));
const locale = { en: "enUS", fr: "frFR", de: "deDE", es: "esES" }[lang] ?? "enUS";
exec(prelude, "prelude");
exec(`FONT_WIDTHS = { ${Object.entries(widths).map(([c, w]) => `[${JSON.stringify(c)}] = ${w}`).join(", ")} }`, "widths");
exec(readFileSync(join(here, "frames.lua"), "utf8"), "frames.lua");
exec(`SCALE = ${resize ? 1 : scale}; TEXT_WIDER = ${resize ? 1 : wider}; MEMBER = ${member}; EMPTY = ${empty}; API = ${api}; function GetLocale() return "${locale}" end; NS = {}`, "options");
exec(rosterLua, "roster");
exec(readFileSync(join(here, "scenes", "world.lua"), "utf8"), "world.lua");
for (const file of readFileSync(join(addon, "Guilded.toc"), "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l.endsWith(".lua")).map((l) => l.replace(/\\/g, "/"))) {
  // The companion writes Standings.lua: the made-up guild takes its place.
  if (file === "Standings.lua" && !empty) { exec(worldLua(), "standings"); continue; }
  lua.lua_pushstring(L, to_luastring(readFileSync(join(addon, file), "utf8")));
  lua.lua_setglobal(L, to_luastring("__SRC"));
  exec(`loadaddon("${file}", __SRC, NS)`, file);
}
exec(readFileSync(join(here, "scenes", "scenes.lua"), "utf8"), "scenes.lua");
exec("START()", "start");
if (resize) exec(`TEXT_WIDER = ${wider}; NS.commandHandlers["menu"]({ "scale", "${scale}" })`, "resize");
const names = exec("return SCENE_NAMES()", "names").split(",");
for (const scene of names) {
  if (only.length && !only.some((o) => scene === o || (o.endsWith("*") && scene.startsWith(o.slice(0, -1))))) continue;
  try {
    exec(`RUN_SCENE("${scene}")`, scene);
    writeFileSync(join(outDir, `${scene}.json`), exec("return DUMP()", "dump"));
  } catch (error) { console.error(`${scene}: ${error.message}`); }
}
const errors = exec("return ERRORS and table.concat(ERRORS, '\\n') or ''", "errors");
if (errors) console.error(errors);
