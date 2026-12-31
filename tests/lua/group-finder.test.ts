import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

const NOW = Math.floor(Date.UTC(2026, 11, 23, 1, 0) / 1000);

// The module on its own, with GuildedGroups as the companion writes it (companion/standings-format.mjs groupsToLua).
function withGroups(extra = ""): LuaSession {
  session = newLuaSession();
  session.run(String.raw`
    NOW = ${NOW}
    function GetServerTime() return NOW end
    DB = {}
    CHAT = {}
    INVITED = {}
    GuildedGroups = { updatedAt = "2026-12-23T00:50:00Z", list = {
      { id = "g1", kind = "DUNGEON", activity = "", title = "Blackrock Depths - 20:00", dungeon = "Blackrock Depths", min = 52, max = 60, size = 5, status = "OPEN",
        leader = "Lebowski Holyroller", at = "2026-12-23T00:40:00Z", needs = { "TANK", "DPS" }, members = {
          { "Lebowski Holyroller", "H", "PALADIN", 60, false }, { "Xaldina Xaldin", "D", "MAGE", 58, false }, { "Petit Voleur", "D", "ROGUE", 55, true } } },
      { id = "g2", kind = "PVP", activity = "battleground", title = "Warsong Gulch", dungeon = "", min = 60, max = 60, size = 10, status = "STARTED",
        leader = "Grokdar", at = "2026-12-23T00:30:00Z", needs = { "TANK", "HEALER", "DPS" }, members = { { "Grokdar", "T", "WARRIOR", 60, false } } },
    } }
    NS = {
      L = function(t) return t end,
      moduleActive = function() return true end,
      normalizeName = function(n) return (string.gsub(n or "", "%-.*", "")) end,
      playerName = function() return PLAYER or "Lebowski" end,
      getDb = function() return DB end,
      message = function(t) CHAT[#CHAT + 1] = t end,
      commandHandlers = {}, commandHelp = {}
    }
    ${extra}
  `);
  session.load("Modules/GroupFinder.lua");
  session.run(`NS.util.partyInvite = function(name) INVITED[#INVITED + 1] = name; return true end`);
  return session;
}

