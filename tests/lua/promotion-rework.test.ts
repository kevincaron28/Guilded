import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
import { rosterPrelude } from "./roster-tools.test.js";
import { ALT_RANK_NAMES } from "../../src/services/promotion.js";

// 16 Nov 2026 promotions rework: the bot's rule decides, officers click, the Alt rank is never touched.
let s: LuaSession;
afterEach(() => s?.close());

const FEED = (over = "") => `GuildedPromotion = { updatedAt = "2026-11-16T12:00:00Z", fromRank = "Initiate", minDays = 7, minLevel = 20,
  ready = { "Amy-Realm", "Bob-Realm" }, waiting = { { name = "Dee-Realm", daysLeft = 3 } }, linked = { "Amy-Realm", "Bob-Realm", "Dee-Realm", "Cy-Realm" } ${over} }`;

// Ranks 0-5: Guild Master, Officer, Veteran, Member, Initiate, Alt. Boss (you) is rank 0; Amy, Bob and Dee are Initiates, Cy is an Alt.
function setup(feed: string | null = FEED(), ranks = '{ "Guild Master", "Officer", "Veteran", "Member", "Initiate", "Alt" }') {
  s?.close();
  s = newLuaSession();
  s.run(rosterPrelude);
  s.run(String.raw`
    RANKNAMES = ${ranks}
    DB = {}
    NS.getDb = function() return DB end
    NS.displayName = function(n) return n end
    NS.message = function(m) MESSAGES = MESSAGES or {}; MESSAGES[#MESSAGES + 1] = m end
    NS.L = function(x) return x end
    function GuildControlGetNumRanks() return #RANKNAMES end
    function GuildControlGetRankName(i) return RANKNAMES[i] end
    ROWS = { { name = "Boss-Realm", rank = 0, guid = "boss", public = "", officer = "" },
      { name = "Amy-Realm", rank = 4, guid = "amy", public = "", officer = "" }, { name = "Bob-Realm", rank = 4, guid = "bob", public = "", officer = "" },
      { name = "Cy-Realm", rank = 5, guid = "cy", public = "", officer = "" }, { name = "Dee-Realm", rank = 4, guid = "dee", public = "", officer = "" } }
    LEVELS = {}
    function GetGuildRosterInfo(i) READS = READS + 1; local r = ROWS[i]; return r.name, RANKNAMES[r.rank + 1], r.rank, LEVELS[r.name] or 30, "Mage", "Zone", r.public, r.officer, true, nil, "MAGE", 0, 0, false, false, 0, r.guid end
    -- Frames that remember their text and shown state.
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
    function FRAME(name) for _, f in ipairs(FRAMES) do if f.text == name or (f.shown and f.text:find(name, 1, true)) then return f end end end
  `);
  s.load("Modules/RosterTools.lua");
  s.load("Modules/Promotion.lua");
  s.load("Modules/OfficerNotes.lua");
  s.run('NS.promotion.directAllowed=function() return true end; NS.util.gameEdition=function() return EDITION end; NS.util.address=function(n) return n end');
  if (feed) s.run(feed);
  return s;
}
const roster = (clock = 100) => s.run(`CLOCK=${clock}; fire_event("GUILD_ROSTER_UPDATE")`);
const calls = () => s.run("local out={} for i,c in ipairs(CALLS) do out[i]=tostring(c[1]) end return table.concat(out,'|')");
const ready = () => s.run("local r=NS.promotion.ready(); local out={} for i,x in ipairs(r) do out[i]=x.name end return table.concat(out,'|')");
// The roster confirms Amy's promotion: she is now a Member.
const confirm = (row: number, rank: number, clock: number) => s.run(`ROWS[${row}].rank=${rank}; CLOCK=${clock}; fire_event("GUILD_ROSTER_UPDATE")`);

describe("only the bot's ready list is offered", () => {
  it("offers ready members at the starting rank, never a linked-only or waiting member", () => {
    setup(); roster();
    expect(ready()).toBe("Amy-Realm|Bob-Realm"); // Dee waits, Cy is in `linked` but is an Alt: neither is offered
    expect(s.run("local w=NS.promotion.waiting(); return #w..':'..w[1].display..':'..w[1].daysLeft")).toBe("1:Dee-Realm:3");
  });
  it("matches the rank by name: a listed member at another rank is not offered, whatever the rank index", () => {
    setup(); roster();
    s.run("ROWS[3].rank = 3"); // Bob became a Member (index 3): still listed as ready by a stale feed
    roster(110);
    expect(ready()).toBe("Amy-Realm");
    // The starting rank is not the lowest index here: Initiate is index 4 of 0-5. A Member (3) is never taken for it.
    expect(s.run("return NS.promotion.rule().fromRank")).toBe("Initiate");
  });
  it("applies the bot's minimum level to the in-game level", () => {
    setup(); roster();
    s.run('LEVELS["Bob-Realm"] = 12');
    roster(110);
    expect(ready()).toBe("Amy-Realm");
  });
  it("falls back to the local rule (days seen on this roster) when the officer has no bot list", () => {
    setup(null); roster();
    s.run("DB.rankSince = { ['Amy-Realm'] = { rank = 'Initiate', since = 1800000000 - 9 * 86400 } }");
    expect(ready()).toBe("Amy-Realm");
    expect(s.run("return NS.promotion.rule().minDays")).toBe("7");
    expect(s.run("local n = NS.promotion.updateAlert(); return n")).toBe("0"); // no alert without the bot's list
  });
});

