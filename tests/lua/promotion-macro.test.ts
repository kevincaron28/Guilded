import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
import { rosterPrelude } from "./roster-tools.test.js";

// Owner's client, 9 Dec 2026: a macro the addon wrote, run from a key binding, promoted a real member on WoW Forever
// (and /gdemote put him back). In copy mode the panel keeps a GuildedPromote macro on the "Promote next" key.
let s: LuaSession;
afterEach(() => s?.close());

const RANKS = '{ "Guild Master", "Co-GM", "Officer", "Raider", "Veteran", "Member", "Alt", "Mute", "Initiate" }';
const FEED = `GuildedPromotion = { updatedAt = "2026-12-09T09:00:00Z", fromRank = "Initiate", minDays = 7, minLevel = 0,
  ready = { "Ivy-Realm", "Ann-Realm" }, waiting = {},
  steps = { { fromRank = "Member", toRank = "Veteran", minDays = 30, minLevel = 60, minRaids = 0, ready = { "Mel-Realm" }, waiting = {} } } }`;

function setup(keys = '"CTRL-SHIFT-P"') {
  s = newLuaSession();
  s.run(rosterPrelude);
  s.run(String.raw`
    RANKNAMES = ${RANKS}
    DB = {}; SAID = {}
    NS.getDb = function() return DB end
    NS.displayName = function(n) return n end
    NS.message = function(m) SAID[#SAID + 1] = m end
    NS.L = function(x) return x end
    NS.util.isForever = function() return true end
    function GuildControlGetNumRanks() return #RANKNAMES end
    function GuildControlGetRankName(i) return RANKNAMES[i] end
    ROWS = { { name = "Boss-Realm", rank = 0, guid = "boss" }, { name = "Ivy-Realm", rank = 8, guid = "ivy" }, { name = "Ann-Realm", rank = 8, guid = "ann" },
      { name = "Mel-Realm", rank = 5, guid = "mel" } }
    function GetGuildRosterInfo(i) READS = READS + 1; local r = ROWS[i]; return r.name, RANKNAMES[r.rank + 1], r.rank, 60, "Mage", "Zone", "", "", true, nil, "MAGE", 0, 0, false, false, 0, r.guid end
    MACROS = {}; OVERRIDES = {}; SLOTS = 18
    function GetMacroIndexByName(n) for i, m in ipairs(MACROS) do if m.name == n then return i end end return 0 end
    function CreateMacro(n, icon, body, perChar) if #MACROS >= SLOTS then error("full") end MACROS[#MACROS + 1] = { name = n, body = body, perChar = perChar }; return #MACROS end
    function EditMacro(i, n, icon, body) MACROS[i].body = body end
    function GetBindingKey(action) if action == "GUILDED_PROMOTE_NEXT" then return ${keys} end end
    function SetOverrideBindingMacro(owner, prio, key, name) OVERRIDES[key] = name end
    function ClearOverrideBindings() OVERRIDES = {} end
    C_Timer = { After = function(_, fn) fn() end }
  `);
  s.load("Modules/RosterTools.lua");
  s.load("Modules/Promotion.lua");
  s.run(FEED);
  s.run('CLOCK=100; fire_event("GUILD_ROSTER_UPDATE")');
  return s;
}
const body = () => s.run('local i = GetMacroIndexByName("GuildedPromote"); return i > 0 and MACROS[i].body or "none"');

