// GoldCandle preview stills, step 1: runs the real addon files (in GoldCandle.toc order) under fengari against
// recording frames (frames.lua) and the auction house mocks of tests/lua/goldcandle.test.ts, plays one scene
// (scenes/<name>.lua), and writes every frame, texture and text to a JSON file for render.py to draw.
// Usage: node scripts/goldcandle-preview/dump.mjs <scene> <out.json> [--backdrop]
// --backdrop: leaves out a scene's stand-in game window, for render.py --backdrop screenshot.png.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fengari from "fengari";

const { lua, lauxlib, lualib, to_luastring, to_jsstring } = fengari;
const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..");
const addon = join(repo, "addon", "GoldCandle");
const [scene, out] = process.argv.slice(2);
if (!scene || !out) throw new Error("Usage: node scripts/goldcandle-preview/dump.mjs <scene> <out.json>");

// The harness's small WoW (5.1 globals, units, timers), then the test file's auction house, bags and items.
const harness = readFileSync(join(repo, "tests", "lua", "harness.ts"), "utf8");
const prelude = harness.match(/const PRELUDE = String\.raw`([\s\S]*?)`;/)?.[1];
const tests = readFileSync(join(repo, "tests", "lua", "goldcandle.test.ts"), "utf8");
const mocks = tests.match(/const MOCKS = String\.raw`([\s\S]*?)`;/)?.[1];
if (!prelude || !mocks) throw new Error("Could not read the test harness or the GoldCandle mocks.");
const files = readFileSync(join(addon, "GoldCandle.toc"), "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l.endsWith(".lua")).map((l) => l.replace(/\\/g, "/"));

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
exec(prelude, "prelude");
exec(readFileSync(join(here, "frames.lua"), "utf8"), "frames.lua");
exec(`NS = {}; GoldCandleDB = nil; ${mocks}`, "mocks");
exec(readFileSync(join(here, "scenes", "world.lua"), "utf8"), "world.lua");
for (const file of files) {
  lua.lua_pushstring(L, to_luastring(readFileSync(join(addon, file), "utf8")));
  lua.lua_setglobal(L, to_luastring("__SRC"));
  exec(`loadaddon("GoldCandle", __SRC, NS)`, file);
}
exec(`fire_event("ADDON_LOADED", "GoldCandle"); fire_event("PLAYER_LOGIN"); NS.runTimers()`, "login");
lua.lua_pushstring(L, to_luastring(readFileSync(join(here, "scenes", "setup_post.lua"), "utf8")));
lua.lua_setglobal(L, to_luastring("SETUP_SRC"));
exec(`function dofile_setup() assert(load(SETUP_SRC, "=setup_post.lua"))() end`, "setup");
lua.lua_pushstring(L, to_luastring(readFileSync(join(here, "scenes", "setup_lists.lua"), "utf8")));
lua.lua_setglobal(L, to_luastring("LISTS_SRC"));
exec(`function dofile_lists() assert(load(LISTS_SRC, "=setup_lists.lua"))() end`, "setup");
exec(`BACKDROP = ${process.argv.includes("--backdrop")}`, "options");
exec(readFileSync(join(here, "scenes", `${scene}.lua`), "utf8"), `${scene}.lua`);
writeFileSync(out, exec("return DUMP()", "dump"));
console.log(`Wrote ${out}`);