describe("nothing is promoted without a click", () => {
  it("shows the alert on roster events but never sends a promotion by itself", () => {
    setup(); roster();
    for (let t = 110; t < 400; t += 10) roster(t);
    s.run("for _, f in ipairs(FRAMES) do if f.scripts.OnUpdate then f.scripts.OnUpdate(f, 5) end end");
    expect(calls()).toBe("");
    expect(s.run("return tostring(NS.officerNotes.tick)")).toBe("nil"); // the 2 s promoter is gone
    expect(s.run('local a = FRAME("2 ready to promote"); return tostring(a ~= nil and a.shown)')).toBe("true");
  });
  it("the alert opens the panel and right-click hides it until someone new is ready", () => {
    setup(); roster();
    s.run('FRAME("2 ready to promote").scripts.OnClick(nil, "RightButton")');
    expect(s.run('return tostring(FRAME("2 ready to promote") ~= nil and FRAME("2 ready to promote").shown)')).toBe("false");
    roster(200);
    expect(s.run('return tostring(FRAME("2 ready to promote").shown)')).toBe("false");
    s.run("ROWS[3].rank = 3"); roster(300); // Bob promoted elsewhere: fewer ready, stays hidden
    expect(s.run('return tostring(FRAME("2 ready to promote").shown)')).toBe("false");
    s.run('GuildedPromotion.ready = { "Amy-Realm", "Bob-Realm", "Dee-Realm" }; GuildedPromotion.waiting = {}; ROWS[3].rank = 4'); roster(400); // Bob back, Dee new: 3 > 1
    expect(s.run('return tostring(FRAME("3 ready to promote").shown)')).toBe("true");
    s.run('FRAME("3 ready to promote").scripts.OnClick(nil, "LeftButton")');
    expect(s.run('return tostring(FRAME("Promote next") ~= nil)')).toBe("true");
    expect(calls()).toBe("");
  });
  it("the alert has an X: it hides until someone new is ready, and never opens the panel", () => {
    setup(); roster();
    expect(s.run('return tostring(FRAME("2 ready to promote").shown)')).toBe("true");
    s.run('FRAME("X").scripts.OnClick()');
    expect(s.run('return tostring(FRAME("2 ready to promote").shown)')).toBe("false");
    expect(s.run('return tostring(FRAME("Promote next") ~= nil)')).toBe("false");
    roster(300); // same count: stays hidden
    expect(s.run('return tostring(FRAME("2 ready to promote").shown)')).toBe("false");
    s.run("ROWS[3].rank = 3"); roster(400); // one fewer ready: still hidden
    expect(s.run('return tostring(FRAME("2 ready to promote").shown)')).toBe("false");
    s.run('GuildedPromotion.ready = { "Amy-Realm", "Dee-Realm" }; GuildedPromotion.waiting = {}'); roster(500); // Dee is new: 2 > 1, back with its X
    expect(s.run('return tostring(FRAME("2 ready to promote").shown)')).toBe("true");
    expect(s.run('return tostring(FRAME("X") ~= nil)')).toBe("true");
  });
  it("a dismissed alert stays hidden after combat and after a reload (owner, 8 Dec 2026)", () => {
    setup(); roster();
    s.run('FRAME("X").scripts.OnClick()');
    s.run('COMBAT = true; fire_event("PLAYER_REGEN_DISABLED")'); roster(200); // a roster event during combat reads 0
    s.run('COMBAT = false; fire_event("PLAYER_REGEN_ENABLED")'); roster(300);
    expect(s.run('return tostring(FRAME("2 ready to promote").shown)')).toBe("false");
    expect(s.run("return tostring(DB.promoAlertDismissed)")).toBe("2");
    // /reload: a fresh addon with the same saved DB keeps the dismissal.
    s.run("local saved = DB; RELOAD_DB = saved");
    setup(); s.run("DB = RELOAD_DB"); roster();
    expect(s.run('local a = FRAME("ready to promote"); return tostring(a ~= nil and a.shown)')).toBe("false");
  });
  it("the officer switch turns the alert off and keeps its saved key", () => {
    setup(); roster();
    s.run('NS.officerNotes.command({"officer","auto","promote","off"})');
    expect(s.run("return tostring(DB.officerAuto.off.promote)")).toBe("true");
    expect(s.run('return tostring(FRAME("2 ready to promote").shown)')).toBe("false");
    expect(s.run("return NS.promotion.updateAlert()")).toBe("0");
  });
});

