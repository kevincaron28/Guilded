import { afterEach, describe, expect, it } from "vitest";
import { addonSource, newLuaSession, type LuaSession } from "./harness.js";

// 26 December 2026 (Kevin's screenshot): after a finished Blackrock Spire run the group disbanded, a player right-clicked a former
// member and chat showed "LUA_ERROR: unit menu: ... attempt to compare local 'name' (a secret string value)". The game hides names
// and ids of players outside the group, and of creatures, inside an instance: the value says it is a string, but comparing it with
// another string, measuring it or looking inside it is an error, even name == "". These tests give the modules such values.
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

// A hidden value: type() says "string", joining and formatting give another hidden value, everything else is an error.
const HIDDEN = String.raw`
  local luaType, luaToString, luaFormat = type, tostring, string.format
  local meta = {}
  function hidden() return setmetatable({}, meta) end
  function issecretvalue(v) return luaType(v) == "table" and getmetatable(v) == meta end
  meta.__index = function() error("attempt to index a secret string value", 2) end
  meta.__len = function() error("attempt to get length of a secret string value", 2) end
  meta.__concat = function() return hidden() end
  function type(v) if issecretvalue(v) then return "string" end return luaType(v) end
  function tostring(v) if issecretvalue(v) then return v end return luaToString(v) end
  function string.format(...)
    for i = 1, select("#", ...) do if issecretvalue((select(i, ...))) then return hidden() end end
    return luaFormat(...)
  end
  -- What == does in the game: values of different types simply differ, two strings with a hidden one are an error.
  function SAME(a, b)
    if type(a) == type(b) and (issecretvalue(a) or issecretvalue(b)) then error("attempt to compare a secret string value", 2) end
    return a == b
  end
`;

