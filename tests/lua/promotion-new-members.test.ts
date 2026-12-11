import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
import { rosterPrelude } from "./roster-tools.test.js";

// 2 Dec 2026 (owner): WoW puts every invite in the lowest rank, which is Alt in Québec Gold. The bot lists those new members in
// `newMembers`; the Ready to promote window shows them in their own section with the /gpromote line to copy (WoW Forever refuses
// addon rank changes), and their days keep counting from joining after the move.
let s: LuaSession;
afterEach(() => s?.close());

const FEED = (extra = "") => `GuildedPromotion = { updatedAt = "2026-12-02T12:00:00Z", fromRank = "Initiate", minDays = 7, minLevel = 0,
  ready = {}, waiting = {}, alts = { { name = "Eve-Realm", main = "Boo" } },
  newMembers = { { name = "Nia-Realm", days = 9, ready = true }, { name = "Ola-Realm" }, { name = "Eve-Realm", days = 3 }, { name = "Tia-Realm", days = 2 },
    { name = "Mem-Realm", days = 20 }, { name = "Gone-Realm", days = 1 } } ${extra} }`;

// Québec Gold's ranks: Guild Master 0, Co-GM 1, Officer 2, Veteran 3, Member 4, Initiate 5, Alt 6. Boss (rank 0) is the officer.
const QG_RANKS = '{ "Guild Master", "Co-GM", "Officer", "Veteran", "Member", "Initiate", "Alt" }';
function setup(feed: string | null = FEED(), direct = false) {
  s?.close();
  s = newLuaSession();
  s.run(rosterPrelude);
  s.run(String.raw`
    RANKNAMES = ${QG_RANKS}
    DB = {}
    NS.getDb = function() return DB end
    NS.displayName = function(n) return n end
    NS.message = function(m) MESSAGES = MESSAGES or {}; MESSAGES[#MESSAGES + 1] = m end
    NS.L = function(x) return x end
    function GuildControlGetNumRanks() return #RANKNAMES end
    function GuildControlGetRankName(i) return RANKNAMES[i] end
    ROWS = { { name = "Boss-Realm", rank = 0, guid = "boss", public = "", officer = "" },
      { name = "Nia-Realm", rank = 6, guid = "nia", public = "", officer = "" },
      { name = "Ola-Realm", rank = 6, guid = "ola", public = "", officer = "" },
      { name = "Eve-Realm", rank = 6, guid = "eve", public = "", officer = "" },
      { name = "Tia-Realm", rank = 6, guid = "tia", public = "Alt of Boo", officer = "" },
      { name = "Mem-Realm", rank = 4, guid = "mem", public = "", officer = "" },
      { name = "Ini-Realm", rank = 5, guid = "ini", public = "", officer = "" } }
    function GetGuildRosterInfo(i) READS = READS + 1; local r = ROWS[i]; return r.name, RANKNAMES[r.rank + 1], r.rank, 30, "Mage", "Zone", r.public, r.officer, true, nil, "MAGE", 0, 0, false, false, 0, r.guid end
    SetGuildMemberRank = function(i, r) CALLS[#CALLS + 1] = { i, r } end
    local original = CreateFrame
    function CreateFrame(kind, ...)
      local f = original(kind, ...)
      f.kind = kind; f.text = ""; f.shown = true; f.TitleText = { SetText = function() end }
      f.SetText = function(self, v) self.text = v end; f.GetText = function(self) return self.text end
      f.Show = function(self) self.shown = true end; f.Hide = function(self) self.shown = false end; f.IsShown = function(self) return self.shown end
      f.SetFrameStrata = function(self, v) self.strata = v end
      f.CreateFontString = function() return CreateFrame("Font") end
      return f
    end
    function TEXTS() local out = {} for _, f in ipairs(FRAMES) do if f.text ~= "" and f.shown ~= false then out[#out + 1] = f.text end end return table.concat(out, "|") end
    function FRAME(name) for _, f in ipairs(FRAMES) do if f.shown and f.text == name then return f end end end
  `);
  s.load("Modules/RosterTools.lua");
  s.load("Modules/Promotion.lua");
  s.run(`NS.promotion.directAllowed=function() return ${direct ? "true" : "false"} end; NS.util.gameEdition=function() return EDITION end; NS.util.address=function(n) return n end; NS.isOfficer = function() return true end`);
  s.run('DB.rosterRankBase = { build = "1", base = 1, confirmed = true }');
  if (feed) s.run(feed);
  s.run('CLOCK=100; fire_event("GUILD_ROSTER_UPDATE")');
  return s;
}
const names = () => s.run("local out = {} for i, x in ipairs(NS.promotion.newMembers()) do out[i] = x.name end return table.concat(out, '|')");