describe("one click, one promotion, verified before it counts", () => {
  it("steps through one member per click: the next waits for the roster to confirm the last", () => {
    setup(); roster();
    expect(s.run("local ok, msg = NS.promotion.promoteNext(); return tostring(ok)")).toBe("true");
    expect(calls()).toBe("Amy-Realm");
    expect(s.run("local ok, msg = NS.promotion.promoteNext(); return tostring(ok) .. ':' .. msg")).toBe("false:Wait for the roster to confirm the previous promotion.");
    expect(calls()).toBe("Amy-Realm");
    confirm(2, 3, 110); // verified
    expect(s.run("local ok = NS.promotion.promoteNext(); return tostring(ok)")).toBe("true");
    expect(calls()).toBe("Amy-Realm|Bob-Realm");
  });
  it("marks a member promoted only after the roster verified it", () => {
    setup(); roster();
    s.run("NS.promotion.promoteNext()");
    expect(s.run("return tostring(next(DB.officerAuto and DB.officerAuto.promoted or {}))")).toBe("nil");
    confirm(2, 3, 110);
    expect(s.run("return tostring(DB.officerAuto.promoted['Amy-Realm'] ~= nil)")).toBe("true");
    expect(s.run("return DB.officerAuto.log[1].kind")).toBe("promote");
  });
  it("a refused or unverified attempt is not remembered and can be retried, a bounded number of times", () => {
    setup(); roster();
    s.run("GuildPromote = function() error('refused') end");
    expect(s.run("local ok = NS.promotion.promoteNext(); return tostring(ok)")).toBe("false");
    expect(s.run("return tostring(next(DB.officerAuto and DB.officerAuto.promoted or {}))")).toBe("nil");
    s.run("GuildPromote = function(n) CALLS[#CALLS + 1] = { n } end");
    expect(s.run("local ok = NS.promotion.promoteNext(); return tostring(ok)")).toBe("true"); // retried: Amy again
    expect(calls()).toBe("Amy-Realm");
    // Never verified (the roster does not change): it times out, stays unremembered, and three tries are the limit.
    roster(120);
    expect(s.run("return tostring(next(DB.officerAuto and DB.officerAuto.promoted or {}))")).toBe("nil");
    expect(s.run("local ok = NS.promotion.promoteNext(); return tostring(ok)")).toBe("true"); // third try
    roster(140);
    roster(160);
    expect(s.run("local item = NS.promotion.ready()[1]; return item.name .. ':' .. tostring(item.exhausted)")).toBe("Amy-Realm:true");
    expect(s.run("local n = NS.promotion.actionable(); return n")).toBe("1"); // Amy no longer counts for the alert
    expect(s.run("local ok = NS.promotion.promoteNext(); return tostring(ok)")).toBe("true"); // Bob is next
    expect(calls()).toBe("Amy-Realm|Amy-Realm|Bob-Realm");
  });
  it("a game refusal (blocked action) is remembered per client build and stops the offers", () => {
    setup(); roster();
    s.run("NS.promotion.promoteNext(); NS.rosterTools.onBlocked()");
    // After a refusal the panel is in copy mode: the next press copies the game command and calls nothing.
    expect(s.run("local ok, msg = NS.promotion.promoteNext(); return tostring(ok)")).toBe("true");
    expect(calls()).toBe("Amy-Realm");
  });
});

describe("the panel", () => {
  it("shows the bot's rule, ready rows, waiting rows and the step-through button", () => {
    setup(); roster();
    s.run("NS.promotion.open()");
    const texts = s.run("return TEXTS()");
    expect(texts).toContain("Rule: rank Initiate for 7+ days, level 20+.");
    expect(texts).toContain("Amy-Realm");
    expect(texts).toContain("Dee-Realm - waiting (3 days left)");
    expect(texts).toContain("Promote next (2 left)");
  });
  it("refreshes on a roster event while it is open", () => {
    setup(); roster();
    s.run("NS.promotion.open()");
    s.run("ROWS[3].rank = 3"); roster(110); // Bob left the starting rank
    const texts = s.run("return TEXTS()");
    expect(texts).toContain("Promote next (1 left)");
    expect(texts).not.toContain("Bob-Realm -");
  });
  it("Promote next from the panel runs one promotion inside the click", () => {
    setup(); roster();
    s.run("NS.promotion.open()");
    s.run('FRAME("Promote next").scripts.OnClick()');
    expect(calls()).toBe("Amy-Realm");
  });
});

