import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// The guild's enemy list in game (Modules/EnemyList.lua, ROADMAP E3): tooltip line, nearby chat line, command.
let s: LuaSession | undefined;
afterEach(() => s?.close());

function setup() {
  s = newLuaSession();
  s.run(`CLOCK = 100; INST = false; MSGS = {}; SOUNDS = 0; SETTINGS = {}; COMBAT = false; ACTIVE = true
    UNITS = { target = "Stabby-Realm" }
    function GetTime() return CLOCK end
    function IsInInstance() return INST end
    function UnitExists(u) return UNITS[u] ~= nil end
    function UnitIsPlayer() return true end
    function UnitCanAttack() return true end
    function UnitName(u) return UNITS[u] end
    function PlaySound() SOUNDS = SOUNDS + 1 end
    function InCombatLockdown() return COMBAT end
    GuildedEnemies = { updatedAt = "2027-05-02T00:00:00Z", list = { { n = "Stabby", note = "camps the flight path" }, { n = "Quiet" } } }
    NS = { util = {}, commandHandlers = {}, commandHelp = {},
      message = function(text) MSGS[#MSGS + 1] = text end,
      isSecret = function() return false end,
      moduleActive = function(key) return key == "worldpvp" and ACTIVE end,
      isGuildMember = function(n) return n == "Mate" end,
      getSettings = function() return SETTINGS end }`);
  s.load("Locale.lua");
  s.load("Modules/EnemyList.lua");
  return s;
}
const msgs = () => s!.run(`return table.concat(MSGS, "\\n")`);

describe("enemy list in game", () => {
  it("knows listed names without case or realm", () => {
    setup();
    expect(s!.run(`return tostring(NS.enemyList.isListed("stabby-OtherRealm"))`)).toBe("true");
    expect(s!.run(`return tostring(NS.enemyList.isListed("Someone"))`)).toBe("false");
    expect(s!.run(`return tostring(NS.enemyList.count())`)).toBe("2");
    expect(s!.run(`return table.concat(NS.enemyList.listedOf({ { name = "Quiet" }, { name = "Thug" } }), ",")`)).toBe("Quiet");
  });

  it("says once in ten minutes that a listed enemy is nearby, with no sound by default", () => {
    setup();
    s!.run(`fire_event("PLAYER_TARGET_CHANGED")`);
    expect(msgs()).toContain("Stabby-Realm".split("-")[0]);
    expect(msgs()).toContain("camps the flight path");
    expect(s!.run(`return tostring(SOUNDS)`)).toBe("0");
    s!.run(`CLOCK = CLOCK + 60; fire_event("PLAYER_TARGET_CHANGED")`);
    expect(s!.run(`return tostring(#MSGS)`)).toBe("1");
    s!.run(`CLOCK = CLOCK + 600; SETTINGS.enemySound = true; fire_event("NAME_PLATE_UNIT_ADDED", "target")`);
    expect(s!.run(`return tostring(#MSGS) .. "|" .. tostring(SOUNDS)`)).toBe("2|1");
  });

  it("stays quiet in an instance, with the line turned off, with the module off, and for an unlisted name", () => {
    setup();
    s!.run(`INST = true; fire_event("PLAYER_TARGET_CHANGED")`);
    s!.run(`INST = false; SETTINGS.enemyAlert = false; fire_event("PLAYER_TARGET_CHANGED")`);
    s!.run(`SETTINGS.enemyAlert = nil; ACTIVE = false; fire_event("PLAYER_TARGET_CHANGED")`);
    s!.run(`ACTIVE = true; UNITS.target = "Nobody"; fire_event("PLAYER_TARGET_CHANGED")`);
    expect(s!.run(`return tostring(#MSGS)`)).toBe("0");
  });

  it("adds a tooltip line under a listed enemy, out of combat only", () => {
    setup();
    s!.run(`LINES = {}; TIP = { GetUnit = function() return "Stabby", "target" end, AddLine = function(_, t) LINES[#LINES + 1] = t end }; GameTooltip = TIP`);
    expect(s!.run(`return tostring(NS.enemyList.decorateUnit(TIP))`)).toBe("true");
    expect(s!.run(`return LINES[1]`)).toBe("On the guild's enemy list: camps the flight path");
    s!.run(`COMBAT = true`);
    expect(s!.run(`return tostring(NS.enemyList.decorateUnit(TIP))`)).toBe("false");
  });

  it("lists the names, turns the line and the sound on and off, and copes with no list", () => {
    setup();
    s!.run(`NS.commandHandlers.enemies({})`);
    expect(msgs()).toContain("(2)");
    expect(msgs()).toContain("Quiet");
    s!.run(`NS.commandHandlers.enemies({ "sound", "on" }); NS.commandHandlers.enemies({ "alert", "off" })`);
    expect(s!.run(`return tostring(SETTINGS.enemySound) .. "|" .. tostring(SETTINGS.enemyAlert)`)).toBe("true|false");
    s!.run(`MSGS = {}; GuildedEnemies = nil; NS.commandHandlers.enemies({})`);
    expect(msgs()).toContain("is empty");
  });
});
