import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// The guild's Hardcore graveyard and longest-alive board in game (Modules/Graveyard.lua, ROADMAP HC1): what each source may say, how
// guildmates' addons tell each other, the off switch, and the page.
const open: LuaSession[] = [];
afterEach(() => { for (const s of open.splice(0)) s.close(); });

const NOW = 1_802_000_000;

function client(name: string, extra = ""): LuaSession {
  const s = newLuaSession();
  open.push(s);
  s.run(`NOW = ${NOW}; CLOCK = 1000; ME = "${name}"; HC = true; GUILD = "Alpha-Realm"; LEVEL = 20; GHOST = false; ZONE = "Westfall"; DB = {}; OUT = {}; MSGS = {}
    function GetServerTime() return NOW end
    function GetTime() return CLOCK end
    function UnitName() return ME end
    function GetRealmName() return "Realm" end
    function UnitClass() return "Mage", "MAGE" end
    function UnitLevel() return LEVEL end
    function UnitIsDeadOrGhost() return GHOST end
    function GetRealZoneText() return ZONE end
    function IsInInstance() return INSIDE ~= nil, INSIDE and "party" or "none" end
    function GetInstanceInfo() return "Les Mortemines", "party", 1, "Normal", 5, 0, false, INSIDE end
    C_GameRules = { IsHardcoreActive = function() return HC end }
    TIMERS = {}; C_Timer = { After = function(sec, fn) TIMERS[#TIMERS + 1] = { at = CLOCK + sec, fn = fn } end }
    -- Lets this many seconds pass, running what falls due in order.
    function pass(seconds)
      local stop = CLOCK + seconds
      while true do
        local pick
        for i, t in ipairs(TIMERS) do if t.at <= stop and (not pick or t.at < TIMERS[pick].at) then pick = i end end
        if not pick then break end
        local t = table.remove(TIMERS, pick)
        NOW = NOW + math.floor(math.max(0, t.at - CLOCK)); CLOCK = math.max(CLOCK, t.at)
        t.fn()
      end
      NOW = NOW + math.floor(stop - CLOCK); CLOCK = stop
    end
    MEMBERS = { { "Ann", 30, "Duskwood", "PRIEST" }, { "Anna", 12, "Darkshore", "ROGUE" }, { "Bo", 41, "Tanaris", "WARRIOR" }, { "Cleo", 20, "Westfall", "MAGE" } }
    function GetNumGuildMembers() return #MEMBERS end
    function GetGuildRosterInfo(i) local m = MEMBERS[i]; return m[1] .. "-Realm", "Member", 3, m[2], m[4], m[3], "", "", true, 0, m[4] end
    NS = { util = {}, commandHandlers = {}, commandHelp = {},
      message = function(text) MSGS[#MSGS + 1] = text end,
      isSecret = function() return false end,
      moduleActive = function() return MODULE ~= false end,
      normalizeName = function(n) return type(n) == "string" and (n:match("^([^%-]+)") or n) or nil end,
      playerName = function() return ME end,
      isGuildMember = function(n) n = n:match("^([^%-]+)"); for _, m in ipairs(MEMBERS) do if m[1] == n then return true end end return false end,
      currentGuildKey = function() return GUILD end,
      getDb = function() return DB end }
    ${extra}`);
  s.load("Locale.lua");
  s.run(`NS.util.gameEdition = function() return "forever" end
    NS.comm.send = function(prefix, text, channel, target, guard) if #text > 255 then error("too long") end; if guard() then OUT[#OUT + 1] = text; return true end return false end
    NS.scores = { DUNGEONS = { { key = "dm", name = "Deadmines", id = 36 } } }`);
  s.load("Modules/Hardcore.lua");
  s.load("Modules/Graveyard.lua");
  s.run(`fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD")`);
  return s;
}