describe("new members in the Alt rank", () => {
  it("lists the bot's new members still in the Alt rank, longest in the guild first; never a bot alt, a note that says alt, or a real rank", () => {
    setup();
    expect(names()).toBe("Nia-Realm|Ola-Realm");
    expect(s.run("local n = NS.promotion.newMembers()[1]; return n.target .. ':' .. n.steps .. ':' .. tostring(n.readyAfter)")).toBe("5:1:true");
    expect(s.run("return NS.promotion.newMemberText(NS.promotion.newMembers()[1])")).toBe("Nia-Realm - 9 days in the guild - ready for the next rank after the move");
    expect(s.run("return NS.promotion.newMemberText(NS.promotion.newMembers()[2])")).toBe("Ola-Realm - no Discord link");
  });
  it("is never offered for promotion itself (the rule starts at Initiate) and an old feed has no section", () => {
    setup();
    expect(s.run("return #NS.promotion.ready()")).toBe("0");
    setup(`GuildedPromotion = { fromRank = "Initiate", minDays = 7, ready = {}, waiting = {} }`);
    expect(names()).toBe("");
  });
  it("shows its own section in the window; on WoW Forever the button copies /gpromote and calls nothing", () => {
    setup(); s.run("NS.promotion.open()");
    const texts = s.run("return TEXTS()");
    expect(texts).toContain("New members in the Alt rank -> move to Initiate");
    expect(texts).toContain("Nia-Realm - 9 days in the guild");
    s.run('COPIED=nil; NS.showCopyText=function(t) COPIED=t end; FRAME("Copy command").scripts.OnClick()');
    expect(s.run("return COPIED")).toBe("/gpromote Nia-Realm");
    expect(s.run("return tostring(#CALLS)")).toBe("0");
    expect(s.run("return NS.promotion.newMemberText(NS.promotion.newMembers()[1])")).toContain("copied, waiting");
    expect(s.run("return NS.promotion.text()")).toContain("Ola-Realm - no Discord link  /gpromote Ola-Realm");
  });
  it("counts in the alert and leaves the list once the roster shows the new rank", () => {
    setup();
    expect(s.run("return tostring(NS.promotion.updateAlert())")).toBe("2");
    s.run('ROWS[2].rank = 5; CLOCK = 110; fire_event("GUILD_ROSTER_UPDATE")');
    expect(names()).toBe("Ola-Realm");
  });
  it("where the client allows rank changes, the button sets the starting rank in one reviewed call", () => {
    setup(FEED(), true); s.run("NS.promotion.open()");
    s.run('FRAME("Move up").scripts.OnClick()');
    expect(s.run("local c = CALLS[#CALLS]; return c and (c[1] .. ':' .. c[2]) or 'none'")).toBe("2:6"); // roster index 2, Initiate (5) + 1
  });
  it("keeps the joining date when a member moves out of the Alt rank; any other change starts over", () => {
    setup();
    s.run('DB.rankSince = { ["Nia-Realm"] = { rank = "Alt", since = 1000 }, ["Mem-Realm"] = { rank = "Initiate", since = 1000 } }');
    s.run('ROWS[2].rank = 5; CLOCK = 110; fire_event("GUILD_ROSTER_UPDATE"); NS.promotion.observe()');
    expect(s.run('return DB.rankSince["Nia-Realm"].rank .. ":" .. DB.rankSince["Nia-Realm"].since')).toBe("Initiate:1000");
    expect(s.run('return tostring(DB.rankSince["Mem-Realm"].since ~= 1000)')).toBe("true");
  });
  it("lists nobody once Initiate is the bottom rank: joiners land in Initiate, so an Alt-rank character is a real alt (11 Dec 2026)", () => {
    setup();
    // The owner's ladder since 9 Dec: Guild Master 0 ... Member 5, Alt 6, Mute 7, Initiate 8.
    s.run(`RANKNAMES = { "Guild Master", "Co-GM", "Officer", "Raider", "Veteran", "Member", "Alt", "Mute", "Initiate" }
      ROWS[7].rank = 8; CLOCK = 110; fire_event("GUILD_ROSTER_UPDATE")`);
    expect(names()).toBe("");
    expect(s.run("return tostring(NS.promotion.updateAlert())")).toBe("0");
    s.run("NS.promotion.open()");
    expect(s.run("return TEXTS()")).not.toContain("New members in the Alt rank");
  });
  it("key first: while the promote key holds ready members, the panel shows the key line and no copy buttons (11 Dec 2026)", () => {
    setup(`GuildedPromotion = { updatedAt = "2026-12-11T12:00:00Z", fromRank = "Initiate", minDays = 7, minLevel = 0, ready = { "Ini-Realm" }, waiting = {} }`);
    s.run(String.raw`MACROS = {}; OVERRIDES = {}
      function GetMacroIndexByName(n) for i, m in ipairs(MACROS) do if m.name == n then return i end end return 0 end
      function CreateMacro(n, icon, body) MACROS[#MACROS + 1] = { name = n, body = body }; return #MACROS end
      function EditMacro(i, n, icon, body) MACROS[i].body = body end
      function GetBindingKey(action) if action == "GUILDED_PROMOTE_NEXT" then return "CTRL-SHIFT-P" end end
      function SetOverrideBindingMacro(owner, prio, key, name) OVERRIDES[key] = name end
      function ClearOverrideBindings() OVERRIDES = {} end
      local orig2 = CreateFrame
      function CreateFrame(...) local f = orig2(...); f.attrs = {}; f.SetAttribute = function(self, k, v) self.attrs[k] = v end; return f end
      NS.promotion.open()`);
    const texts = s.run("return TEXTS()");
    expect(texts).toContain("Press CTRL-SHIFT-P to promote Ini-Realm.");
    expect(texts).not.toContain("Copy command");
    expect(texts).not.toContain("Copy next command");
    expect(s.run('return FRAME("Copy command") == nil and "none" or "found"')).toBe("none");
    // a click on the panel's secure button runs the same macro (a click is a hardware event like the key)
    expect(s.run('local p = NS.promotion.panel.press; return p and (p.attrs and p.attrs.type or "?") .. ":" .. tostring(p.shown) .. ":" .. p.text or "no button"')).toBe("macro:true:Promote Ini-Realm");
  });
  it("promotionToLua writes newMembers and drops malformed rows", async () => {
    const { promotionToLua } = await import("../../companion/standings-format.mjs");
    const lua = promotionToLua({ updatedAt: "2026-12-02T12:00:00Z", fromRank: "Initiate", minDays: 7, minLevel: 0, ready: [], waiting: [],
      newMembers: [{ name: "Nia-Realm", days: 9, ready: true }, { name: "Ola-Realm" }, { name: "Bad\nName" }, { days: 3 }, { name: "Neg-Realm", days: -1 }] }).join("\n");
    expect(lua).toContain('{ name = "Nia-Realm", days = 9, ready = true }');
    expect(lua).toContain('{ name = "Ola-Realm" }');
    expect(lua).toContain('{ name = "Neg-Realm" }');
    expect(lua).not.toContain("Bad");
    setup(null); s.run(lua);
    expect(s.run("return #GuildedPromotion.newMembers")).toBe("3");
  });
});
