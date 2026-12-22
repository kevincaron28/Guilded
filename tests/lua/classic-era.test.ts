import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// Classic Era and its Hardcore realms (1.15.9, interface 11509) run Guilded in game only: the companion skips their
// folders and the bot refuses their uploads (docs/plans/OTHER_WOW_VERSIONS.md). Blizzard keys characters by name AND realm there.
let s: LuaSession | undefined;
afterEach(() => { s?.close(); s = undefined; });

function era(extra = "") {
  s = newLuaSession();
  s.run(`GuildedDB = nil; NS = {}; MOCK_UNITS = { player = { name = "Kev", buffs = {} } }
    function GetBuildInfo() return "1.15.9", "71313", "Dec 4 2026", 11509 end
    function GetRealmName() return "Doomhowl" end
    function GetNormalizedRealmName() return "Doomhowl" end
    function GetGuildInfo() return "Alpha", "Officer", 1 end
    ${extra}`);
  s.load("Core.lua"); s.load("Compat.lua");
  s.run(`fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD"); fire_event("GUILD_ROSTER_UPDATE")`);
  return s;
}

describe("Classic Era (interface 11509)", () => {
  it("is Classic Era, not Forever, and keeps its guild data under its own edition", () => {
    const lua = era();
    expect(lua.run("return NS.util.gameEdition()")).toBe("classic-era");
    expect(lua.run("return tostring(NS.util.isForever())")).toBe("false");
    expect(lua.run("return GuildedDB.guildKey")).toMatch(/^Alpha-/);
    expect(lua.run("return GuildedDB.guildEdition")).toBe("classic-era");
  });

  it("checks the back and both rings for raid readiness, as before 7 November", () => {
    const lua = era();
    expect(lua.run(`local names = {}; for _, slot in ipairs(NS.gearSlots) do names[#names + 1] = slot[2] end; return table.concat(names, ",")`)).toMatch(/Back.*Finger0.*Finger1/);
  });

  it("ends a Scarlet Monastery wing on its own last boss", () => {
    const lua = era();
    expect(lua.run(`return tostring(NS.compat.isDungeonFinalBoss(189, 0, "Herod", 1))`)).toBe("true");
  });
});

describe("Classic Era raid buffs", () => {
  it("ships a raid buff catalog for Classic Era", () => {
    s = newLuaSession();
    s.run(`NS = {}; function GetBuildInfo() return "1.15.9", "71313", "Dec 4 2026", 11509 end`);
    s.load("Modules/RaidBuffCatalog.lua");
    expect(s.run(`return tostring(NS.raidBuffCatalogs["classic-era"] ~= nil and #NS.raidBuffCatalogs["classic-era"].buffs > 0)`)).toBe("true");
    expect(s.run(`return tostring(NS.raidBuffCatalogs.forever ~= nil)`)).toBe("true");
  });
});
