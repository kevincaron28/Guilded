import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// 9.5.12: on 4 December 2026 the game's script-time watchdog stopped the dungeon module's event handler ("Guilded dungeon:
// Core.lua:40: script ran too long", inside playerName) while the owner killed trash in a dungeon. The handler's work must not
// grow with the number of saved runs, the bot's accepted list or the length of the run: the player's key is worked out once,
// saved-run lists ask for it once, other addons' messages leave at once, and zone changes repeat the sync pass only when the
// companion's lists changed.
const CLOCK = 1800000000;
let s: LuaSession;
afterEach(() => s?.close());

function start() {
  s = newLuaSession();
  s.run(`NS = {}; GuildedDB = nil; CLOCK = ${CLOCK}; CHAT_LOG = {}
    TIMERS = {}
    C_Timer = { After = function(_, fn) TIMERS[#TIMERS + 1] = fn end, NewTicker = function() return {} end }
    UnitName = function(unit) if unit == "player" then return "Hulke", "Hogan" end return nil end
    MOCK_UNITS = { player = { name = "Hulke" } }
    GetInstanceInfo = function() return "Gnomeregan", "party", 1, "Normal", 5, 0, false, 90 end`);
  s.load("Core.lua"); s.load("Locale.lua"); s.load("DungeonRoutes.lua"); s.load("Compat.lua"); s.load("Modules/Dungeon.lua");
  s.run(`fire_event("PLAYER_LOGIN")
    NS.compat.serverTime = function() return CLOCK end
    -- Count every time the player's key is rebuilt from the game (what the watchdog caught).
    PLAYER_KEYS = 0
    local unitKey = NS.util.unitKey
    NS.util.unitKey = function(unit) if unit == "player" then PLAYER_KEYS = PLAYER_KEYS + 1 end return unitKey(unit) end`);
}

// 300 saved runs (the cap), most of them ours and unconfirmed, and the bot's list of 820 ids, as in the owner's saved files.
function seedLongHistory() {
  s.run(`
    local runs = NS.dungeon.savedRuns()
    for i = 1, 300 do
      local id = "QG-run-" .. i
      runs[id] = { id = id, state = "COMPLETED", instanceId = 90, name = "Gnomeregan", startedAt = CLOCK - 3600 * i - 900,
        endedAt = CLOCK - 3600 * i, recorder = "Hulke Hogan", players = { ["Hulke Hogan"] = { presentSec = 900 } }, encounters = {},
        synced = (i % 3 == 0) or nil }
    end
    local accepted = {}
    for i = 1, 820 do accepted[i] = "QG-bot-" .. i end
    GuildedDungeonAccepted = accepted
    GuildedCompanion = { mode = "device" }
    NS.getDb().myCharacters = { a = { name = "Hulke Hogan" }, b = { name = "Hulke Greenleaf" }, c = { name = "Walter Sobchak" } }`);
}

