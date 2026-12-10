import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// Raid progress (Modules/RaidProgress.lua): boss kills inside raid instances.
let s: LuaSession | undefined;
afterEach(() => s?.close());

function setup() {
  s = newLuaSession();
  s.run(`EPOCH = 1800000000; DB = {}; MSGS = {}
    function GetServerTime() return EPOCH end
    INSTANCE = { id = 9001, name = "Test Raid", type = "raid", difficultyId = 14, difficultyName = "Normal" }
    MEMBERS = {}
    for i = 1, 10 do MEMBERS[i] = { name = "Guildy" .. i, inGuild = true } end
    for i = 11, 12 do MEMBERS[i] = { name = "Pug" .. i, inGuild = false } end
    NS = { util = {}, commandHandlers = {}, commandHelp = {},
      message = function(text) MSGS[#MSGS + 1] = text end,
      isSecret = function(v) return v == "SECRET" end,
      playerName = function() return "Guildy1" end,
      getDb = function() return DB end,
      compat = { instance = function() return INSTANCE end, groupMembers = function() return MEMBERS end,
        registerEvent = function(frame, event) frame:RegisterEvent(event); return true end } }`);
  s.load("Locale.lua");
  s.load("Modules/RaidProgress.lua");
  return s;
}

describe("raid progress", () => {
  it("records a successful raid boss kill with the guild's part of the group and the pull time", () => {
    setup();
    s!.run(`fire_event("ENCOUNTER_START", 1234, "Boss One", 14, 12); EPOCH = EPOCH + 300
      fire_event("ENCOUNTER_END", 1234, "Boss One", 14, 12, 1)`);
    expect(s!.run(`local r = NS.raidProgress.list()[1]; return r.instance .. "|" .. r.boss .. "|" .. r.groupSize .. "|" .. r.guildCount .. "|" .. r.durationSec .. "|" .. tostring(r.first) .. "|" .. #r.guildNames`))
      .toBe("Test Raid|Boss One|12|10|300|true|10");
  });
  it("records the raid's class and role counts with the kill, and none when the game reports neither", () => {
    setup();
    s!.run(`MEMBERS[1].class = "WARRIOR"; MEMBERS[1].role = "TANK"; MEMBERS[2].class = "PRIEST"; MEMBERS[2].role = "HEALER"
      MEMBERS[3].class = "MAGE"; MEMBERS[3].role = "DPS"; MEMBERS[4].class = "MAGE"; MEMBERS[11].class = "ROGUE"; MEMBERS[12].class = "SECRET"; MEMBERS[12].role = "NOPE"
      fire_event("ENCOUNTER_END", 1234, "Boss One", 14, 12, 1)`);
    expect(s!.run(`local c = NS.raidProgress.list()[1].comp; return c.classes.WARRIOR .. c.classes.PRIEST .. c.classes.MAGE .. c.classes.ROGUE .. "|" .. tostring(c.classes.SECRET) .. "|" .. c.roles.TANK .. c.roles.HEALER .. c.roles.DPS .. "|" .. tostring(c.roles.NOPE)`))
      .toBe("1121|nil|111|nil");
    s!.run(`for i = 1, 12 do MEMBERS[i].class = nil; MEMBERS[i].role = nil end; EPOCH = EPOCH + 700; fire_event("ENCOUNTER_END", 99, "Boss Two", 14, 12, 1)`);
    expect(s!.run(`return tostring(NS.raidProgress.list()[1].comp)`)).toBe("nil");
  });
  it("fills a missing boss or raid name from the known Forever raids, and keeps the game's own names", () => {
    setup();
    s!.run(`INSTANCE = { id = 3052, name = "", type = "raid", difficultyId = 3 }; fire_event("BOSS_KILL", 3490)`);
    expect(s!.run(`local r = NS.raidProgress.list()[1]; return r.instance .. "|" .. r.boss`)).toBe("Barrow Deeps|Sonya Darkhallow");
    s!.run(`EPOCH = EPOCH + 700; INSTANCE.name = "Profondeurs"; fire_event("ENCOUNTER_END", 3491, "Hurlefroid", 3, 10, 1)`);
    expect(s!.run(`local r = NS.raidProgress.list()[1]; return r.instance .. "|" .. r.boss`)).toBe("Profondeurs|Hurlefroid");
    expect(s!.run(`return tostring(NS.raidProgress.KNOWN[2981])`)).toBe("nil");
  });
  it("ignores wipes, dungeons, secret values and the duplicate BOSS_KILL of the same kill", () => {
    setup();
    s!.run(`fire_event("ENCOUNTER_END", 1, "Wipe", 14, 12, 0)`);
    s!.run(`INSTANCE.type = "party"; fire_event("ENCOUNTER_END", 2, "Dungeon boss", 1, 5, 1); INSTANCE.type = "raid"`);
    s!.run(`fire_event("ENCOUNTER_END", "SECRET", "x", 14, 12, 1)`);
    expect(s!.run(`return #NS.raidProgress.list()`)).toBe("0");
    s!.run(`fire_event("ENCOUNTER_END", 3, "Boss", 14, 12, 1); fire_event("BOSS_KILL", 3, "Boss")`);
    expect(s!.run(`return #NS.raidProgress.list()`)).toBe("1");
  });
  it("marks only the first kill of a boss and keeps rows in the saved variables", () => {
    setup();
    s!.run(`fire_event("ENCOUNTER_END", 3, "Boss", 14, 12, 1); EPOCH = EPOCH + 700; fire_event("ENCOUNTER_END", 3, "Boss", 14, 12, 1)`);
    expect(s!.run(`local f = 0; for _, r in pairs(DB.raidProgress.kills) do if r.first then f = f + 1 end end return f .. "/" .. #NS.raidProgress.list()`)).toBe("1/2");
  });
  it("drops kills older than 180 days and caps the stored rows", () => {
    setup();
    s!.run(`fire_event("ENCOUNTER_END", 3, "Old", 14, 12, 1); EPOCH = EPOCH + 181 * 86400; fire_event("ENCOUNTER_END", 4, "New", 14, 12, 1)`);
    expect(s!.run(`return #NS.raidProgress.list()`)).toBe("1");
  });
  it("answers /guilded raidprogress only when the member types it", () => {
    setup();
    s!.run(`NS.commandHandlers.raidprogress()`);
    expect(s!.run(`return #MSGS`)).toBe("1");
  });
  it("says in chat what it recorded, and when the guild board cannot take it", () => {
    setup();
    s!.run(`fire_event("ENCOUNTER_END", 3, "Boss", 14, 12, 1)`);
    expect(s!.run(`return MSGS[#MSGS]`)).toBe("Guilded recorded Boss (10 of 12 in the guild). Your companion sends it to Discord.");
    s!.run(`for i = 3, 10 do MEMBERS[i].inGuild = false end; EPOCH = EPOCH + 700; fire_event("ENCOUNTER_END", 4, "Other", 14, 12, 1)`);
    expect(s!.run(`return MSGS[#MSGS]`)).toContain("only 2 of 12 players are in the guild");
  });
  it("counts wipes of a guild raid with the longest pull and the lowest boss health", () => {
    setup();
    s!.run(`BOSS = { health = 1000, max = 1000 }
      function UnitExists(unit) return unit == "boss1" end
      function UnitHealth() return BOSS.health end
      function UnitHealthMax() return BOSS.max end
      fire_event("ENCOUNTER_START", 3491, "Chillhowl", 3, 12); EPOCH = EPOCH + 120; BOSS.health = 400
      fire_event("ENCOUNTER_END", 3491, "Chillhowl", 3, 12, 0)
      BOSS.health = 1000; fire_event("ENCOUNTER_START", 3491, "Chillhowl", 3, 12); EPOCH = EPOCH + 60; BOSS.health = 700
      fire_event("ENCOUNTER_END", 3491, "Chillhowl", 3, 12, 0)`);
    expect(s!.run(`local p = DB.raidProgress.pulls["9001:3491:3"]; return p.wipes .. "|" .. p.longestSec .. "|" .. p.bestPct .. "|" .. p.guildCount .. "|" .. p.boss`)).toBe("2|120|0.4|10|Chillhowl");
    expect(s!.run(`return #NS.raidProgress.list()`)).toBe("0");
    // A group that is not a guild raid, or a secret health value, is not counted.
    s!.run(`for i = 3, 10 do MEMBERS[i].inGuild = false end; fire_event("ENCOUNTER_END", 3491, "Chillhowl", 3, 12, 0)`);
    expect(s!.run(`return DB.raidProgress.pulls["9001:3491:3"].wipes`)).toBe("2");
  });
  it("reads this character's raid lockouts when the game answers", () => {
    setup();
    s!.run(`REQUESTED = 0; function RequestRaidInfo() REQUESTED = REQUESTED + 1 end
      function GetNumSavedInstances() return 2 end
      function GetSavedInstanceInfo(i)
        if i == 1 then return "Onyxia's Lair", 1, 3600, 9, true, false, 0, true, 40, "40", 1, 1, false, 249 end
        return "Deadmines", 2, 3600, 1, true, false, 0, false, 5, "5", 5, 2, false, 36
      end
      fire_event("PLAYER_ENTERING_WORLD"); fire_event("UPDATE_INSTANCE_INFO")`);
    expect(s!.run(`return REQUESTED`)).toBe("1");
    expect(s!.run(`local e = DB.raidProgress.lockouts["Guildy1"]; local r = e.rows[1]; return #e.rows .. "|" .. r.instanceId .. "|" .. r.killed .. "/" .. r.total .. "|" .. (r.resetAt - EPOCH)`)).toBe("1|249|1/1|3600");
  });
});

