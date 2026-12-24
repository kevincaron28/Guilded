import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// The raid recap card (NV2, 24 December 2026): RaidProgress.lua's kills and wipes gathered per raid night, read through RaidRecap.lua.
let s: LuaSession | null = null;
afterEach(() => { s?.close(); s = null; });

function session(options: { guild?: number; size?: number; ids?: boolean } = {}): LuaSession {
  const { guild = 10, size = 10 } = options;
  const lua = newLuaSession();
  lua.run(`
    NOW = 1800000000; DB = {}; SETTINGS = {}; MSGS = {}; SECRET = {}; COMBAT = false; DEAD = false; TICKS = {}
    WHERE = { type = "raid", id = 3052, name = "Barrow Deeps", difficultyId = 175, difficultyName = "10 Player" }
    function GetServerTime() return NOW end
    function InCombatLockdown() return COMBAT end
    function UnitIsDeadOrGhost() return DEAD end
    C_Timer = { After = function() end, NewTicker = function(_, fn) TICKS[#TICKS + 1] = fn; return { Cancel = function() end } end }
    -- Frames that know whether they are shown and what they say.
    local function widget()
      local w = { scripts = {}, shown = false }
      return setmetatable(w, { __index = function(_, k)
        if k == "Show" then return function(x) x.shown = true end end
        if k == "Hide" then return function(x) x.shown = false end end
        if k == "IsShown" then return function(x) return x.shown end end
        if k == "SetText" then return function(x, t) x.text = t end end
        if k == "Disable" then return function(x) x.off = true end end
        if k == "Enable" then return function(x) x.off = nil end end
        if k == "SetScript" then return function(x, n, fn) x.scripts[n] = fn end end
        if k == "CreateFontString" or k == "CreateTexture" then return function() return widget() end end
        if k == "GetStringHeight" then return function() return 12 end end
        if type(k) == "string" and k:match("^[A-Z]") then return function() end end
      end })
    end
    function CreateFrame(_, name) local w = widget(); FRAMES[#FRAMES + 1] = w; if name then _G[name] = w end return w end
    MEMBERS = {}
    for i = 1, ${size} do MEMBERS[i] = { name = "Raider " .. i, class = i == 1 and "WARRIOR" or "MAGE", inGuild = i <= ${guild} } end
    NS = { getDb = function() return DB end, getSettings = function() return SETTINGS end, message = function(text) MSGS[#MSGS + 1] = text end,
      isSecret = function(v) return v == SECRET end, playerName = function() return "Raider 1" end, normalizeName = function(n) return n end,
      skinned = function(_, f) return f end,
      compat = { instance = function() return WHERE end, registerEvent = function() end, groupMembers = function() return MEMBERS end } }
    function pull(id, name, seconds, success, health)
      fire_event("ENCOUNTER_START", id, name, 175, ${size})
      NOW = NOW + seconds
      BOSS = health
      fire_event("ENCOUNTER_END", id, name, 175, ${size}, success)
      BOSS = nil
      NOW = NOW + 120
    end
    function UnitExists(u) return u == "boss1" and BOSS ~= nil end
    function UnitHealth() return BOSS end
    function UnitHealthMax() return 1000 end
    function leave(seconds) WHERE = { type = "none" }; NS.raidRecap.check(); NOW = NOW + (seconds or 60); return NS.raidRecap.check() end
  `);
  lua.load("Modules/RaidProgress.lua");
  lua.load("Modules/RaidRecap.lua");
  return lua;
}
const view = "local v = NS.raidRecap.view(NS.raidRecap.list()[1]); ";

