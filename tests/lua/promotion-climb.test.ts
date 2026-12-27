import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
import { rosterPrelude } from "./roster-tools.test.js";

// 27 Dec 2026 (owner: "the button disappears after 1 of the 3 clicks so people just get promoted to mute"). These tests play the
// whole climb against a small model of the game: ranks live on a server, the client's roster is a copy that only changes when a
// roster answer arrives, the game answers at most one roster request per 10 seconds, and a promotion fires a roster event at
// once, before the new ranks are there. Time is a virtual clock that also runs C_Timer.
let s: LuaSession;
afterEach(() => s?.close());

const LADDER = '{ "Guild Master", "Co-GM", "Officer", "Raider", "Veteran", "Member", "Alt", "Mute", "Initiate" }';
const feed = (over = "") => `GuildedPromotion = { updatedAt = "2026-12-27T09:00:00Z", fromRank = "Initiate", minDays = 7, minLevel = 0,
  ready = { "Ivy-Realm" }, waiting = {} ${over} }`;

function setup(over = "", ranks = LADDER, rows = '{ name = "Ivy-Realm", rank = 8, guid = "ivy" }') {
  s = newLuaSession();
  s.run(rosterPrelude);
  s.run(String.raw`
    RANKNAMES = ${ranks}
    DB = { settings = { officerRanks = { [0] = true, [1] = true, [2] = true } } }; SAID = {}
    NS.getDb = function() return DB end
    NS.displayName = function(n) return n end
    NS.message = function(m) SAID[#SAID + 1] = m end
    NS.L = function(x) return x end
    NS.util.isForever = function() return true end
    function GuildControlGetNumRanks() return #RANKNAMES end
    function GuildControlGetRankName(i) return RANKNAMES[i] end
    ROWS = { { name = "Boss-Realm", rank = 1, guid = "boss" }, ${rows} }
    function GetGuildRosterInfo(i) local r = ROWS[i]; return r.name, RANKNAMES[r.rank + 1], r.rank, 60, "Mage", "Zone", "", "", true, nil, "MAGE", 0, 0, false, false, 0, r.guid end
    MACROS = {}; OVERRIDES = {}
    function GetMacroIndexByName(n) for i, m in ipairs(MACROS) do if m.name == n then return i end end return 0 end
    function CreateMacro(n, icon, body) MACROS[#MACROS + 1] = { name = n, body = body }; return #MACROS end
    function EditMacro(i, n, icon, body) MACROS[i].body = body end
    function GetBindingKey() return "CTRL-SHIFT-P" end
    function SetOverrideBindingMacro(owner, prio, key, name) OVERRIDES[key] = name end
    function ClearOverrideBindings() OVERRIDES = {} end
    -- the clock and the timers
    CLOCK = 1000; TIMERS = {}
    function GetServerTime() return 1800000000 + math.floor(CLOCK) end
    C_Timer = { After = function(sec, fn) TIMERS[#TIMERS + 1] = { at = CLOCK + sec, fn = fn } end }
    function ADVANCE(sec)
      local stop = CLOCK + sec
      while true do
        local best
        for i, t in ipairs(TIMERS) do if t.at <= stop and (not best or t.at < TIMERS[best].at) then best = i end end
        if not best then break end
        local t = table.remove(TIMERS, best)
        if t.at > CLOCK then CLOCK = t.at end
        t.fn()
      end
      CLOCK = stop
    end
    -- the server: a roster request is answered 0.2 s later, one per 10 s, the others are ignored without a word
    SERVER = {}; for _, r in ipairs(ROWS) do SERVER[r.name] = r.rank end
    LASTASK = -1000; ASKED = 0; ANSWER = 0.2
    function GuildRoster()
      ASKED = ASKED + 1
      if CLOCK - LASTASK < 10 then return end
      LASTASK = CLOCK
      C_Timer.After(ANSWER, function() for _, r in ipairs(ROWS) do r.rank = SERVER[r.name] end fire_event("GUILD_ROSTER_UPDATE") end)
    end
    -- /gpromote and /gdemote move one rank from the rank the CLIENT shows (seen in game, 11 Dec 2026)
    REFUSE = false; MOVES = {}
    local function slash(line)
      local cmd, who = line:match("^/(g%a+) (.+)$")
      if cmd ~= "gpromote" and cmd ~= "gdemote" then return end
      for _, r in ipairs(ROWS) do
        if r.name == who then
          MOVES[#MOVES + 1] = line
          if not REFUSE then SERVER[who] = r.rank + (cmd == "gpromote" and -1 or 1); C_Timer.After(0.05, function() fire_event("GUILD_ROSTER_UPDATE") end) end
        end
      end
    end
    local function runMacro(text)
      for line in (text or ""):gmatch("[^\n]+") do
        local fn = line:match("^/run (%w+_Done)%(%)$")
        if fn then _G[fn]() else slash(line) end
      end
    end
    local original = CreateFrame
    function CreateFrame(kind, name, ...)
      local f = original(kind, name, ...)
      f.kind = kind; f.name = name; f.text = ""; f.shown = true; f.enabled = true; f.attr = {}; f.TitleText = { SetText = function() end }
      f.SetText = function(self, v) self.text = v end; f.GetText = function(self) return self.text end
      f.Show = function(self) self.shown = true end; f.Hide = function(self) self.shown = false end; f.IsShown = function(self) return self.shown end
      f.SetEnabled = function(self, v) self.enabled = v and true or false end
      f.SetAttribute = function(self, k, v) self.attr[k] = v end
      f.CreateFontString = function() return CreateFrame("Font") end
      f.events = {}; f.RegisterEvent = function(self, event) self.events[event] = true end
      if name then _G[name] = f end
      return f
    end
    -- Only the frames that registered an event hear it, as in the game. (The harness sends every event to every frame, which
    -- hid the lost update: Promotion.lua's combat frame then forgot the pause between two updates on every roster event.)
    function fire_event(event, ...)
      for _, f in ipairs(FRAMES) do if f.events and f.events[event] and f.scripts.OnEvent then f.scripts.OnEvent(f, event, ...) end end
    end
    -- a click on one of the window's two buttons, as the game runs it
    function PRESS() local b = GuildedPromotePressButton; if b.shown and b.enabled then local i = GetMacroIndexByName(b.attr.macro); runMacro(i > 0 and MACROS[i].body or "") return true end end
    function PRESSKEY() local name = OVERRIDES["CTRL-SHIFT-P"]; if name then runMacro(MACROS[GetMacroIndexByName(name)].body) return true end end
    function PRESSALT() local b = GuildedAltPressButton; if b.shown and b.enabled then runMacro(b.attr.macrotext) return true end end
    function BUTTON(b) return (b.shown and (b.enabled and "on: " or "off: ") .. b.text) or "gone" end
    function TEXTS() local out = {} for _, f in ipairs(FRAMES) do if f.text ~= "" and f.shown ~= false then out[#out + 1] = f.text end end return table.concat(out, "|") end
    function RANK(n) return RANKNAMES[SERVER[n] + 1] end
  `);
  s.load("Modules/RosterTools.lua");
  s.load("Modules/Promotion.lua");
  s.run("NS.isOfficer = function() return true end");
  s.run(feed(over));
  s.run("NS.promotion.open(); ADVANCE(1)");
}
const button = () => s.run("return BUTTON(GuildedPromotePressButton)");
const altButton = () => s.run("return BUTTON(GuildedAltPressButton)");
const texts = () => s.run("return TEXTS()");
const rank = (name: string) => s.run(`return RANK("${name}")`);
const advance = (seconds: number) => s.run(`ADVANCE(${seconds})`);
const press = (fn = "PRESS") => expect(s.run(`return tostring(${fn}() == true)`)).toBe("true");