describe("one-key promote macro (copy mode)", () => {
  it("points the bound key at a character macro with the next member's /gpromote lines, one per rank step", () => {
    setup();
    expect(s.run('return tostring(NS.promotion.syncMacro())')).toBe("true");
    expect(s.run('return OVERRIDES["CTRL-SHIFT-P"]')).toBe("GuildedPromote");
    expect(s.run('return tostring(MACROS[1].perChar)')).toBe("true");
    const text = body();
    expect(text.split("\n")[0]).toBe("/stopmacro [combat]");
    expect(text).toContain("/run GuildedPromoteMacro_Done()");
    const name = s.run("return NS.promotion.macroState.item.display");
    // (11 Dec 2026, seen in game) one line per member per press: a second line for the same member acts on the old rank.
    expect(text.split("\n").filter((l) => l === `/gpromote ${name}`).length).toBe(1);
    expect(s.run("return NS.promotion.macroTip()")).toContain(`Press CTRL-SHIFT-P once to promote ${name}`);
  });
  it("one press promotes every ready member that fits in the macro, like GRM's Macro Tool, then never the same member twice (11 Dec 2026)", () => {
    setup();
    s.run("NS.promotion.syncMacro()");
    const text = body();
    for (const n of ["Ivy-Realm", "Ann-Realm", "Mel-Realm"]) expect(text).toContain(`/gpromote ${n}`);
    // (11 Dec 2026, seen in game) two /gpromote lines for one member in one macro both acted on the old rank ("promoted to Mute"
    // twice), so a press moves every member exactly one rank; the next press continues once the roster shows it.
    const count = (n: string) => text.split("\n").filter((l) => l === `/gpromote ${n}`).length;
    expect([count("Ivy-Realm"), count("Ann-Realm"), count("Mel-Realm")]).toEqual([1, 1, 1]);
    // each member's lines are together, and the macro ends with the Done line
    expect(text.split("\n").slice(1, -1).map((l) => l.replace("/gpromote ", ""))).toEqual(
      text.split("\n").slice(1, -1).map((l) => l.replace("/gpromote ", "")).sort((a, b) => text.indexOf(a) - text.indexOf(b)));
    expect(text.split("\n").at(-1)).toBe("/run GuildedPromoteMacro_Done()");
    expect(text.length).toBeLessThanOrEqual(255);
    expect(s.run("return tostring(#NS.promotion.macroState.items)")).toBe("3");
    expect(s.run("return NS.promotion.macroTip()")).toMatch(/^Press CTRL-SHIFT-P once to promote .+ and 2 more\.$/);
    s.run("GuildedPromoteMacro_Done()");
    expect(s.run("return SAID[#SAID]")).toContain("Promoted with the key: ");
    for (const n of ["Ivy-Realm", "Ann-Realm", "Mel-Realm"]) expect(s.run("return SAID[#SAID]")).toContain(n);
    expect(s.run('return tostring(OVERRIDES["CTRL-SHIFT-P"])')).toBe("nil"); // nobody left: the key is the plain binding again
  });
  it("never lists a Mute or Alt member, and a second press before the roster updates promotes nobody twice", () => {
    setup();
    s.run(`ROWS[#ROWS + 1] = { name = "Mute-Realm", rank = 7, guid = "mute" }; ROWS[#ROWS + 1] = { name = "Alty-Realm", rank = 6, guid = "alty" }
      GuildedPromotion.ready = { "Ivy-Realm", "Mute-Realm", "Alty-Realm" }; CLOCK = 400; fire_event("GUILD_ROSTER_UPDATE"); NS.promotion.syncMacro()`);
    const text = body();
    expect(text).not.toContain("Mute-Realm");
    expect(text).not.toContain("Alty-Realm");
    s.run("GuildedPromoteMacro_Done()"); // roster has not changed yet: Ivy is marked, so the rebuilt macro leaves Ivy out
    expect(body()).toBe(""); // nobody left: the macro is emptied, so another press or click does nothing
    expect(s.run('return tostring(OVERRIDES["CTRL-SHIFT-P"])')).toBe("nil");
  });
  it("keeps whole members inside WoW's 255 characters and leaves the rest for the next press", () => {
    setup();
    const names = Array.from({ length: 8 }, (_, i) => `Longname${i}abcdefgh-Realm`);
    s.run(`for i, n in ipairs({ ${names.map((n) => `"${n}"`).join(", ")} }) do ROWS[#ROWS + 1] = { name = n, rank = 8, guid = "x" .. i } end
      GuildedPromotion.ready = { ${names.map((n) => `"${n}"`).join(", ")} }; GuildedPromotion.steps = nil
      CLOCK = 300; fire_event("GUILD_ROSTER_UPDATE"); NS.promotion.syncMacro()`);
    const first = body();
    expect(first.length).toBeLessThanOrEqual(255);
    const firstCount = Number(s.run("return tostring(#NS.promotion.macroState.items)"));
    expect(firstCount).toBeGreaterThan(0);
    expect(firstCount).toBeLessThan(8);
    for (const line of first.split("\n").filter((l) => l.startsWith("/gpromote"))) expect(first.split("\n").filter((l) => l === line).length).toBe(1); // one step per member per press
    s.run("GuildedPromoteMacro_Done()");
    const second = body();
    for (const line of second.split("\n").filter((l) => l.startsWith("/gpromote"))) expect(first).not.toContain(line);
  });
  it("uses a free default key when the officer bound none, never one the game already uses", () => {
    setup("nil");
    s.run('BOUND = { ["CTRL-SHIFT-P"] = "TOGGLEPETBOOK" }; function GetBindingAction(k) return BOUND[k] or "" end; MACROS = {}; OVERRIDES = {}');
    expect(s.run('return tostring(NS.promotion.syncMacro())')).toBe("true");
    expect(s.run('return tostring(OVERRIDES["CTRL-SHIFT-P"]) .. "/" .. tostring(OVERRIDES["ALT-SHIFT-P"])')).toBe("nil/GuildedPromote");
    s.run('DB.promoteKey = "f7"; NS.promotion.syncMacro()');
    expect(s.run('return tostring(OVERRIDES["F7"])')).toBe("GuildedPromote");
    // our own override bindings fire UPDATE_BINDINGS: no endless resync
    s.run('SYNCS = 0; local orig = NS.promotion.syncMacro; NS.promotion.syncMacro = function() SYNCS = SYNCS + 1; return orig() end; fire_event("UPDATE_BINDINGS")');
    expect(s.run("return tostring(SYNCS)")).toBe("0");
  });
  it("does nothing when every key is taken, waits for the end of combat, and falls back to copy when the macro slots are full", () => {
    setup("nil");
    s.run('function GetBindingAction() return "SOMETHING" end; MACROS = {}; OVERRIDES = {}');
    expect(s.run('return tostring(NS.promotion.syncMacro())')).toBe("false");
    expect(s.run("return tostring(#MACROS)")).toBe("0");
    s.close();
    setup();
    s.run("MACROS = {}; OVERRIDES = {}; COMBAT = true"); // the roster event already built it; start again inside combat
    expect(s.run('return tostring(NS.promotion.syncMacro())')).toBe("false");
    expect(s.run("return tostring(#MACROS)")).toBe("0");
    s.run('COMBAT = false; fire_event("PLAYER_REGEN_ENABLED")');
    expect(s.run('return tostring(OVERRIDES["CTRL-SHIFT-P"])')).toBe("GuildedPromote");
    s.close();
    setup();
    s.run("MACROS = {}; SLOTS = 0");
    expect(s.run('return tostring(NS.promotion.syncMacro())')).toBe("false");
    expect(s.run("return NS.promotion.macroTip()")).toContain("No free character macro slot");
  });
  it("with nobody ready, the key moves the new members in the Alt rank up to Initiate (the guild's current layout)", () => {
    setup();
    s.run(String.raw`RANKNAMES = { "Guild Master", "Co-GM", "Officer", "Veteran", "Member", "Initiate", "Alt" }
      ROWS = { { name = "Boss-Realm", rank = 0, guid = "boss" }, { name = "Bec-Realm", rank = 6, guid = "bec" }, { name = "Doug-Realm", rank = 5, guid = "doug" } }
      GuildedPromotion = { updatedAt = "2026-12-09T09:00:00Z", fromRank = "Initiate", minDays = 7, minLevel = 0, ready = {},
        waiting = { { name = "Doug-Realm", daysLeft = 0, reason = "voice:0:180" } }, newMembers = { { name = "Bec-Realm", days = 1 } } }
      MACROS = {}; OVERRIDES = {}; CLOCK = 500; fire_event("GUILD_ROSTER_UPDATE")`);
    expect(s.run("return tostring(NS.promotion.syncMacro())")).toBe("true");
    expect(body()).toContain("/gpromote Bec-Realm");
    expect(s.run("return NS.promotion.text()")).toContain("Nobody is ready to promote yet.");
  });
  it("finishes a climb through Mute and Alt one press at a time, even after a step typed by hand (12 Dec 2026)", () => {
    setup();
    // Zendor, ready in Initiate: three ranks to Member (Initiate -> Mute -> Alt -> Member), one /gpromote per press.
    s.run(`GuildedPromotion.ready = { "Ivy-Realm" }; GuildedPromotion.steps = nil; CLOCK = 400; fire_event("GUILD_ROSTER_UPDATE"); NS.promotion.syncMacro()`);
    expect(body()).toContain("/gpromote Ivy-Realm");
    expect(s.run("return NS.promotion.macroTip()")).toBe("Press CTRL-SHIFT-P to promote Ivy-Realm: 3 presses to reach Member, the key stays ready between them.");
    // The officer typed the first step by hand: Ivy is in Mute, the bot no longer lists her, no key press marked her.
    s.run(`ROWS[2].rank = 7; GuildedPromotion.ready = {}; CLOCK = 800; fire_event("GUILD_ROSTER_UPDATE"); NS.promotion.syncMacro()`);
    expect(body()).toContain("/gpromote Ivy-Realm");
    expect(s.run("return NS.promotion.macroTip()")).toContain("2 presses to reach Member");
    s.run("GuildedPromoteMacro_Done()");
    expect(body()).toBe(""); // roster not updated yet: never a second step for the same rank
    s.run('ROWS[2].rank = 6; CLOCK = 800.6; fire_event("GUILD_ROSTER_UPDATE")'); // re-armed within a second of the press
    expect(body()).toContain("/gpromote Ivy-Realm");
    s.run('GuildedPromoteMacro_Done(); ROWS[2].rank = 5; CLOCK = 802; fire_event("GUILD_ROSTER_UPDATE")');
    expect(body()).not.toContain("Ivy-Realm"); // Member: done, never past it
  });
  it("never offers a known alt in the Alt rank, nor someone the bot never listed ready", () => {
    setup();
    s.run(`ROWS[#ROWS + 1] = { name = "Zed-Realm", rank = 7, guid = "zed" }; GuildedPromotion.ready = {}; GuildedPromotion.steps = nil
      CLOCK = 400; fire_event("GUILD_ROSTER_UPDATE"); NS.promotion.syncMacro()`);
    expect(body()).not.toContain("Zed-Realm");
  });
  it("offers a Fix that demotes a member Guilded pushed past the rank asked for, and stops at that rank (12 Dec 2026)", () => {
    setup();
    s.run(`GuildedPromotion.ready = { "Ivy-Realm" }; GuildedPromotion.steps = nil; CLOCK = 400; fire_event("GUILD_ROSTER_UPDATE"); NS.promotion.syncMacro()`);
    s.run("GuildedPromoteMacro_Done()"); // Ivy marked: Initiate -> Member
    s.run('ROWS[2].rank = 4; CLOCK = 800; fire_event("GUILD_ROSTER_UPDATE"); NS.promotion.syncMacro()'); // an extra line typed: Veteran
    expect(body()).toContain("/gdemote Ivy-Realm");
    expect(body()).not.toContain("/gpromote Ivy-Realm");
    expect(s.run("return NS.promotion.macroTip()")).toBe("Press CTRL-SHIFT-P to move Ivy-Realm back down to Member.");
    s.run('GuildedPromoteMacro_Done(); ROWS[2].rank = 5; CLOCK = 801; fire_event("GUILD_ROSTER_UPDATE"); NS.promotion.syncMacro()');
    expect(body()).not.toContain("Ivy-Realm"); // at Member: the row and the button are gone
  });
  it("can be turned off, and stays off where the direct path is allowed", () => {
    setup();
    s.run("DB.promoteMacro = false");
    expect(s.run('return tostring(NS.promotion.syncMacro())')).toBe("false");
    s.run("DB.promoteMacro = nil; NS.util.isForever = function() return false end");
    expect(s.run('return tostring(NS.promotion.syncMacro())')).toBe("false");
  });
});