describe("RaidRecap.lua: one raid night", () => {
  it("counts tries, kill times and the best try of each boss, in the order they were pulled", () => {
    s = session();
    s.run(`pull(3491, "Chillhowl", 300, 1); pull(3486, "Elder Tangleclaw", 200, 0, 400); pull(3486, "Elder Tangleclaw", 260, 1); pull(3489, "Khalith the Dreadspinner", 100, 0, 600); pull(3489, "Khalith the Dreadspinner", 280, 0, 74)`);
    expect(s.run(`${view}local out = { v.title, v.difficulty, v.kills, v.tries, v.size, v.guild }
      for _, b in ipairs(v.bosses) do out[#out + 1] = b.name .. ": " .. NS.raidRecap.bossText(b) end
      return table.concat(out, "|")`)).toBe("Barrow Deeps|10 Player|2|5|10|10|Chillhowl: first try, 5:00|Elder Tangleclaw: try 2, 4:20|Khalith the Dreadspinner: 7% left, 2 tries");
    expect(s.run(`${view}return NS.raidRecap.headline(v)`)).toBe("So close: Khalith the Dreadspinner had 7% left.");
  });

  it("counts a group with few guild members too, though Discord's raid board does not", () => {
    s = session({ guild: 1 });
    s.run(`pull(3491, "Chillhowl", 90, 0, 500)`);
    expect(s.run(`return tostring(next(DB.raidProgress.pulls)) .. "|" .. NS.raidRecap.list()[1].bosses[1].wipes`)).toBe("nil|1");
  });

  it("starts a new night after a long break, and compares it with the one before", () => {
    s = session();
    s.run(`pull(3491, "Chillhowl", 300, 1); NOW = NOW + 7 * 86400; pull(3491, "Chillhowl", 280, 1); pull(3486, "Elder Tangleclaw", 260, 1)`);
    expect(s.run(`return #NS.raidRecap.list()`)).toBe("2");
    expect(s.run(`${view}return v.previous.kills .. "|" .. NS.raidRecap.headline(v)`)).toBe("1|First kill: Elder Tangleclaw!");
  });

  it("never calls a boss a first kill on the first night it records", () => {
    s = session();
    s.run(`pull(3491, "Chillhowl", 300, 1)`);
    expect(s.run(`${view}return #v.firsts .. "|" .. NS.raidRecap.headline(v)`)).toBe("0|");
  });

  it("counts a pull whose result the game hid once the raid lock answers", () => {
    s = session();
    s.run(`C_RaidLocks = { IsEncounterComplete = function() return false end }
      pull(3491, "Chillhowl", 150, SECRET, 220); fire_event("UPDATE_INSTANCE_INFO")`);
    expect(s.run(`${view}return NS.raidRecap.bossText(v.bosses[1]) .. "|" .. #NS.raidProgress.list()`)).toBe("22% left, 1 try|0");
  });

  it("keeps the last 12 nights and drops nights older than 60 days", () => {
    s = session();
    s.run(`for i = 1, 15 do pull(3491, "Chillhowl", 300, 1); NOW = NOW + 86400 end`);
    expect(s.run(`return #NS.raidRecap.list()`)).toBe("12");
    s.run(`NOW = NOW + 70 * 86400; pull(3491, "Chillhowl", 300, 1)`);
    expect(s.run(`return #NS.raidRecap.list()`)).toBe("1");
  });

  it("lists rare and better drops, and an officer's award in place of who looted it", () => {
    s = session();
    s.run(`pull(3491, "Chillhowl", 300, 1)
      local function drop(name, q, who) NS.raidRecap.onLoot("|cffa335ee|Hitem:1::|h[" .. name .. "]|h|r", who, q) end
      drop("Frost Blade", 4, "Raider 2"); drop("Grey Rag", 1, "Raider 3"); drop("Ice Ring", 3, "Raider 4"); drop("Hidden", 4, SECRET)
      DB.loot = { { item = "|cffa335ee|Hitem:1::|h[Frost Blade]|h|r", player = "Raider 5", at = NOW }, { item = "[Old Sword]", player = "Raider 5", at = NOW - 86400 } }`);
    expect(s.run(`${view}local out = {}; for _, l in ipairs(v.loot) do out[#out + 1] = l.item .. ">" .. l.to end; return table.concat(out, "|")`)).toBe("Frost Blade>Raider 5|Ice Ring>Raider 4");
  });

  it("leaves out names the game hides", () => {
    s = session();
    s.run(`MEMBERS[2].name = SECRET; pull(3491, "Chillhowl", 300, 1)`);
    expect(s.run(`${view}return #v.people`)).toBe("9");
  });

  it("records nothing while the part is off", () => {
    s = session();
    s.run(`NS.moduleActive = function(key) return key ~= "raidrecap" end; pull(3491, "Chillhowl", 300, 1)`);
    expect(s.run(`return #NS.raidRecap.list() .. "|" .. #NS.raidProgress.list()`)).toBe("0|1");
  });
});