describe("the Alt rank is never promoted", () => {
  it("skips a listed member whose rank is an alt rank, and refuses a direct promote", () => {
    setup(FEED()); roster();
    expect(ready()).not.toContain("Cy-Realm");
    expect(s.run('local ok, msg = NS.promotion.promote("Cy-Realm"); return tostring(ok) .. ":" .. msg')).toBe("false:Alts are never promoted.");
    expect(calls()).toBe("");
    // Even when the bot lists Cy as ready and the rule starts at the Alt rank.
    setup(FEED().replace('fromRank = "Initiate"', 'fromRank = "Alt"').replace('"Bob-Realm" }', '"Bob-Realm", "Cy-Realm" }')); roster();
    expect(ready()).toBe("");
  });
  // 17 Nov 2026 root cause: the guild keeps Alt (index 5) directly above Initiate (index 6). The old check read the rank
  // one step up and dropped every Initiate ("Nobody is ready"). The promotion now skips the alt rank and lands on Member.
  const ALT_ABOVE = '{ "Guild Master", "Officer", "Veteran", "Member", "Member", "Alt", "Initiate" }';
  const altAbove = () => {
    setup(FEED(), ALT_ABOVE);
    s.run('ROWS[2].rank = 6; ROWS[3].rank = 6; ROWS[4].rank = 5; ROWS[5].rank = 6');
    roster();
  };
  it("lists Initiates when the rank above them is an alt rank, and promotes past it (never into it)", () => {
    altAbove();
    expect(ready()).toBe("Amy-Realm|Bob-Realm");
    s.run('C_GuildInfo={SetGuildRankOrder=function() RANKORDER = true end}; SetGuildMemberRank=function(i,r) CALLS[#CALLS+1]={i,r} end');
    expect(s.run('local ok = NS.promotion.promote("Amy-Realm"); return tostring(ok)')).toBe("true");
    expect(s.run('return CALLS[1][1]..":"..CALLS[1][2]')).toBe("2:5"); // roster index 2; default base 1: rank number = rank index 4 + 1, the Member rank above Alt
    expect(s.run("return tostring(RANKORDER)")).toBe("nil"); // SetGuildRankOrder is never called
  });
  it("offers nothing it cannot do: a client that can only promote one step refuses to skip the alt rank", () => {
    altAbove();
    expect(s.run('local ok = NS.promotion.promote("Amy-Realm"); return tostring(ok)')).toBe("false");
    expect(calls()).toBe("");
  });
  it("explains an empty list with /guilded promote why", () => {
    altAbove();
    s.run("NS.isOfficer = function() return true end; MESSAGES = {}; NS.commandHandlers.promote({ 'promote', 'why' })");
    const out = s.run("return table.concat(MESSAGES, '|')");
    expect(out).toContain("Promote check, rank Initiate: 5 roster rows, 2 at another rank, 0 you, 0 alt rank, 0 with no rank to move up to.");
    expect(out).toContain("Discord list: 2 names, 0 not found in the roster. Of 3 at the rank: 1 not on the list, 2 ready.");
    s.run("NS.isOfficer = function() return false end; MESSAGES = {}; NS.commandHandlers.promote({ 'promote', 'why' })");
    expect(s.run("return table.concat(MESSAGES, '|')")).toBe("Officers only.");
  });
  it("the key binding promotes the next ready member, prints the result and does nothing in combat", () => {
    altAbove();
    s.run("NS.isOfficer = function() return true end; MESSAGES = {}; SetGuildMemberRank=function(i,r) CALLS[#CALLS+1]={i,r} end");
    expect(s.run("return type(GuildedPromoteNext_OnKey) .. ':' .. BINDING_NAME_GUILDED_PROMOTE_NEXT")).toBe("function:Promote next ready member");
    s.run("COMBAT = true; GuildedPromoteNext_OnKey()");
    expect(calls()).toBe("");
    expect(s.run("return MESSAGES[#MESSAGES]")).toBe("Promote next: not while in combat.");
    s.run("COMBAT = false; CLOCK = 101; fire_event('GUILD_ROSTER_UPDATE'); GuildedPromoteNext_OnKey()");
    expect(s.run("return CALLS[1][1]")).toBe("2");
    expect(s.run("return MESSAGES[#MESSAGES]")).toContain("Promotion requested: Amy-Realm.");
    // A second press waits for the roster to verify the first.
    s.run("GuildedPromoteNext_OnKey()");
    expect(s.run("return #CALLS")).toBe("1");
    s.run("NS.isOfficer = function() return false end; GuildedPromoteNext_OnKey()");
    expect(s.run("return MESSAGES[#MESSAGES]")).toBe("Officers only.");
  });
  it("registers the key binding in Bindings.xml", async () => {
    const xml = (await import("node:fs")).readFileSync(new URL("../../addon/Guilded/Bindings.xml", import.meta.url), "utf8");
    expect(xml).toContain('name="GUILDED_PROMOTE_NEXT"');
    expect(xml).toContain("GuildedPromoteNext_OnKey()");
  });
  it("refuses an alt rank as the local rule's starting rank", () => {
    setup(null); roster();
    expect(s.run('return tostring(NS.promotion.setRule("Alts", 7))')).toBe("false");
    expect(s.run("return NS.promotion.rule().fromRank")).toBe("Initiate");
  });
  it("recognises alt rank names in English and French, and shares its list with the bot", () => {
    setup();
    const alt = (name: string) => s.run(`return tostring(NS.rosterTools.isAltRank("${name}"))`);
    for (const name of ["Alt", "alts", "ALT (bank)", "Alt-Bank", "Reroll", "Rerolls", "Re-roll", "R\\195\\169roll", "Twink"]) expect(alt(name)).toBe("true");
    for (const name of ["Member", "Initiate", "Altar", "Alternate", "Veteran", "Salt"]) expect(alt(name)).toBe("false");
    for (const name of ALT_RANK_NAMES) expect(alt(name)).toBe("true");
  });
});