describe("dungeon event handler does bounded work during a long run", () => {
  it("keeps the player's key instead of rebuilding it on every call", () => {
    start();
    expect(s.run("return NS.playerName()")).toBe("Hulke Hogan");
    s.run("PLAYER_KEYS = 0; for i = 1, 1000 do NS.playerName() end");
    expect(s.run("return tostring(PLAYER_KEYS)")).toBe("0");
    // A different character (another login in the same session of tests) is noticed at once.
    s.run(`UnitName = function(unit) if unit == "player" then return "Walter", "Sobchak" end return nil end`);
    expect(s.run("return NS.playerName()")).toBe("Walter Sobchak");
  });

  it("asks for the player's key once per saved-run list, not once per run", () => {
    start();
    seedLongHistory();
    s.run("NS.util.playerKey = nil"); // the worst case: no cache at all (an older Util.lua next to this Dungeon.lua)
    s.run("PLAYER_KEYS = 0; WAITING = #NS.dungeon.waitingRuns()");
    expect(Number(s.run("return tostring(PLAYER_KEYS)"))).toBeLessThanOrEqual(1);
    expect(s.run("return tostring(WAITING)")).toBe("200");
    s.run("PLAYER_KEYS = 0; MINE = #NS.dungeon.ownUnconfirmed()");
    expect(Number(s.run("return tostring(PLAYER_KEYS)"))).toBeLessThanOrEqual(1);
    expect(Number(s.run("return tostring(MINE)"))).toBeGreaterThan(100);
  });

  it("checks the bot's list with one lookup and still sees a changed list", () => {
    start();
    seedLongHistory();
    expect(s.run("return tostring(NS.dungeon.isDropped('QG-bot-820')) .. tostring(NS.dungeon.isDropped('QG-bot-821'))")).toBe("truefalse");
    s.run("table.insert(GuildedDungeonAccepted, 'QG-bot-821')");
    expect(s.run("return tostring(NS.dungeon.isDropped('QG-bot-821'))")).toBe("true");
    s.run("GuildedDungeonAccepted = { 'QG-run-1' }");
    expect(s.run("return tostring(NS.dungeon.isDropped('QG-bot-820')) .. tostring(NS.dungeon.isDropped('QG-run-1'))")).toBe("falsetrue");
  });

  it("handles hundreds of pulls and other addons' messages without the work growing", () => {
    start();
    seedLongHistory();
    s.run(`fire_event("PLAYER_ENTERING_WORLD")
      MARKS = 0
      local markSynced = NS.dungeon.markSynced
      NS.dungeon.markSynced = function(...) MARKS = MARKS + 1 return markSynced(...) end
      fire_event("PLAYER_REGEN_DISABLED")`);
    expect(s.run("return NS.getDb().dungeon.current and NS.getDb().dungeon.current.state or 'none'")).toBe("ACTIVE");
    s.run(`PLAYER_KEYS = 0
      for kill = 1, 500 do
        fire_event("PLAYER_REGEN_DISABLED")
        fire_event("CHAT_MSG_ADDON", "D5", "U\\tkill", "PARTY", "Donny Kerabatsos")
        fire_event("CHAT_MSG_ADDON", "Questie", "xp", "PARTY", "Donny Kerabatsos")
        fire_event("PLAYER_REGEN_ENABLED")
        fire_event("GUILD_ROSTER_UPDATE")
        if kill % 25 == 0 then fire_event("ZONE_CHANGED_NEW_AREA") end
      end`);
    // 20 zone changes with the same companion lists: no new sync pass (the one at the zone-in is enough).
    expect(s.run("return tostring(MARKS)")).toBe("0");
    // The player's key is rebuilt only where the group is read (zone changes), never per pull or per message.
    expect(Number(s.run("return tostring(PLAYER_KEYS)"))).toBeLessThanOrEqual(20);
    expect(s.run("return NS.getDb().dungeon.current.state")).toBe("ACTIVE");
    // A new list from the companion, or ten minutes later, runs the pass again.
    s.run(`GuildedDungeonAccepted = { "QG-run-1" }; fire_event("ZONE_CHANGED_NEW_AREA")`);
    expect(s.run("return tostring(MARKS) .. tostring(NS.dungeon.savedRuns()['QG-run-1'].synced)")).toBe("1true");
    s.run(`fire_event("ZONE_CHANGED_NEW_AREA"); CLOCK = CLOCK + 601; fire_event("ZONE_CHANGED_NEW_AREA")`);
    expect(s.run("return tostring(MARKS)")).toBe("2");
  });

  it("records a slow dungeon event in /guilded diag with its name", () => {
    start();
    s.run(`TICKS = 0; debugprofilestop = function() TICKS = TICKS + 60 return TICKS end
      fire_event("PLAYER_REGEN_ENABLED")`);
    const detail = s.run(`
      for _, entry in ipairs(NS.getDb().diagnostics or {}) do
        if entry.kind == "SLOW" and string.find(entry.detail, "^dungeon ") then return entry.detail end
      end
      return "none"`);
    expect(detail).toBe("dungeon PLAYER_REGEN_ENABLED took 60 ms");
  });
});