describe("GroupFinder.lua: the guild's groups in game", () => {
  it("lists the groups with levels, leader, seats per role and the players, as on Discord", () => {
    const s = withGroups();
    expect(s.run(`return #NS.groupFinder.groups()`)).toBe("2");
    const text = s.run(`return NS.groupFinder.lineFor(NS.groupFinder.groups()[1], 1)`);
    expect(text).toContain("1. Blackrock Depths - 20:00");
    expect(text).toContain("Levels 52-60");
    expect(text).toContain("Leader: Lebowski Holyroller");
    expect(text).toContain("Tank 0/1");
    expect(text).toContain("Healer 1/1");
    expect(text).toContain("DPS 1/3");
    expect(text).toContain("Petit Voleur (55, DPS, waiting)");
    expect(s.run(`return NS.groupFinder.countText(NS.groupFinder.groups()[2])`)).toBe("Players 1/10");
  });

  it("knows the player by their first name and tells them where they stand", () => {
    const s = withGroups();
    expect(s.run(`return NS.groupFinder.mineText(NS.groupFinder.groups()[1])`)).toBe("You are in as Healer.");
    expect(s.run(`return tostring(NS.groupFinder.groups()[1].leaderIsMe)`)).toBe("true");
    s.run(`PLAYER = "Petit"`);
    expect(s.run(`return NS.groupFinder.mineText(NS.groupFinder.groups()[1])`)).toBe("You are on the waitlist as DPS.");
  });

  it("saves a Join for the companion, shows it as on its way, and remembers the role", () => {
    const s = withGroups(`PLAYER = "Kev"`);
    expect(s.run(`return tostring(NS.groupFinder.answer(NS.groupFinder.groups()[1], "JOIN", "TANK"))`)).toBe("true");
    expect(s.run(`local a = DB.groupAnswers.g1; return a.action .. " " .. a.role .. " " .. a.name .. " " .. a.at`)).toBe(`JOIN TANK Kev ${NOW}`);
    expect(s.run(`return NS.groupFinder.mineText(NS.groupFinder.groups()[1])`)).toBe("Joining as Tank. Not on Discord yet: it goes there after your next /reload or logout.");
    expect(s.run(`return NS.groupFinder.role()`)).toBe("TANK");
    expect(s.run(`return CHAT[#CHAT]`)).toContain("Not on Discord yet: it goes there after your next /reload or logout.");
  });

  it("refuses Leave for a group the player is not in, and saves it for one they are in", () => {
    const s = withGroups(`PLAYER = "Kev"`);
    expect(s.run(`return tostring(NS.groupFinder.answer(NS.groupFinder.groups()[1], "LEAVE"))`)).toBe("false");
    expect(s.run(`return tostring(DB.groupAnswers)`)).toBe("nil");
    s.run(`PLAYER = "Xaldina"`);
    s.run(`NS.groupFinder.answer(NS.groupFinder.groups()[1], "LEAVE")`);
    expect(s.run(`return DB.groupAnswers.g1.action .. tostring(DB.groupAnswers.g1.role)`)).toBe("LEAVEnil");
  });

  it("takes newer standings as the truth: an old click no longer shows as pending", () => {
    const s = withGroups(`PLAYER = "Kev"; DB.groupAnswers = { g1 = { action = "JOIN", role = "DPS", at = ${NOW - 3600}, name = "Kev" } }`);
    expect(s.run(`return NS.groupFinder.mineText(NS.groupFinder.groups()[1])`)).toBe("");
    s.run(`DB.groupAnswers.g1.at = NOW`);
    expect(s.run(`return NS.groupFinder.mineText(NS.groupFinder.groups()[1])`)).toContain("Joining as DPS");
  });

  it("lets only the leader invite, and invites the seated players but not the waitlist or themself", () => {
    const s = withGroups();
    expect(s.run(`return NS.groupFinder.invite(NS.groupFinder.groups()[1])`)).toBe("1");
    expect(s.run(`return table.concat(INVITED, ",")`)).toBe("Xaldina Xaldin");
    expect(s.run(`return NS.groupFinder.invite(NS.groupFinder.groups()[2])`)).toBe("0");
    expect(s.run(`return CHAT[#CHAT]`)).toBe("Only the group's leader can invite its players.");
  });

  it("answers /guilded groups, join N role and leave N", () => {
    const s = withGroups(`PLAYER = "Kev"`);
    s.run(`NS.commandHandlers.groups({})`);
    expect(s.run(`return CHAT[1]`)).toContain("1. Blackrock Depths - 20:00");
    s.run(`NS.commandHandlers.groups({ "join", "2", "healer" })`);
    expect(s.run(`return DB.groupAnswers.g2.role`)).toBe("HEALER");
    s.run(`NS.commandHandlers.groups({ "join", "9" })`);
    expect(s.run(`return CHAT[#CHAT]`)).toBe("Use the number from /guilded groups.");
  });

  it("says the companion brings the groups when there are none, and drops clicks older than two days", () => {
    const s = withGroups(`GuildedGroups = nil; DB.groupAnswers = { old = { action = "JOIN", at = ${NOW - 3 * 86400}, name = "Kev" }, new = { action = "JOIN", at = ${NOW}, name = "Kev" } }`);
    s.run(`NS.commandHandlers.groups({})`);
    expect(s.run(`return CHAT[1]`)).toContain("No open guild groups known yet");
    s.run(`NS.groupFinder.prune()`);
    expect(s.run(`return tostring(DB.groupAnswers.old) .. " " .. tostring(DB.groupAnswers.new ~= nil)`)).toBe("nil true");
  });
});