const out = (s: LuaSession) => { const text = s.run(`local t = table.concat(OUT, "\\n"); OUT = {}; return t`); return text ? text.split("\n") : []; };
const hear = (s: LuaSession, sender: string, text: string) => s.run(`fire_event("CHAT_MSG_ADDON", "GuildedHC", ${JSON.stringify(text)}, "GUILD", "${sender}-Realm")`);
const dead = (s: LuaSession) => s.run(`local _, d = NS.graveyard.lists(); local o = {}; for i, r in ipairs(d) do o[i] = table.concat({ r.name, r.level or "?", r.zone or "?", r.killer or "?" }, "/") end return table.concat(o, ";")`);
const alive = (s: LuaSession) => s.run(`local a = NS.graveyard.lists(); local o = {}; for i, r in ipairs(a) do o[i] = r.name .. "/" .. (r.level or "?") .. "/" .. NS.graveyard.timeText(r.sec, r.exact) end return table.concat(o, ";")`);
const death = (name: string, at: number, more = "") => `D|1|${name}|PRIEST|30|90000|1|${at}|0|${NOW - 500_000}|Duskwood|Stitches${more}`;

describe("Hardcore graveyard between guildmates", () => {
  it("carries one player's life and death to a guildmate's page", () => {
    const cleo = client("Cleo"), bo = client("Bo");
    cleo.run(`fire_event("TIME_PLAYED_MSG", 90000, 1)`);
    for (const text of out(cleo)) hear(bo, "Cleo", text);
    expect(alive(bo)).toBe("Cleo/20/1d 1h");
    // Two hours later, killed in a dungeon: its English name whatever the client's language, and the killer from the recap.
    cleo.run(`pass(7200); OUT = {}; INSIDE = 36; NS.hardcore.recapKiller = function() return "Edwin VanCleef" end; fire_event("PLAYER_DEAD"); pass(5)`);
    const told = out(cleo).filter((text) => text.startsWith("D|"));
    expect(told).toHaveLength(1);
    bo.run(`NOW = NOW + 7300`);
    hear(bo, "Cleo", told[0]!);
    expect(dead(bo)).toBe("Cleo/20/Deadmines/Edwin VanCleef");
    expect(alive(bo)).not.toContain("Cleo");
    expect(bo.run(`local _, d = NS.graveyard.lists(); return NS.graveyard.storyText(d[1])`)).toBe("Edwin VanCleef \u00b7 Deadmines \u00b7 1d 3h alive");
    // The same record on the player's own page.
    expect(dead(cleo)).toBe("Cleo/20/Deadmines/Edwin VanCleef");
  });

  it("counts the time it sees until the game says the exact one", () => {
    const s = client("Cleo");
    s.run(`pass(3720); NS.hardcore.current(false); NS.graveyard.own(NS.hardcore.current(false))`);
    expect(alive(s)).toBe("Cleo/20/1h 02m+");
    s.run(`fire_event("TIME_PLAYED_MSG", 86400, 1)`);
    expect(alive(s)).toBe("Cleo/20/1d 0h");
    s.run(`pass(3600); NS.graveyard.own(NS.hardcore.current(false))`);
    expect(alive(s)).toBe("Cleo/20/1d 1h");
  });

  it("puts the longest alive first and leaves out who was not heard of for 30 days or left the guild", () => {
    const s = client("Cleo", `MEMBERS[#MEMBERS + 1] = { "Old", 60, "", "MAGE" }`);
    hear(s, "Bo", `A|1|Bo|WARRIOR|41|5000|1|${NOW - 9000}|${NOW}`);
    hear(s, "Ann", `A|1|Ann|PRIEST|30|9000|1|${NOW - 9000}|${NOW}`);
    hear(s, "Ann", `A|1|Old|MAGE|60|900000|1|${NOW - 90 * 86_400}|${NOW - 31 * 86_400}`);
    hear(s, "Ann", `A|1|Stranger|MAGE|60|900000|1|${NOW - 9000}|${NOW}`);
    expect(alive(s)).toBe("Ann/30/2h 30m;Bo/41/1h 23m");
  });

  it("keeps the game's own death line for a member without Guilded, with what the guild roster knows", () => {
    const s = client("Cleo");
    s.run(`fire_event("HARDCORE_DEATHS", "[Anna] has been slain by a Bo Brute in Darkshore!"); fire_event("CHAT_MSG_GUILD_DEATHS", "Anna"); pass(20)`);
    expect(dead(s)).toBe("Anna/12/Darkshore/?");
    // Nobody from the guild, and me: nothing.
    s.run(`fire_event("HARDCORE_DEATHS", "Banana has died"); fire_event("HARDCORE_DEATHS", "Cleo"); pass(20)`);
    expect(dead(s)).toBe("Anna/12/Darkshore/?");
  });

  it("makes one death of the game's line and the guildmate's own report, whichever comes first", () => {
    for (const late of [false, true]) {
      const s = client("Cleo");
      const own = death("Ann", NOW + (late ? 1 : 2));
      if (!late) { s.run(`fire_event("HARDCORE_DEATHS", "Ann"); pass(3)`); hear(s, "Ann", own); s.run(`pass(30)`); }
      else { s.run(`fire_event("HARDCORE_DEATHS", "Ann"); pass(30)`); expect(dead(s)).toBe("Ann/30/Duskwood/?"); hear(s, "Ann", own); }
      expect(dead(s)).toBe("Ann/30/Duskwood/Stitches");
    }
  });

  it("lets a character's own word win, and nobody report me dead", () => {
    const s = client("Cleo");
    s.run(`pass(60)`);
    hear(s, "Bo", death("Ann", NOW - 100));
    hear(s, "Bo", death("Cleo", NOW - 100));
    expect(dead(s)).toBe("Ann/30/Duskwood/Stitches");
    hear(s, "Ann", `A|1|Ann|PRIEST|31|95000|1|${NOW - 500_000}|${NOW}`);
    expect(dead(s)).toBe("");
    expect(alive(s)).toContain("Ann/31");
    // Heard alive since: the old report does not come back from a third guildmate.
    hear(s, "Anna", death("Ann", NOW - 100));
    expect(dead(s)).toBe("");
  });

  it("keeps the first life's grave when the same name is made again", () => {
    const s = client("Cleo");
    s.run(`fire_event("PLAYER_DEAD"); pass(5); NOW = NOW + 3600; LEVEL = 1; GHOST = false; fire_event("PLAYER_LOGIN"); NS.graveyard.own(NS.hardcore.current(false))`);
    expect(dead(s)).toBe("Cleo/20/Westfall/?");
    expect(alive(s)).toContain("Cleo/1/");
    s.run(`NOW = NOW + 700; CLOCK = CLOCK + 700; fire_event("PLAYER_DEAD"); pass(5)`);
    expect(dead(s)).toBe("Cleo/1/Westfall/?;Cleo/20/Westfall/?");
    // Both lives stay in the record the companion uploads.
    expect(s.run(`local n = 0; for _ in pairs(DB.hardcore.chars) do n = n + 1 end return tostring(n)`)).toBe("2");
    const lives = () => s.run(`local n = 0; for _ in pairs(DB.hardcore.chars) do n = n + 1 end return tostring(n)`);
    // Still a ghost: the same life. Made again at level 1 minutes later, with no experience yet: a third one.
    s.run(`GHOST = true; fire_event("PLAYER_LOGIN")`);
    expect(lives()).toBe("2");
    s.run(`pass(240); GHOST = false; function UnitXP() return 0 end; fire_event("PLAYER_LOGIN"); pass(120); fire_event("PLAYER_DEAD"); pass(5)`);
    expect(lives()).toBe("3");
    expect(dead(s).split(";")).toHaveLength(3);
  });
});