describe("the promote button stays until the right rank is reached (27 Dec 2026)", () => {
  it("takes a new member from Initiate through Mute and Alt to Member, one click per rank", () => {
    setup();
    expect(button()).toBe("on: Promote Ivy-Realm (3 clicks left)");
    press(); advance(0.4);
    // The game has not shown the new rank yet: the button stays in place, greyed, and says what it waits for.
    expect(rank("Ivy-Realm")).toBe("Mute");
    expect(button()).toBe("off: Waiting for the game: Ivy-Realm (2 clicks left)");
    expect(texts()).toContain("Ivy-Realm 60 - 0 days (Discord) - moving to Mute, waiting for the game");
    advance(14);
    expect(button()).toBe("on: Promote Ivy-Realm (2 clicks left)");
    expect(texts()).toContain("next: Alt");
    press(); advance(15);
    expect(rank("Ivy-Realm")).toBe("Alt");
    expect(button()).toBe("on: Promote Ivy-Realm");
    expect(texts()).toContain("next: Member");
    press(); advance(15);
    expect(rank("Ivy-Realm")).toBe("Member");
    expect(button()).toBe("gone");
    expect(s.run("return #MOVES")).toBe("3");
    advance(200);
    expect(rank("Ivy-Realm")).toBe("Member");
  });

  it("takes several members up together and keeps the one the game refused", () => {
    setup("", LADDER, '{ name = "Ivy-Realm", rank = 8, guid = "ivy" }, { name = "Ann-Realm", rank = 8, guid = "ann" }');
    s.run('GuildedPromotion.ready = { "Ivy-Realm", "Ann-Realm" }; NS.promotion.syncMacro(); NS.promotion.refresh()');
    expect(button()).toBe("on: Promote Ann-Realm and 1 more (3 clicks left)");
    press(); advance(0.4);
    expect(button()).toBe("off: Waiting for the game: Ann-Realm and 1 more (2 clicks left)");
    s.run("SERVER['Ann-Realm'] = 8"); // the game moved Ivy only
    advance(30);
    expect(texts()).toContain("still Initiate: click again");
    for (let i = 0; i < 4 && button().startsWith("on"); i++) { press(); advance(30); }
    expect([rank("Ivy-Realm"), rank("Ann-Realm")]).toEqual(["Member", "Member"]);
    expect(button()).toBe("gone");
  });

  it("asks again too where the game lets the addon change ranks itself (other WoW versions)", () => {
    setup();
    s.run(`DB.promoteTry = true; SetGuildMemberRank = function(i, r) SERVER[ROWS[i].name] = r - 1 end; NS.promotion.refresh(); ASKED = 0`);
    s.run("assert(NS.promotion.promote('Ivy-Realm')); ADVANCE(14)");
    expect(rank("Ivy-Realm")).toBe("Member");
    expect(s.run("return tostring(NS.rosterTools.plan.pending)")).toBe("nil");
    expect(s.run("return #NS.promotion.ready()")).toBe("0");
  });

  it("hears the new rank when it arrives right behind the first roster event", () => {
    setup(); advance(20); // the game takes a request again, and answers 0.15 s after the event the promotion itself fires
    press(); advance(5);
    expect(button()).toBe("on: Promote Ivy-Realm (2 clicks left)");
  });

  it("asks the game again only while a click is waiting", () => {
    setup(); advance(60);
    s.run("ASKED = 0"); advance(300);
    expect(s.run("return ASKED")).toBe("0");
    press(); advance(30);
    expect(button()).toBe("on: Promote Ivy-Realm (2 clicks left)");
    s.run("ASKED = 0"); advance(300);
    expect(s.run("return ASKED")).toBe("0");
  });

  it("offers a step the game refused again, a few times, then says to use the guild roster", () => {
    setup(); s.run("REFUSE = true");
    for (let i = 0; i < 3; i++) {
      press(); advance(1);
      expect(button()).toContain("off: Waiting for the game");
      advance(29);
      if (i < 2) { expect(button()).toBe("on: Promote Ivy-Realm (3 clicks left)"); expect(texts()).toContain("still Initiate: click again"); }
    }
    expect(button()).toBe("gone");
    expect(texts()).toContain("Tried several times; promote from the guild roster.");
    s.run("PERMISSION = false; NS.promotion.refresh()");
    expect(texts()).toContain("your guild rank cannot promote members");
    // Ten minutes later it can be tried again.
    s.run('PERMISSION = true; REFUSE = false'); advance(700); s.run('fire_event("GUILD_ROSTER_UPDATE")');
    expect(button()).toBe("on: Promote Ivy-Realm (3 clicks left)");
  });

  it("never repeats a click while the game's answer is late", () => {
    setup(); s.run("ANSWER = 9");
    press();
    for (let i = 0; i < 9; i++) { advance(1); expect(s.run("return tostring(PRESS() == true)")).toBe("false"); }
    expect(s.run("return #MOVES")).toBe("1");
    advance(20);
    expect(button()).toBe("on: Promote Ivy-Realm (2 clicks left)");
  });

  it("comes back after a fight that started right after the click", () => {
    setup();
    press(); s.run('COMBAT = true; fire_event("PLAYER_REGEN_DISABLED")'); advance(90);
    s.run('COMBAT = false; fire_event("PLAYER_REGEN_ENABLED")'); advance(15);
    expect(button()).toBe("on: Promote Ivy-Realm (2 clicks left)");
  });

  it("works with the key alone, the window closed, also after a long fight", () => {
    setup(); s.run("GuildedPromotionPanel:Hide()");
    press("PRESSKEY");
    s.run('COMBAT = true; fire_event("PLAYER_REGEN_DISABLED")'); advance(90);
    s.run('COMBAT = false; fire_event("PLAYER_REGEN_ENABLED")'); advance(15);
    expect(s.run("return NS.promotion.macroTip()")).toContain("2 presses to reach Member");
  });

  it("goes on after a reload in the middle of the climb", () => {
    setup();
    press(); advance(0.1);
    s.run("ROWS[2].rank = SERVER['Ivy-Realm']; GuildedPromotion.ready = {}; LASTASK = -1000; TIMERS = {}; FRAMES = {}");
    s.load("Modules/RosterTools.lua"); s.load("Modules/Promotion.lua");
    s.run("NS.promotion.open(); ADVANCE(2)");
    expect(button()).toBe("on: Promote Ivy-Realm (2 clicks left)");
  });

  it("follows the guild's own ranks: other names, no rank in between, or four of them", () => {
    setup("", '{ "Chef", "Officier", "Garde", "Membre", "Reroll", "Muet", "Muet 2", "Alts", "Recrue" }', '{ name = "Ivy-Realm", rank = 8, guid = "ivy" }');
    s.run('GuildedPromotion.fromRank = "Recrue"; NS.promotion.refresh()');
    for (let i = 0; i < 5; i++) { press(); advance(15); }
    expect(rank("Ivy-Realm")).toBe("Membre");
    expect(button()).toBe("gone");
    s.close();
    setup("", '{ "Guild Master", "Officer", "Raider", "Member", "Initiate" }', '{ name = "Ivy-Realm", rank = 4, guid = "ivy" }');
    press(); advance(15);
    expect(rank("Ivy-Realm")).toBe("Member");
    expect(button()).toBe("gone");
  });

  it("keeps the alert's count while a click waits, so a dismissed alert does not come back at each step", () => {
    setup();
    expect(s.run("return NS.promotion.updateAlert()")).toBe("1");
    press(); advance(0.4);
    expect(s.run("return NS.promotion.updateAlert()")).toBe("1");
  });
});