describe("no polling", () => {
  it("only the engine's verify tick remains: no OnUpdate in the promotion modules and no periodic roster requests", () => {
    setup(); roster();
    s.run("REQUESTS = 0; GuildRoster = function() REQUESTS = REQUESTS + 1 end; for _, f in ipairs(FRAMES) do if f.scripts.OnUpdate then f.scripts.OnUpdate(f, 30) end end");
    expect(s.run("return REQUESTS")).toBe("0");
    expect(calls()).toBe("");
  });
});

describe("manual helper and the alt rank in the way (19 Nov 2026)", () => {
  const ALT_ABOVE = '{ "Guild Master", "Officer", "Veteran", "Member", "Alt", "Initiate" }';
  const rows = 'ROWS[2].rank=5; ROWS[3].rank=5; ROWS[4].rank=4; ROWS[5].rank=5';
  it("without SetGuildMemberRank, never calls the one-step promote into an alt rank (manual mode)", () => {
    setup(FEED(), ALT_ABOVE); s.run(rows); roster();
    expect(s.run("return tostring(NS.promotion.manual(NS.promotion.ready()))")).toBe("true");
    expect(s.run("local ok, msg = NS.promotion.promote('Amy-Realm'); return tostring(ok)")).toBe("false");
    expect(s.run("local ok = NS.promotion.promoteNext(); return tostring(ok)")).toBe("true"); // copies /gpromote, calls nothing
    s.run("GuildedPromoteNext_OnKey()");
    expect(calls()).toBe("");
  });
  it("the engine itself refuses a one-step promote into an alt rank", () => {
    setup(FEED(), ALT_ABOVE); s.run(rows); roster();
    s.run("NS.isOfficer = function() return true end");
    expect(s.run(String.raw`local p = NS.rosterTools.preview("character\taction\tvalue\nAmy-Realm\tpromote\t"); return tostring(p.blocked)`)).toBe("true");
    expect(calls()).toBe("");
  });
  it("with SetGuildMemberRank an alt rank in the way is skipped in one click: no manual mode", () => {
    setup(FEED(), ALT_ABOVE); s.run(rows); roster();
    s.run("SetGuildMemberRank=function(i,r) CALLS[#CALLS+1]={i,r} end; NS.isOfficer=function() return true end");
    expect(s.run("return tostring(NS.promotion.manual(NS.promotion.ready()))")).toBe("false");
    expect(s.run("return tostring((NS.promotion.promote('Amy-Realm')))")).toBe("true");
    expect(s.run("return CALLS[1][1]..':'..CALLS[1][2]")).toBe("2:4"); // Member (index 3) sits above Alt (index 4): rank number 4 with base 1
  });
  it("a landing at the wrong rank stops further promotions and falls back to manual mode", () => {
    setup(FEED(), ALT_ABOVE); s.run(rows); roster();
    s.run("SetGuildMemberRank=function(i,r) CALLS[#CALLS+1]={i,r} end; NS.isOfficer=function() return true end");
    s.run("assert(NS.promotion.promote('Amy-Realm')); ROWS[2].rank = 1; CLOCK=101; fire_event('GUILD_ROSTER_UPDATE')");
    expect(s.run("return tostring(NS.promotion.manual())")).toBe("true");
    expect(s.run("return tostring((NS.promotion.promote('Bob-Realm')))")).toBe("false");
  });
  const calibrate = () => {
    setup(FEED(), ALT_ABOVE); s.run(rows); roster();
    s.run("SetGuildMemberRank=function(i,r) CALLS[#CALLS+1]={i,r} end; NS.isOfficer=function() return true end; MESSAGES={}");
  };
  it("base 1 by default; a promotion that lands on target confirms the base", () => {
    calibrate();
    expect(s.run("local b, c = NS.rosterTools.rankBase(); return b .. ':' .. tostring(c)")).toBe("1:false");
    s.run("assert(NS.promotion.promote('Amy-Realm')); ROWS[2].rank = 3; CLOCK=101; fire_event('GUILD_ROSTER_UPDATE')");
    expect(s.run("local b, c = NS.rosterTools.rankBase(); return b .. ':' .. tostring(c)")).toBe("1:true");
  });
  it("one rank low switches to base 0, prints one line and waits for another click (no retry)", () => {
    calibrate();
    s.run("assert(NS.promotion.promote('Amy-Realm')); assert(CALLS[1][2] == 4); ROWS[2].rank = 4; CLOCK=101; fire_event('GUILD_ROSTER_UPDATE')");
    expect(s.run("local b, c = NS.rosterTools.rankBase(); return b .. ':' .. tostring(c)")).toBe("0:false");
    expect(s.run("return #CALLS")).toBe("1");
    expect(s.run("return MESSAGES[#MESSAGES]")).toContain("landed one rank low");
    expect(s.run("return tostring(NS.promotion.manual())")).toBe("false");
    s.run("CLOCK=102; fire_event('GUILD_ROSTER_UPDATE'); assert(NS.promotion.promote('Bob-Realm'))");
    expect(s.run("return CALLS[2][1]..':'..CALLS[2][2]")).toBe("3:3"); // base 0: rank index 3
  });
  it("one rank high is a hard stop: manual mode, base unchanged", () => {
    calibrate();
    s.run("assert(NS.promotion.promote('Amy-Realm')); ROWS[2].rank = 2; CLOCK=101; fire_event('GUILD_ROSTER_UPDATE')");
    expect(s.run("return tostring(NS.promotion.manual())")).toBe("true");
    expect(s.run("return tostring((NS.rosterTools.rankBase()))")).toBe("1");
    expect(s.run("return tostring((NS.promotion.promote('Bob-Realm')))")).toBe("false");
  });
  it("/guilded promote test prints the call and makes none", () => {
    setup(FEED(), ALT_ABOVE); s.run(rows); roster();
    s.run("SetGuildMemberRank=function(i,r) CALLS[#CALLS+1]={i,r} end; NS.isOfficer=function() return true end; MESSAGES={}");
    s.run("NS.commandHandlers.promote({ 'promote', 'test', 'Amy-Realm' })");
    expect(s.run("return table.concat(MESSAGES, '|')")).toContain("Would call: SetGuildMemberRank(2, 4)");
    expect(calls()).toBe("");
  });
  it("shows a manual panel when this client refused rank changes: no promote buttons, copy name and open roster", () => {
    setup(); roster();
    s.run('DB.rosterBlocked = { rank = tostring(select(2, GetBuildInfo()) or "?") }');
    s.run('NS.promotion.open()');
    expect(s.run("return tostring(NS.promotion.manual())")).toBe("true");
    const texts = s.run("return TEXTS()");
    expect(texts).toContain("Copy next command");
    expect(texts).toContain("Copy command");
    expect(texts).not.toContain("Promote next");
    s.run('COPIED=nil; NS.showCopyText=function(t) COPIED=t end; FRAME("Copy command").scripts.OnClick()');
    expect(s.run("return COPIED")).toMatch(/^[/]gpromote (Amy|Bob)/);
    expect(calls()).toBe("");
  });
  it("the panel sits above the Roster admin window and shows the rule from the feed", () => {
    setup(FEED(', minVoice = 180, requireLink = true')); roster();
    s.run("NS.promotion.open()");
    expect(s.run("return TEXTS()")).toContain("Promotions need a linked character, 7 days at Initiate, 3 h of voice in total.");
    expect(s.run("for _, f in ipairs(FRAMES) do if f.strata == 'DIALOG' then return 'DIALOG' end end return 'none'")).toBe("DIALOG");
  });
  it("a waiting row shows the bot's reason, not 0 days left (bot feed -> companion writer -> addon text)", async () => {
    const { promotionToLua } = await import("../../companion/standings-format.mjs");
    const lua = promotionToLua({ updatedAt: "2026-11-19T12:00:00Z", fromRank: "Initiate", minDays: 7, minLevel: 0, minVoiceMinutes: 180, requireLink: true, ready: [],
      waiting: [{ name: "Dee-Realm", daysLeft: 0, reason: "voice:0:180" }, { name: "Cy-Realm", daysLeft: 0, reason: "link" }] }).join("\n");
    setup(null); s.run(lua); s.run("ROWS[4].rank = 4"); roster();
    s.run("NS.promotion.open()");
    const texts = s.run("return TEXTS()");
    expect(texts).toContain("Dee-Realm - waiting (voice 0 h 00 / 3 h 00)".replace("0 h 00 / 3 h 00", "0 min / 3 h 00"));
    expect(texts).not.toContain("0 days left");
  });
});