describe("Hardcore graveyard for somebody who logs in later", () => {
  it("asks, gets each death once from the guild, and then both sides agree", () => {
    const newcomer = client("Cleo"), knows = client("Bo"), alsoKnows = client("Anna");
    // Heard a while ago: a row that has just gone over the channel is not sent again.
    for (const s of [knows, alsoKnows]) for (let i = 0; i < 5; i++) hear(s, "Ann", death(`Gone${String.fromCharCode(97 + i)}`, NOW - 1000 * (i + 1)));
    for (const s of [newcomer, knows, alsoKnows]) s.run(`pass(80)`);
    const question = out(newcomer).find((text) => text.startsWith("Q|"))!;
    expect(question).toBe("Q|1|0|0");
    knows.run(`OUT = {}; math.random = function(a) return a end`);
    alsoKnows.run(`OUT = {}; math.random = function(_, b) return b end`);
    hear(knows, "Cleo", question); hear(alsoKnows, "Cleo", question);
    knows.run(`pass(15)`);
    const answer = out(knows);
    expect(answer.filter((text) => text.startsWith("D|"))).toHaveLength(5);
    for (const text of answer) { hear(newcomer, "Bo", text); hear(alsoKnows, "Bo", text); }
    alsoKnows.run(`pass(35)`);
    expect(out(alsoKnows).filter((text) => text.startsWith("D|"))).toEqual([]);
    expect(dead(newcomer)).toBe(dead(knows));
    expect(newcomer.run(`return table.concat({ NS.graveyard.digest() }, "|")`)).toBe(knows.run(`return table.concat({ NS.graveyard.digest() }, "|")`));
    // Same digest: nothing about the dead is sent again.
    const again = `Q|1|${newcomer.run(`return table.concat({ NS.graveyard.digest() }, "|")`)}`;
    knows.run(`pass(1000); OUT = {}`);
    hear(knows, "Cleo", again);
    knows.run(`pass(35)`);
    expect(out(knows).filter((text) => text.startsWith("D|"))).toEqual([]);
  });

  it("refuses nonsense, and keeps the list bounded", () => {
    const s = client("Cleo");
    s.run(`pass(60)`);
    for (const text of ["D|1||PRIEST|30|1|1|1802000000|0||x|y", "D|1|Ann|PRIEST|30|1|1|9|0||x|y", `D|1|Ann|PRIEST|30|1|1|${NOW + 90_000}|0||x|y`, "D", "A|1|Ann", "Q|1|x|y", "Z|1", ""]) hear(s, "Bo", text);
    expect(dead(s)).toBe("");
    hear(s, "Bo", `D|1|Ann|priest|999|-4|1|${NOW - 5}|0||${"z".repeat(60)}|`);
    expect(s.run(`local r = DB.graveyard.dead[1]; return tostring(r.class) .. tostring(r.level) .. tostring(r.sec) .. #r.zone .. tostring(r.killer)`)).toBe("nilnilnil40nil");
    s.run(`for i = 1, 400 do NS.graveyard.addDeath({ name = "N" .. i, died = ${NOW} - i * 1000 }, 1) end`);
    expect(s.run(`return tostring(#DB.graveyard.dead)`)).toBe("300");
  });
});

