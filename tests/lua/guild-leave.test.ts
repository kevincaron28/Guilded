import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// (9.5.16) A character that leaves the guild (/gquit, or removed) must be recorded as gone. In the 9.3.6 two-PC test Frosted Bud
// ran /gquit; after /reload and a relog Guilded still showed them as an in-guild Initiate, online in the roster copy, with only
// invite and join in the guild log. Without a guild the game gives no roster and no log, so nothing noticed: Core.lua now does.
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

function inGuild() {
  const s = newLuaSession();
  session = s;
  s.run(String.raw`
    GuildedDB = nil; NS = {}
    TIMERS = {}
    C_Timer = { After = function(delay, fn) TIMERS[#TIMERS + 1] = { delay = delay, fn = fn } end }
    function RUN_TIMERS(maxDelay)
      local due, kept = {}, {}
      for _, t in ipairs(TIMERS) do if t.delay <= (maxDelay or 1e9) then due[#due + 1] = t else kept[#kept + 1] = t end end
      TIMERS = kept
      for _, t in ipairs(due) do t.fn() end
    end
    IN_GUILD = true
    function IsInGuild() return IN_GUILD end
    function GetGuildInfo() if IN_GUILD then return "Quebec Gold", "Initiate", 4 end return nil end
    ROWS = { { "Tester", "Initiate", 4, 20, "Warrior", "", "", "", true, 0, "WARRIOR" }, { "Ann", "Officer", 1, 60, "Mage", "", "", "", false, 0, "MAGE" },
      { "Bob", "Member", 3, 60, "Rogue", "", "", "", false, 0, "ROGUE" } }
    function GetNumGuildMembers() if IN_GUILD then return #ROWS end return 0 end
    function GetGuildRosterInfo(i) return unpack(ROWS[i]) end
    function GetGuildRosterShowOffline() return true end
  `);
  s.load("Core.lua");
  s.load("Modules/GuildSnapshot.lua");
  s.load("Modules/GuildEvents.lua");
  s.load("Modules/GuildLog.lua");
  s.run(`fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD"); fire_event("GUILD_ROSTER_UPDATE"); RUN_TIMERS(); RUN_TIMERS()`);
  return s;
}

const state = (s: LuaSession) => s.run(`local db = GuildedDB
  local me = db.roster and db.roster.Tester
  local snap = db.guildSnapshot and db.guildSnapshot.members or {}
  local mine = 0 for _, c in pairs(db.myCharacters or {}) do if c.name == "Tester" then mine = mine + 1 end end
  return tostring(me and me.inGuild) .. "|" .. tostring(snap.Tester ~= nil) .. "|" .. mine`);
const events = (s: LuaSession) => s.run(`local t = {} for _, e in ipairs(GuildedDB.guildEvents and GuildedDB.guildEvents.list or {}) do t[#t + 1] = e.kind .. ":" .. e.name end return table.concat(t, ",")`);
const log = (s: LuaSession) => s.run(`local t = {} for _, e in ipairs(GuildedDB.guildLog and GuildedDB.guildLog.events or {}) do t[#t + 1] = e.type .. ":" .. tostring(e.p1) end return table.concat(t, ",")`);