describe("Ready to promote layout (20 Nov 2026)", () => {
  it("keeps every row label on one line, narrower than the space left of its button when it has one, and sizes the window to its rows", () => {
    setup(); roster();
    s.run(`
      local original = CreateFrame
      function CreateFrame(kind, ...)
        local f = original(kind, ...)
        f.SetWordWrap = function(self, v) self.wrap = v end
        f.SetWidth = function(self, v) self.width = v end
        f.SetHeight = function(self, v) self.height = v end
        f.GetHeight = function(self) return self.height or 0 end
        return f
      end
      NS.promotion.open()`);
    const labels = JSON.parse(s.run(`
      local out = {}
      for _, f in ipairs(FRAMES) do if rawget(f, "wrap") == false then out[#out + 1] = tostring(rawget(f, "width")) end end
      return "[" .. table.concat(out, ",") .. "]"`));
    expect(labels.length).toBe(3); // (9.6.3) rows are made when the list needs them: Amy and Bob ready, Dee waiting
    // Labels start at x = 18 and the buttons at 366: a row with a button leaves a gap. Dee waits, without a button: that row has
    // the whole line, 542 wide (27 Dec 2026, in-game test: "waiting (38 days le...").
    for (const w of labels.slice(0, 2)) expect(Number(w) + 18).toBeLessThanOrEqual(366);
    expect(Number(labels[2])).toBeGreaterThan(480);
    expect(Number(labels[2]) + 18).toBeLessThanOrEqual(542);
    // Two ready members and one waiting: far shorter than the old fixed 12-row height (250 + 18 * 26 = 718).
    expect(Number(s.run(`local h = 9999 for _, f in ipairs(FRAMES) do local fh = rawget(f, "height"); if fh and fh > 150 and fh < h then h = fh end end return h`))).toBeLessThan(500);
  });
});