describe("Hardcore graveyard off switches", () => {
  it("says and stores nothing on a character that is not Hardcore, with the part off, or in no guild", () => {
    for (const extra of ["HC = false", "MODULE = false", "GUILD = nil"]) {
      const s = client("Cleo", extra);
      s.run(`fire_event("TIME_PLAYED_MSG", 90000, 1); pass(4000); fire_event("PLAYER_DEAD"); fire_event("HARDCORE_DEATHS", "Ann"); pass(60)`);
      hear(s, "Ann", death("Ann", NOW - 5));
      expect(out(s)).toEqual([]);
      expect(s.run(`return tostring(DB.graveyard)`)).toBe("nil");
      if (extra !== "GUILD = nil") expect(s.run(`return tostring(NS.graveyard.visible())`)).toBe("false");
    }
  });

  it("/guilded hardcore off takes the character off everybody's page, and on brings it back", () => {
    const cleo = client("Cleo"), bo = client("Bo");
    cleo.run(`fire_event("TIME_PLAYED_MSG", 90000, 1)`);
    for (const text of out(cleo)) hear(bo, "Cleo", text);
    expect(alive(bo)).toContain("Cleo");
    cleo.run(`NS.commandHandlers.hardcore({ "off" })`);
    expect(alive(cleo)).toBe("");
    const told = out(cleo);
    expect(told).toEqual(["X|1"]);
    hear(bo, "Cleo", told[0]!);
    expect(alive(bo)).not.toContain("Cleo");
    // Not from a guildmate's memory, and not from the game's own line.
    hear(bo, "Ann", death("Cleo", NOW - 5));
    bo.run(`fire_event("HARDCORE_DEATHS", "Cleo"); pass(30)`);
    expect(dead(bo)).toBe("");
    cleo.run(`pass(4000)`);
    expect(out(cleo).filter((text) => !/^[XQ]\|/.test(text))).toEqual([]); // it may still ask what others know
    bo.run(`pass(4000)`);
    cleo.run(`OUT = {}; NS.commandHandlers.hardcore({ "on" })`);
    for (const text of out(cleo)) hear(bo, "Cleo", text);
    expect(alive(bo)).toContain("Cleo");
  });
});