describe("RaidRecap.lua: the card", () => {
  it("opens once by itself after a minute outside, not during a corpse run or a fight", () => {
    s = session();
    s.run(`pull(3491, "Chillhowl", 300, 1)`);
    expect(s.run(`return tostring(NS.raidRecap.check())`)).toBe("false");
    s.run(`DEAD = true`);
    expect(s.run(`return tostring(leave(300))`)).toBe("false");
    s.run(`DEAD = false; NS.raidRecap.check()`);
    expect(s.run(`NOW = NOW + 30; return tostring(NS.raidRecap.check())`)).toBe("false");
    expect(s.run(`NOW = NOW + 40; return tostring(NS.raidRecap.check()) .. tostring(NS.raidRecap.isShown())`)).toBe("truetrue");
    expect(s.run(`NS.raidRecap.hide(); return tostring(leave(600))`)).toBe("false");
  });

  it("does not open for one lost pull, or when the player switched that off", () => {
    s = session();
    s.run(`pull(3491, "Chillhowl", 60, 0, 900)`);
    expect(s.run(`return tostring(leave())`)).toBe("false");
    s.run(`WHERE = { type = "raid", id = 3052, name = "Barrow Deeps", difficultyId = 175 }; pull(3491, "Chillhowl", 300, 1); NS.commandHandlers.raidrecap({ "off" })`);
    expect(s.run(`return tostring(leave())`)).toBe("false");
    expect(s.run(`NS.commandHandlers.raidrecap({}); return tostring(NS.raidRecap.isShown())`)).toBe("true");
  });

  it("goes away in a fight and comes back after it", () => {
    s = session();
    s.run(`pull(3491, "Chillhowl", 300, 1); NS.raidRecap.show(); COMBAT = true; fire_event("PLAYER_REGEN_DISABLED")`);
    expect(s.run(`return tostring(NS.raidRecap.isShown())`)).toBe("false");
    expect(s.run(`COMBAT = false; fire_event("PLAYER_REGEN_ENABLED"); return tostring(NS.raidRecap.isShown())`)).toBe("true");
  });

  it("says nothing in chat until Share is pressed, then one guild line with no player's name", () => {
    s = session();
    s.run(`SAID = {}; SendChatMessage = function(text, channel) SAID[#SAID + 1] = channel .. ": " .. text end
      pull(3491, "Chillhowl", 300, 1); pull(3486, "Elder Tangleclaw", 200, 0, 120); NS.raidRecap.show()`);
    expect(s.run(`return #SAID`)).toBe("0");
    s.run(`NS.raidRecap.share()`);
    expect(s.run(`return table.concat(SAID, "/")`)).toBe("GUILD: Barrow Deeps: 1 boss down, 2 tries, 10 min. So close: Elder Tangleclaw had 12% left.");
    expect(s.run(`return SAID[1]`)).not.toContain("Raider");
  });

  it("shares nothing from the sample and saves nothing of it", () => {
    s = session();
    s.run(`SAID = 0; SendChatMessage = function() SAID = SAID + 1 end; NS.commandHandlers.raidrecap({ "sample" }); NS.raidRecap.share()`);
    expect(s.run(`return SAID .. "|" .. #NS.raidRecap.list() .. "|" .. MSGS[#MSGS]`)).toBe("0|0|This is only a sample: nothing is shared.");
  });

  it("copies the whole night with bosses and loot", () => {
    s = session();
    s.run(`pull(3491, "Chillhowl", 300, 1); NS.raidRecap.onLoot("[Frost Blade]", "Raider 2", 4); NS.showCopyText = function(text) COPIED = text end; NS.raidRecap.show(); NS.raidRecap.copy()`);
    const text = s.run(`return COPIED`);
    expect(text).toContain("[x] Chillhowl - first try, 5:00");
    expect(text).toContain("- Frost Blade: Raider 2");
    expect(text).toContain("10 players, 10 from the guild");
  });
});