// 7 Dec 2026 (owner: "make the in-game promotion scrollable"): one scrolling list, no "+N more" cut, the same fix as the
// To invite window in 9.6.0.
describe("Ready to promote scrolls (9.6.3)", () => {
  const big = (n: number) => {
    setup(null);
    s.run(`for i = 1, ${n} do ROWS[#ROWS + 1] = { name = "M" .. i .. "-Realm", rank = 4, guid = "m" .. i, public = "", officer = "" } end
      local ready = {} for i = 1, ${n} do ready[i] = "M" .. i .. "-Realm" end
      GuildedPromotion = { updatedAt = "2026-11-16T12:00:00Z", fromRank = "Initiate", minDays = 7, minLevel = 20, ready = ready, waiting = {} }
      local original = CreateFrame
      function CreateFrame(kind, name, parent, template)
        local f = original(kind, name, parent, template)
        f.SetHeight = function(self, v) self.height = v end
        f.GetHeight = function(self) return self.height or 0 end
        if name == "GuildedPromotionPanel" then PANEL = f end
        if kind == "ScrollFrame" then
          SCROLL = f
          f.SetScrollChild = function(self, child) self.child = child end
          f.SetVerticalScroll = function(self, v) self.at = v end
          f.GetVerticalScroll = function(self) return self.at or 0 end
          f.GetVerticalScrollRange = function(self) return math.max(0, (self.child.height or 0) - (self.height or 0)) end
        end
        return f
      end`);
    roster();
    s.run("NS.promotion.open()");
  };
  it("lists every ready member in the scroll child, with no +N more line, and keeps the window short", () => {
    big(40);
    const texts = s.run("return TEXTS()");
    for (const n of [1, 12, 13, 40]) expect(texts).toContain(`M${n}-Realm`);
    expect(texts).not.toMatch(/\+\d+ more/);
    // Every row's button lives in the scroll child, and the list is taller than its view.
    expect(s.run("local n = 0 for _, f in ipairs(FRAMES) do if f.kind == 'Button' and f.text == 'Promote' and f.shown then n = n + 1 end end return n")).toBe("40");
    expect(Number(s.run("return SCROLL.child.height"))).toBeGreaterThan(Number(s.run("return SCROLL.height")));
    expect(Number(s.run("return PANEL.height"))).toBeLessThan(600);
  });
  it("scrolls by whole rows with the mouse wheel, never past either end, and keeps its place on a refresh", () => {
    big(40);
    s.run('SCROLL.scripts.OnMouseWheel(SCROLL, -1)');
    expect(s.run("return SCROLL.at")).toBe("78"); // 3 rows of 26
    s.run('for i = 1, 50 do SCROLL.scripts.OnMouseWheel(SCROLL, -1) end');
    const end = Number(s.run("return SCROLL.at"));
    expect(end).toBe(Number(s.run("return SCROLL:GetVerticalScrollRange()")));
    s.run("NS.promotion.refresh()");
    expect(Number(s.run("return SCROLL.at"))).toBe(end);
    s.run('for i = 1, 50 do SCROLL.scripts.OnMouseWheel(SCROLL, 1) end');
    expect(s.run("return SCROLL.at")).toBe("0");
  });
  it("reuses its rows: a shorter list hides the extra rows instead of making new ones", () => {
    big(30);
    const before = s.run("return #FRAMES");
    s.run("local r = GuildedPromotion.ready; for i = #r, 6, -1 do r[i] = nil end"); roster(200);
    expect(s.run("return #FRAMES")).toBe(before);
    expect(s.run("local n = 0 for _, f in ipairs(FRAMES) do if f.kind == 'Button' and f.text == 'Promote' and f.shown then n = n + 1 end end return n")).toBe("5");
  });
});