describe("the Hardcore page", () => {
  const WIDGETS = `
    local function widget() local w = { text = "", shown = true }
      return setmetatable(w, { __index = function(_, k)
        if k == "SetText" then return function(self, t) self.text = t end end
        if k == "Show" then return function(self) self.shown = true end end
        if k == "Hide" then return function(self) self.shown = false end end
        if k == "IsShown" then return function(self) return self.shown end end
        return function() end end }) end
    PAGE = widget()
    HELP = { width = 576, at = function(w) return w end, newLabel = function() local w = widget(); return w end, newButton = function(_, text, _, fn) local w = widget(); w.text = text; w.click = fn; return w end }`;

  it("explains itself before Hardcore opens, stays out of the window, and shows an example that is never saved", () => {
    const s = client("Cleo", "HC = false");
    s.run(`NOW = 1801000000; ${WIDGETS} OPENED = {}; NS.openToolsPage = function(name) OPENED[#OPENED + 1] = name end`);
    expect(s.run(`return tostring(NS.graveyard.visible())`)).toBe("false");
    s.run(`NS.commandHandlers.graveyard({}); V = NS.graveyard.buildPage(PAGE, HELP)`);
    expect(s.run(`return table.concat(OPENED, ",") .. tostring(NS.graveyard.visible())`)).toBe("Home,Hardcoretrue");
    expect(s.run(`return V.empty.text`)).toContain("February 4, 2027");
    expect(s.run(`return tostring(V.played.shown)`)).toBe("false");
    s.run(`V.example.click()`);
    expect(s.run(`return V.summary.text`)).toContain("Example");
    expect(s.run(`return V.summary.text`)).toContain("made-up names");
    expect(s.run(`return V.dead[3].story.text`)).toContain("Hogger");
    expect(s.run(`return V.empty.text .. tostring(DB.graveyard)`)).toBe("nil");
    s.run(`V.example.click(); NOW = 1801900000; NS.graveyard.refresh()`);
    expect(s.run(`return V.empty.text`)).toContain("not a Hardcore one");
  });

  it("lists a new Hardcore guild's first character, then pages through the graves", () => {
    const s = client("Cleo");
    s.run(`${WIDGETS} NS.openToolsPage = function() end; V = NS.graveyard.buildPage(PAGE, HELP); NS.graveyard.open()`);
    expect(s.run(`return V.alive[1].name.text`)).toContain("Cleo");
    expect(s.run(`return V.deadNone.text`)).toBe("No one has fallen yet.");
    expect(s.run(`return V.alive[1].time.text .. tostring(V.played.shown) .. tostring(V.older.shown)`)).toBe("?truefalse");
    for (let i = 0; i < 9; i++) hear(s, "Bo", death(`Gone${String.fromCharCode(97 + i)}`, NOW - 1000 * (i + 1)));
    expect(s.run(`return V.deadHead.text .. V.dead[1].name.text .. tostring(V.older.shown)`)).toMatch(/1 \/ 2.*Gonea.*true$/);
    s.run(`V.older.click()`);
    expect(s.run(`return V.dead[1].name.text .. V.dead[2].name.text .. tostring(V.older.shown) .. tostring(V.newer.shown)`)).toMatch(/Gonei.*falsetrue$/);
  });

  it("is a page of the window that comes only with a Hardcore character", () => {
    const minimap = readFileSync("addon/Guilded/Modules/Minimap.lua", "utf8");
    const tab = minimap.split("\n").find((line) => line.includes('{ name = "Hardcore"'))!;
    expect(tab).toContain('module = "hardcore"');
    expect(tab).toContain("available = function() return ns.graveyard ~= nil and ns.graveyard.visible() end");
  });
});