// Plain Lua cannot make == fail on a chosen value, so the module's own comparisons between simple values go through SAME.
const COMPARE = /(?<![\w.)\]"'%}:#-])(?<!(?:\.\.|[-+*/%^]) )([A-Za-z_][\w.]*) (==|~=) ("[^"\n]*"|[A-Za-z_][\w.]*)(?![\w.[(:]| *(?:\.\.|[-+*/%^]))/g;
const checked = (source: string) => source.replace(COMPARE, (_, a: string, op: string, b: string) => `${op === "~=" ? "(not SAME" : "(SAME"}(${a}, ${b}))`);

function load(s: LuaSession, file: string) {
  s.run(`NS = NS or {}; NS.isSecret = function(v) return issecretvalue(v) == true end`);
  s.load("Util.lua"); // the harness brings it in first, as the game does
  s.run(`loadaddon(${JSON.stringify(file)}, [=====[\n${checked(addonSource(file))}]=====], NS)`);
}

function start(extra = ""): LuaSession {
  const s = session = newLuaSession();
  s.run(HIDDEN);
  s.run(`DIAG = {}; MESSAGES = {}
    NS = { message = function(t) MESSAGES[#MESSAGES + 1] = t end, logDiagnostic = function(kind, text) DIAG[#DIAG + 1] = kind .. ": " .. text end,
      commandHandlers = {}, commandHelp = {}, L = function(t) return t end }
    ${extra}`);
  return s;
}
const problems = (s: LuaSession) => s.run(`return table.concat(DIAG, "\\n")`);

describe("a player whose name the game hides", () => {
  it("the test values fail where the game's do", () => {
    const s = start();
    expect(() => s.run(`${checked(`local name = hidden(); if name == "" then return "x" end`)}`)).toThrow(/compare a secret string value/);
    expect(s.run(checked(`local name = hidden(); return tostring(name == nil) .. type(name)`))).toBe("falsestring");
    expect(() => s.run(`return hidden():find("a")`)).toThrow(/secret string value/);
  });

  const MENU = `MODIFIED = {}
    Menu = { ModifyMenu = function(tag, fn) MODIFIED[tag] = fn end }
    function UnitIsPlayer() return true end
    function open(context)
      local root = { buttons = {}, CreateDivider = function() end, CreateTitle = function() end }
      function root:CreateButton(text, fn) self.buttons[#self.buttons + 1] = text end
      MODIFIED.MENU_UNIT_TARGET(nil, root, context)
      return #root.buttons
    end`;

  // Interface numbers: WoW Forever, Classic Era, TBC Anniversary, Mists Classic, Retail.
  for (const [game, build] of [["WoW Forever", 16002], ["Classic Era", 11509], ["TBC Anniversary", 20506], ["Mists Classic", 50504], ["Retail", 120107]] as const) {
    it(`gets no Guilded lines in the right-click menu and no error on ${game}`, () => {
      const s = start(`function GetBuildInfo() return "1", "1", "x", ${build} end ${MENU}
        UnitName = function(unit) if unit == "target" then return hidden(), hidden() end return "Ann", "Lee" end
        UnitFullName = UnitName`);
      load(s, "Modules/NativeUI.lua");
      s.run("NS.nativeUI.attachMenus()");
      expect(s.run(`return open({ unit = "target", name = hidden(), server = hidden() })`)).toBe("0");
      expect(s.run(`return open({ name = hidden() })`)).toBe("0");
      expect(s.run(`return open({ unit = "target" })`)).toBe("0");
      expect(problems(s)).toBe("");
      // Everyone else keeps the menu line, also when only the menu's own copy of the name is hidden.
      expect(s.run(`return open({ unit = "party1", name = hidden() })`)).toBe("1");
      expect(s.run(`return open({ name = "Bob", server = hidden() })`)).toBe("1");
      expect(s.run(`return open({ name = "" })`)).toBe("0");
      expect(problems(s)).toBe("");
    });
  }

  it("is never invited, without an error", () => {
    const s = start();
    load(s, "Util.lua");
    expect(s.run(`return tostring(NS.util.partyInvite(hidden())) .. tostring(NS.util.guildInvite(hidden())) .. tostring(NS.util.partyInvite(""))`)).toBe("falsefalsefalse");
  });

  it("does not disturb the pug check of somebody else", () => {
    const s = start(`
      NS.moduleActive = function() return true end; NS.getSettings = function() return { pugCheck = true } end
      function IsInRaid() return false end
      MOCK_UNITS = { party1 = { name = "Bob" } }
      function UnitGUID(unit) return "Player-1-" .. unit end
      function CanInspect() return true end
      function NotifyInspect() end`);
    load(s, "Modules/PugCheck.lua");
    s.run(`for k, v in pairs(NS) do if type(v) == "table" and rawget(v, "onInspectReady") then PUG = v end end
      C_Timer.After = function() end; PUG.queueGroup(true)
      fire_event("INSPECT_READY", hidden())`);
    expect(problems(s)).toBe("");
    expect(s.run("return #MESSAGES")).toBe("0");
    s.run(`fire_event("INSPECT_READY", "Player-1-party1")`);
    expect(problems(s)).toBe("");
    expect(s.run("return MESSAGES[1]")).toContain("Bob");
  });
});

describe("a creature the game hides", () => {
  it("does not stop the drop list: each drop is noted once", () => {
    const s = start(`
      NS.isOfficer = function() return true end; NS.playerName = function() return "Ann" end
      DB = {}; NS.getDb = function() return DB end; NS.getSettings = function() return {} end
      function IsInRaid() return true end
      LINKS = { "|Hitem:1|h[Sword]|h", "|Hitem:2|h[Shield]|h" }
      function GetNumLootItems() return #LINKS end
      function GetLootSlotLink(slot) return LINKS[slot] end
      function GetLootSourceInfo() return hidden() end
      function GetLootSlotInfo() return nil, nil, 1, nil, 4 end`);
    load(s, "Modules/Loot.lua");
    s.run(`NS.loot.onLootEvent("LOOT_OPENED"); NS.loot.onLootEvent("LOOT_OPENED")`);
    expect(s.run("return #NS.loot.drops()")).toBe("2");
    expect(s.run(`local t = {}; for _, e in ipairs(DB.lootDrops.items) do t[#t + 1] = tostring(issecretvalue(e.key)) end; return table.concat(t, ",")`)).toBe("false,false");
  });

  it("is not put in the Boss box by the Target button", () => {
    const source = addonSource("Modules/Minimap.lua");
    const button = /at\(newButton\(page, "Target", 90, (function\(\)[\s\S]*?\n {2}end)\), page, 266, -62\)/.exec(source)?.[1];
    expect(button).toBeTruthy();
    const s = start(`ui = { bossName = { SetText = function(self, text) self.text = text end } }; ns = NS; L = NS.L
      NS.isSecret = function(v) return issecretvalue(v) == true end`);
    s.run(`press = ${checked(button!)}`);
    s.run(`press()`);
    expect(s.run("return MESSAGES[1] .. tostring(ui.bossName.text)")).toBe("Target the boss first.nil");
    s.run(`MOCK_UNITS = { target = { name = "Ragnaros" } }; press()`);
    expect(s.run("return ui.bossName.text")).toBe("Ragnaros");
    s.run(`ui.bossName.text = nil; UnitName = function() return hidden() end; press()`);
    expect(s.run("return MESSAGES[2] .. tostring(ui.bossName.text)")).toBe("The game hides this name here. Type the boss's name.nil");
  });
});
