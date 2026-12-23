import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// Mists of Pandaria Classic (5.5.4, interface 50504) runs Guilded in game only: the companion skips its folders and
// the bot refuses its uploads (docs/plans/OTHER_WOW_VERSIONS.md). Level cap 90; rules as before 7 November 2026.
let s: LuaSession | undefined;
afterEach(() => { s?.close(); s = undefined; });

function mists() {
  s = newLuaSession();
  s.run(`GuildedDB = nil; NS = {}; MOCK_UNITS = { player = { name = "Kev", buffs = {} } }
    function GetBuildInfo() return "5.5.4", "71317", "Dec 4 2026", 50504 end
    function GetRealmName() return "Galakras" end
    function GetNormalizedRealmName() return "Galakras" end
    function GetGuildInfo() return "Alpha", "Officer", 1 end`);
  s.load("Core.lua"); s.load("Compat.lua");
  s.run(`fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD"); fire_event("GUILD_ROSTER_UPDATE")`);
  return s;
}

describe("Mists Classic (interface 50504)", () => {
  it("is Mists Classic, not Forever, and keeps its guild data under its own edition", () => {
    const lua = mists();
    expect(lua.run("return NS.util.gameEdition()")).toBe("classic-mists");
    expect(lua.run("return tostring(NS.util.isForever())")).toBe("false");
    expect(lua.run("return GuildedDB.guildKey")).toMatch(/^Alpha-/);
    expect(lua.run("return GuildedDB.guildEdition")).toBe("classic-mists");
  });

  it("checks the back and shoulder enchants and the back and both rings", () => {
    const lua = mists();
    expect(lua.run(`local names = {}; for _, slot in ipairs(NS.gearSlots) do names[#names + 1] = slot[2] end; return table.concat(names, ",")`)).toMatch(/Back.*Finger0.*Finger1/);
    expect(lua.run(`return tostring(NS.enchantableSlots.Back and NS.enchantableSlots.Shoulder and not NS.enchantableSlots.Head)`)).toBe("true");
  });

  it("ships a group-wide Mists raid buff catalog", () => {
    s = newLuaSession();
    s.run(`NS = {}; function GetBuildInfo() return "5.5.4", "71317", "Dec 4 2026", 50504 end`);
    s.load("Modules/RaidBuffCatalog.lua");
    expect(s.run(`local c = NS.raidBuffCatalogs["classic-mists"]; local ok = #c.buffs == 6; for _, b in ipairs(c.buffs) do if b.scope ~= "group" then ok = false end end; return tostring(ok)`)).toBe("true");
  });
});