describe("the Alt button takes an alt all the way to the Alt rank (27 Dec 2026)", () => {
  const alts = ', alts = { { name = "Ann-Realm", main = "Boo" } }';
  const ann = '{ name = "Ann-Realm", rank = 8, guid = "ann" }';
  it("moves an alt from Initiate through Mute to Alt, one click per rank", () => {
    setup(alts, LADDER, ann); s.run("GuildedPromotion.ready = {}");
    advance(20); s.run("NS.promotion.refresh()"); advance(1);
    expect(altButton()).toBe("on: Move Ann-Realm to Alt");
    press("PRESSALT"); advance(0.6);
    expect(rank("Ann-Realm")).toBe("Mute");
    advance(15);
    expect(altButton()).toBe("on: Move Ann-Realm to Alt");
    press("PRESSALT"); advance(0.6);
    expect(altButton()).toContain("Ann-Realm");
    advance(15);
    expect(rank("Ann-Realm")).toBe("Alt");
    expect(altButton()).toBe("gone");
    expect(s.run("return #MOVES")).toBe("2");
  });

  it("never lifts a muted alt it did not move itself", () => {
    setup(alts, LADDER, '{ name = "Ann-Realm", rank = 7, guid = "ann" }'); advance(20);
    expect(altButton()).toBe("gone");
  });

  it("offers a refused step again well before ten minutes", () => {
    setup(alts, LADDER, ann); s.run("GuildedPromotion.ready = {}; REFUSE = true"); advance(20); s.run("NS.promotion.refresh()"); advance(1);
    press("PRESSALT"); advance(1);
    expect(altButton()).toBe("off: Waiting for the game: Ann-Realm");
    advance(29);
    expect(altButton()).toBe("on: Move Ann-Realm to Alt");
  });

  it("someone promoted as far as Mute whom the bot then names as an alt goes to Alt, not to Member and not nowhere", () => {
    setup();
    press(); advance(15);
    expect(rank("Ivy-Realm")).toBe("Mute");
    s.run('GuildedPromotion.ready = {}; GuildedPromotion.alts = { { name = "Ivy-Realm", main = "Boo" } }; NS.promotion.refresh()');
    expect(button()).toBe("gone");
    expect(altButton()).toBe("on: Move Ivy-Realm to Alt");
    press("PRESSALT"); advance(15);
    expect(rank("Ivy-Realm")).toBe("Alt");
    expect(altButton()).toBe("gone");
  });

  it("a main change gives the new main the old main's rank, even when the old main reaches Alt first", () => {
    setup(', swaps = { { to = "New-Realm", from = "Old-Realm" } }', LADDER, '{ name = "Old-Realm", rank = 4, guid = "old" }, { name = "New-Realm", rank = 8, guid = "new" }');
    for (let i = 0; i < 8 && altButton().startsWith("on"); i++) { press("PRESSALT"); advance(15); }
    expect(rank("New-Realm")).toBe("Veteran");
    expect(rank("Old-Realm")).toBe("Alt");
    expect(altButton()).toBe("gone");
  });
});
