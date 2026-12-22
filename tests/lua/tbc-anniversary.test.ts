import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// TBC Anniversary (2.5.6, interface 20506) runs Guilded in game only: the companion skips its folders and the bot
// refuses its uploads (docs/plans/OTHER_WOW_VERSIONS.md). Level cap 70; rules as before 7 November 2026.
let s: LuaSession | undefined;
afterEach(() => { s?.close(); s = undefined; });

function tbc() {
  s = newLuaSession();
  s.run(`GuildedDB = nil; NS = {}; MOCK_UNITS = { player = { name = "Kev", buffs = {} } }
    function GetBuildInfo() return "2.5.6", "71321", "Dec 4 2026", 20506 end
    function GetRealmName() return "Nightslayer" end
    function GetNormalizedRealmName() return "Nightslayer" end
    function GetGuildInfo() return "Alpha", "Officer", 1 end`);
  s.load("Core.lua"); s.load("Compat.lua");
  s.run(`fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD"); fire_event("GUILD_ROSTER_UPDATE")`);
  return s;
}

describe("TBC Anniversary (interface 20506)", () => {
  it("is TBC Anniversary, not Forever, and keeps its guild data under its own edition", () => {
    const lua = tbc();
    expect(lua.run("return NS.util.gameEdition()")).toBe("classic-tbc");
    expect(lua.run("return tostring(NS.util.isForever())")).toBe("false");
    expect(lua.run("return GuildedDB.guildKey")).toMatch(/^Alpha-/);
    expect(lua.run("return GuildedDB.guildEdition")).toBe("classic-tbc");
  });

  it("checks the back, head and shoulder enchants and the back and both rings", () => {
    const lua = tbc();
    expect(lua.run(`local names = {}; for _, slot in ipairs(NS.gearSlots) do names[#names + 1] = slot[2] end; return table.concat(names, ",")`)).toMatch(/Back.*Finger0.*Finger1/);
    expect(lua.run(`return tostring(NS.enchantableSlots.Back and NS.enchantableSlots.Head and NS.enchantableSlots.Shoulder)`)).toBe("true");
  });

  it("ships a TBC raid buff catalog without the Classic world buffs", () => {
    s = newLuaSession();
    s.run(`NS = {}; function GetBuildInfo() return "2.5.6", "71321", "Dec 4 2026", 20506 end`);
    s.load("Modules/RaidBuffCatalog.lua");
    expect(s.run(`local c = NS.raidBuffCatalogs["classic-tbc"]; local world = 0; for _, b in ipairs(c.buffs) do if b.scope == "world" then world = world + 1 end end; return #c.buffs > 0 and world == 0 and "ok" or "bad"`)).toBe("ok");
  });
});