// 23 Nov 2026 (9.5.2): WoW Forever refuses addon guild actions even from a click, so the panel copies the game's own
// slash command instead of calling the rank functions.
describe("copy mode on WoW Forever (9.5.2)", () => {
  const ALT_ABOVE = '{ "Guild Master", "Officer", "Veteran", "Member", "Alt", "Initiate" }';
  const reload = () => s.load("Modules/Promotion.lua"); // a fresh module: directAllowed is the real one
  const setupCopy = (ranks?: string, extra = "") => {
    setup(FEED(), ranks); if (extra) s.run(extra); reload(); s.run("NS.util.isForever = function() return true end"); roster();
  };
  it("is the default on Forever: no rank call is ever made, the row copies /gpromote and is marked", () => {
    setupCopy();
    s.run("SetGuildMemberRank=function(i,r) CALLS[#CALLS+1]={i,r} end; GuildPromote=function(n) CALLS[#CALLS+1]={n} end; COPIED={}; NS.showCopyText=function(t) COPIED[#COPIED+1]=t end");
    expect(s.run("return tostring(NS.promotion.manual())")).toBe("true");
    expect(s.run("local ok = NS.promotion.promote('Amy-Realm'); return tostring(ok)")).toBe("false");
    s.run("NS.promotion.open()");
    expect(s.run("return TEXTS()")).toContain("Copy next command (2 left)");
    s.run('FRAME("Copy command").scripts.OnClick()');
    expect(s.run("return COPIED[1]")).toBe("/gpromote Amy-Realm");
    expect(calls()).toBe("");
    // Marked: shown as copied, the alert count drops, and the mark is saved for the next login.
    expect(s.run("return tostring(NS.promotion.ready()[1].copied) .. NS.promotion.actionable()")).toBe("true1");
    expect(s.run("return tostring(NS.getDb().promoCopied['amy-realm'] ~= nil or next(NS.getDb().promoCopied) ~= nil)")).toBe("true");
    expect(s.run("return TEXTS()")).toContain("copied, waiting");
    // After a reload (a fresh module reading the same saved table) the mark is still there.
    reload(); roster(120);
    expect(s.run("return tostring(NS.promotion.ready()[1].copied)")).toBe("true");
  });
  it("the roster confirming the new rank clears the mark; Done hides a row until then", () => {
    setupCopy();
    s.run("NS.showCopyText=function() end; local r = NS.promotion.ready(); NS.promotion.copyPromote(r[1])");
    confirm(2, 3, 130);
    expect(ready()).toBe("Bob-Realm");
    expect(s.run("return tostring(next(NS.getDb().promoCopied))")).toBe("nil");
    s.run("NS.promotion.markDone(NS.promotion.ready()[1])");
    expect(ready()).toBe("");
    expect(s.run("return NS.promotion.actionable()")).toBe("0");
  });
  it("an alt rank directly above takes two /gpromote steps; the second is offered once the member sits in the alt rank", () => {
    setupCopy(ALT_ABOVE, "ROWS[2].rank=5; ROWS[3].rank=5; ROWS[4].rank=4; ROWS[5].rank=5");
    s.run("COPIED={}; NS.showCopyText=function(t) COPIED[#COPIED+1]=t end");
    expect(s.run("local r = NS.promotion.ready()[1]; return r.steps .. ':' .. r.target")).toBe("2:3");
    expect(s.run("local ok, m = NS.promotion.copyPromote(NS.promotion.ready()[1]); return m")).toContain("2 steps");
    confirm(2, 4, 140); // the first /gpromote landed in the Alt rank
    expect(s.run("local r = NS.promotion.ready()[1]; return r.name .. ':' .. r.steps .. ':' .. tostring(r.continuing)")).toBe("Amy-Realm:1:true");
    confirm(2, 3, 150); // the second reached Member
    expect(ready()).toBe("Bob-Realm");
    expect(s.run("return tostring(NS.getDb().promoCopied['amy-realm'])")).toBe("nil");
  });
  it("the key binding copies the next command and calls nothing", () => {
    setupCopy();
    s.run("NS.isOfficer = function() return true end; COPIED={}; NS.showCopyText=function(t) COPIED[#COPIED+1]=t end; MESSAGES={}");
    s.run("GuildedPromoteNext_OnKey()");
    expect(s.run("return COPIED[1]")).toBe("/gpromote Amy-Realm");
    expect(s.run("return table.concat(MESSAGES, '|')")).toContain("/gpromote Amy-Realm");
    expect(calls()).toBe("");
  });
  it("moving an alt copies /gdemote with the step count", () => {
    setupCopy(undefined, "NS.getDb().promotionAlts = nil");
    s.run("COPIED={}; NS.showCopyText=function(t) COPIED[#COPIED+1]=t end");
    const line = s.run("local snap = NS.rosterTools.snapshot(); local row = snap.rows['cy-realm']; local l, n = NS.promotion.altCommand({ alt = { key = 'amy-realm', display = 'Amy-Realm' } }); return l .. ':' .. n");
    expect(line).toBe("/gdemote Amy-Realm:1");
  });
  it("GuildedDB.promoteTry brings the direct one-click path back", () => {
    setupCopy(undefined, "NS.getDb().promoteTry = true");
    expect(s.run("return tostring(NS.promotion.directAllowed())")).toBe("true");
    expect(s.run("return tostring(NS.promotion.manual(NS.promotion.ready()))")).toBe("false");
  });
});