describe("leaving the guild", () => {
  it("starts as an in-guild member with the roster copy listing them", () => {
    const s = inGuild();
    expect(s.run("return GuildedDB.guildKey")).toBe("Quebec Gold-TestRealm");
    expect(state(s)).toBe("true|true|1");
  });

  it("/gquit: the game's line, then no guild: marked left, out of the roster copy and the PC's list, a leave and a quit kept", () => {
    const s = inGuild();
    s.run(`ERR_GUILD_QUIT_S = "You are no longer a member of %s."; TIMERS = {}; IN_GUILD = false
      fire_event("CHAT_MSG_SYSTEM", "You are no longer a member of Quebec Gold."); fire_event("PLAYER_GUILD_UPDATE", "player")`);
    expect(state(s)).toBe("true|true|1");
    s.run("RUN_TIMERS()");
    expect(state(s)).toBe("false|false|0");
    expect(s.run("return GuildedDB.roster.Ann.inGuild and GuildedDB.guildSnapshot.members.Ann.rankName")).toBe("Officer");
    expect(events(s)).toBe("leave:Tester");
    expect(log(s)).toContain("quit:Tester");
    expect(s.chat().join("\n")).toContain("You are no longer in Quebec Gold: Guilded marked Tester as out of the guild.");
    // A reload and a relog without a guild change nothing more and say nothing twice.
    s.run(`CHAT_LOG = {}; fire_event("PLAYER_ENTERING_WORLD"); RUN_TIMERS(); RUN_TIMERS()`);
    expect(events(s)).toBe("leave:Tester");
    expect(s.chat().join("\n")).not.toContain("no longer in");
  });

  it("the guild's raids stay away after a /reload, and come back with the guild", () => {
    const s = inGuild();
    s.run(`C_Calendar = C_Calendar or {}; GuildedRaids = { { id = "r1", title = "Hyjal Summit", at = "2030-01-06T00:00:00.000Z" } }`);
    s.load("Modules/Calendar.lua");
    const raids = () => s.run(`return tostring(#NS.calendar.allRaids())`);
    expect(raids()).toBe("1");
    s.run(`IN_GUILD = false; fire_event("PLAYER_GUILD_UPDATE", "player"); RUN_TIMERS(); RUN_TIMERS()`);
    expect(state(s)).toBe("false|false|0");
    // The companion's file is read again at every /reload: the raids are in it, not shown.
    expect(raids()).toBe("0");
    s.run(`IN_GUILD = true`);
    expect(raids()).toBe("1");
  });

  it("a character that never was in a guild still sees its Discord server's raids", () => {
    const s = inGuild();
    s.run(`C_Calendar = C_Calendar or {}; GuildedRaids = { { id = "r1", title = "Hyjal Summit", at = "2030-01-06T00:00:00.000Z" } }; GuildedDB.roster = {}; IN_GUILD = false`);
    s.load("Modules/Calendar.lua");
    expect(s.run(`return tostring(#NS.calendar.allRaids())`)).toBe("1");
  });

  it("/gquit on WoW Forever: the game's line is \"<name> has left the guild.\", and the quit still reaches the guild log", () => {
    const s = inGuild();
    s.run(`ERR_GUILD_QUIT_S = "You are no longer a member of %s."; ERR_GUILD_LEAVE_S = "%s has left the guild."; TIMERS = {}
      fire_event("CHAT_MSG_SYSTEM", "Ann has left the guild.")`);
    s.run("RUN_TIMERS()");
    expect(log(s)).not.toContain("quit:Ann"); // someone else's leave is not this character's
    s.run(`IN_GUILD = false; fire_event("CHAT_MSG_SYSTEM", "Tester has left the guild."); fire_event("PLAYER_GUILD_UPDATE", "player"); RUN_TIMERS()`);
    expect(state(s)).toBe("false|false|0");
    expect(events(s)).toBe("leave:Tester");
    expect(log(s)).toContain("quit:Tester");
  });

  it("removed while offline: noticed at the next login, a leave but no guessed quit in the guild log", () => {
    const s = inGuild();
    s.run(`TIMERS = {}; IN_GUILD = false; fire_event("PLAYER_ENTERING_WORLD"); RUN_TIMERS()`);
    expect(state(s)).toBe("false|false|0");
    expect(events(s)).toBe("leave:Tester");
    expect(log(s)).not.toContain("quit:Tester");
  });

  it("concludes nothing when the guild shows up again before the second check (a slow login)", () => {
    const s = inGuild();
    s.run(`TIMERS = {}; IN_GUILD = false; fire_event("PLAYER_ENTERING_WORLD"); RUN_TIMERS(30); IN_GUILD = true; RUN_TIMERS()`);
    expect(state(s)).toBe("true|true|1");
    expect(events(s)).toBe("");
  });

  it("a guildless alt that never was in this guild changes nothing", () => {
    const s = inGuild();
    s.run(`TIMERS = {}; IN_GUILD = false; function UnitName() return "Altie" end
      fire_event("PLAYER_ENTERING_WORLD"); RUN_TIMERS()`);
    expect(s.run("return tostring(GuildedDB.roster.Altie)")).toBe("nil");
    expect(state(s)).toBe("true|true|1");
    expect(events(s)).toBe("");
  });

  it("joining again puts the character back in the guild", () => {
    const s = inGuild();
    s.run(`TIMERS = {}; IN_GUILD = false; fire_event("PLAYER_GUILD_UPDATE", "player"); RUN_TIMERS()`);
    expect(state(s)).toBe("false|false|0");
    s.run(`TIMERS = {}; IN_GUILD = true; fire_event("PLAYER_GUILD_UPDATE", "player"); fire_event("GUILD_ROSTER_UPDATE"); RUN_TIMERS(); RUN_TIMERS()`);
    expect(s.run("return tostring(GuildedDB.roster.Tester.inGuild)")).toBe("true");
  });
});
