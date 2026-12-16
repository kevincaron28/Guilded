import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// Hardcore death cards in game (Modules/Hardcore.lua, 10.1): own Hardcore characters only, the death with its recap, /played, the off switch.
let s: LuaSession | undefined;
afterEach(() => s?.close());

function setup(hardcore = "true") {
  s = newLuaSession();
  s.run(`NOW = 1800000000; MSGS = {}; DB = {}; ACTIVE = true; HC = ${hardcore}; LEVEL = 23; GHOST = false; ZONE = "Westfall"
    function GetServerTime() return NOW end
    function UnitName() return "Grimbo" end
    function GetRealmName() return "Doomhowl" end
    function UnitClass() return "Warrior", "WARRIOR" end
    function UnitLevel() return LEVEL end
    function UnitIsDeadOrGhost() return GHOST end
    function GetRealZoneText() return ZONE end
    TIMERS = {}; C_Timer = { After = function(_, fn) TIMERS[#TIMERS + 1] = fn end }
    function run_timers() local list = TIMERS; TIMERS = {}; for _, fn in ipairs(list) do fn() end end
    C_GameRules = { IsHardcoreActive = function() return HC end }
    RECAP = { link = "|Hdeath:7|h[Death]|h", events = { { sourceName = "Defias Pillager", sourceGUID = "Creature-0-1", timestamp = NOW } } }
    C_DeathRecap = { GetRecapLink = function() return RECAP.link end, GetRecapEvents = function() return RECAP.events end }
    NS = { util = { gameEdition = function() return "forever" end }, commandHandlers = {}, commandHelp = {},
      message = function(text) MSGS[#MSGS + 1] = text end,
      isSecret = function() return false end,
      moduleActive = function(key) return key == "hardcore" and ACTIVE end,
      getDb = function() return DB end }`);
  s.load("Locale.lua");
  s.load("Modules/Hardcore.lua");
  return s;
}
const get = (expr: string) => s!.run(`return tostring(${expr})`);

describe("Hardcore death cards in game", () => {
  it("records a Hardcore character at login, its /played, and its death with level, zone and killer", () => {
    setup();
    s!.run(`fire_event("PLAYER_LOGIN")`);
    expect(get(`DB.hardcore.chars["Grimbo-Doomhowl"].class`)).toBe("WARRIOR");
    expect(get(`DB.hardcore.chars["Grimbo-Doomhowl"].first`)).toBe("1800000000");
    s!.run(`fire_event("TIME_PLAYED_MSG", 90000, 3000)`);
    expect(get(`DB.hardcore.chars["Grimbo-Doomhowl"].played`)).toBe("90000");
    s!.run(`NOW = NOW + 60; fire_event("PLAYER_DEAD"); run_timers()`);
    const c = `DB.hardcore.chars["Grimbo-Doomhowl"]`;
    expect(get(`${c}.died`)).toBe("1800000060");
    expect(get(`${c}.dlevel`)).toBe("23");
    expect(get(`${c}.zone`)).toBe("Westfall");
    expect(get(`${c}.killer`)).toBe("Defias Pillager");
    // Only once, and a dead character's level and time played no longer change.
    s!.run(`NOW = NOW + 60; LEVEL = 24; fire_event("PLAYER_DEAD"); fire_event("TIME_PLAYED_MSG", 99999, 1)`);
    expect(get(`${c}.died`)).toBe("1800000060");
    expect(get(`${c}.played`)).toBe("90000");
  });

  it("drops a player killer's realm and never names a hidden caster", () => {
    setup();
    s!.run(`fire_event("PLAYER_LOGIN"); RECAP.events[1] = { sourceName = "Stabby-Skull Rock", sourceGUID = "Player-1-2", timestamp = NOW }`);
    expect(get(`NS.hardcore.recapKiller()`)).toBe("Stabby");
    s!.run(`RECAP.link = "|Hdeath:8|h[Death]|h"; RECAP.events[1] = { sourceName = "Rogue", hideCaster = true, timestamp = NOW }`);
    expect(get(`NS.hardcore.recapKiller()`)).toBe("nil");
  });

  it("finds a death at login only for a character it saw alive before", () => {
    setup();
    s!.run(`GHOST = true; fire_event("PLAYER_LOGIN")`);
    expect(get(`DB.hardcore.chars["Grimbo-Doomhowl"].died`)).toBe("nil");
    s!.run(`NOW = NOW + 100; fire_event("PLAYER_LOGIN")`);
    expect(get(`DB.hardcore.chars["Grimbo-Doomhowl"].died`)).toBe("1800000100");
    expect(get(`DB.hardcore.chars["Grimbo-Doomhowl"].late`)).toBe("true");
  });

  it("records nothing off a Hardcore realm, with the module off, or after /guilded hardcore off", () => {
    setup("false");
    s!.run(`fire_event("PLAYER_LOGIN"); fire_event("PLAYER_DEAD")`);
    expect(get(`DB.hardcore and next(DB.hardcore.chars)`)).toBe("nil");
    setup("nil");
    s!.run(`fire_event("PLAYER_LOGIN")`);
    expect(get(`DB.hardcore and next(DB.hardcore.chars)`)).toBe("nil");
    setup();
    s!.run(`ACTIVE = false; fire_event("PLAYER_LOGIN")`);
    expect(get(`DB.hardcore and next(DB.hardcore.chars)`)).toBe("nil");
    s!.run(`ACTIVE = true; NS.commandHandlers.hardcore({ "off" }); fire_event("PLAYER_LOGIN")`);
    expect(get(`DB.hardcore.off`)).toBe("true");
    expect(get(`next(DB.hardcore.chars)`)).toBe("nil");
    expect(s!.run(`return MSGS[1]`)).toBe("Hardcore death cards for your characters: off.");
    s!.run(`NS.commandHandlers.hardcore({ "on" })`);
    expect(get(`DB.hardcore.off`)).toBe("nil");
    expect(get(`DB.hardcore.chars["Grimbo-Doomhowl"].level`)).toBe("23");
  });
});
