import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

const NOW = Math.floor(Date.UTC(2026, 10, 10, 12) / 1000);
const RAID_AT = "2026-11-12T02:00:00.000Z";

// The module on its own, with a calendar stub and GuildedRaids as the companion writes it.
function withSignup(extra = ""): LuaSession {
  session = newLuaSession();
  session.run(String.raw`
    NOW = ${NOW}
    function GetServerTime() return NOW end
    function UnitClass() return "Shaman", "SHAMAN" end
    LOCALIZED_CLASS_NAMES_MALE = { SHAMAN = "Shaman", PRIEST = "Priest", WARRIOR = "Warrior", DRUID = "Druid" }
    DB = {}
    CHAT = {}
    REPLIES = {}
    GuildedStandings = { updatedAt = "2026-11-10T11:00:00Z" }
    GuildedRaids = {
      { id = "r1", title = "Molten Core", at = "${RAID_AT}", core = "Tuesday", note = "", signups = {
        { "Ann", "T", "WARRIOR", "S", ${NOW - 7200} },
        { "Bea", "H", "PRIEST", "S", ${NOW - 7000} },
        { "Cy", "H", "DRUID", "S", ${NOW - 6000} },
        { "Dee", "D", "SHAMAN", "S", ${NOW - 5000} },
        { "Eve", "D", "SHAMAN", "M", ${NOW - 4000} },
        { "Fay", "D", "PRIEST", "W", ${NOW - 3000} },
        { "Kev", "D", "SHAMAN", "S", ${NOW - 8000} },
      } },
      { id = "discord:77", title = "Game night", at = "${RAID_AT}", core = "", note = "" },
    }
    NS = {
      L = function(t) return t end,
      moduleActive = function() return true end,
      normalizeName = function(n) return (string.gsub(n or "", "%-.*", "")) end,
      playerName = function() return "Kev" end,
      getDb = function() return DB end,
      message = function(t) CHAT[#CHAT + 1] = t end,
      commandHandlers = {}, commandHelp = {},
      util = { isoEpoch = function(text)
        local y, m, d, h, mi, s = string.match(text, "^(%d+)-(%d+)-(%d+)T(%d+):(%d+):(%d+)")
        if not y then return nil end
        return ${NOW} + (tonumber(d) - 10) * 86400 + (tonumber(h) - 12) * 3600 + tonumber(mi) * 60 + tonumber(s) + (tonumber(m) - 11) * 0
      end }
    }
    NS.calendar = {
      discordRaids = function()
        local out = {}
        for _, raid in ipairs(GuildedRaids) do
          out[#out + 1] = { id = raid.id, title = raid.title, at = NS.util.isoEpoch(raid.at), endsAt = raid.endsAt, core = raid.core, signups = raid.signups, out = raid.out, seats = raid.seats, silent = raid.silent, coreOnly = raid.coreOnly }
        end
        return out
      end,
      reply = function(ref, answer, done) REPLIES[#REPLIES + 1] = ref .. ":" .. answer; if done then done(true) end end
    }
    ${extra}
  `);
  session.load("Modules/RaidSignup.lua");
  return session;
}

describe("RaidSignup.lua counts", () => {
  it("counts tanks, healers and DPS for the signed up, and class numbers, with tentative and waitlist apart", () => {
    const s = withSignup();
    const text = s.run(`local e = NS.raidSignup.events()[1]; return NS.raidSignup.countText(e.counts) .. "|" .. NS.raidSignup.classText(e.counts)`);
    // Kev's saved signup counts as a DPS; Eve (tentative) and Fay (waitlist) are not in the roles.
    expect(text).toBe("1 T · 2 H · 2 D · 1 tentative · 1 waitlisted|Shaman 2 · Druid 1 · Priest 1 · Warrior 1");
  });

  it("splits DPS into melee and ranged from the bot's sixth value, else the class (Shamans and Druids stay unknown)", () => {
    const s = withSignup(`GuildedRaids[1].signups[4][6] = "M"; table.insert(GuildedRaids[1].signups, { "Mo", "D", "MAGE", "S", ${NOW - 100} })`);
    const text = s.run(`local e = NS.raidSignup.events()[1]; return NS.raidSignup.countText(e.counts)`);
    expect(text).toBe("1 T · 2 H · 3 D (1 melee, 1 ranged) · 1 tentative · 1 waitlisted");
  });

  it("lists only bot raids, not Discord scheduled events", () => {
    const s = withSignup();
    expect(s.run(`return #NS.raidSignup.events()`)).toBe("1");
  });
});

describe("RaidSignup.lua conflict rule: the latest change per member wins", () => {
  const first = `local e = NS.raidSignup.events()[1]; local c = e.counts; return c.T .. "T " .. c.H .. "H " .. c.D .. "D " .. c.maybe .. "M"`;

  it("a newer in-game answer replaces the player's older Discord row", () => {
    const s = withSignup();
    // Kev clicked Tank after the Discord signup (8000 s ago).
    s.run(`DB.signupAnswers = { r1 = { status = "ACCEPTED", role = "TANK", at = ${NOW - 60}, name = "Kev" } }`);
    expect(s.run(first)).toBe("2T 2H 1D 1M");
  });

  it("a newer Discord row beats an older in-game answer", () => {
    const s = withSignup();
    // The answer was given before the Discord signup (Kev is on the list as a DPS from 8000 s ago).
    s.run(`DB.signupAnswers = { r1 = { status = "ACCEPTED", role = "TANK", at = ${NOW - 20000}, name = "Kev" } }`);
    expect(s.run(first)).toBe("1T 2H 2D 1M");
  });

  it("Can't removes the player from the counts when it is the newest change", () => {
    const s = withSignup();
    s.run(`DB.signupAnswers = { r1 = { status = "DECLINED", at = ${NOW - 60}, name = "Kev" } }`);
    expect(s.run(first)).toBe("1T 2H 1D 1M");
    expect(s.run(`return NS.raidSignup.mineText(NS.raidSignup.events()[1])`)).toBe("You can't make it.");
  });

  it("Tentative moves the player out of the roles", () => {
    const s = withSignup();
    s.run(`DB.signupAnswers = { r1 = { status = "TENTATIVE", role = "HEALER", at = ${NOW - 60}, name = "Kev" } }`);
    expect(s.run(first)).toBe("1T 2H 1D 2M");
    expect(s.run(`return NS.raidSignup.mineText(NS.raidSignup.events()[1])`)).toBe("Tentative as Healer.");
  });

  it("shows a player who is not on the list yet, and stops showing an old answer once newer standings no longer list them", () => {
    const s = withSignup();
    s.run(`GuildedRaids[1].signups[7] = nil; DB.signupAnswers = { r1 = { status = "ACCEPTED", role = "TANK", at = ${NOW - 3600}, name = "Kev" } }`);
    // Standings written after the answer (plus a little grace) are the truth: the player is not on Discord any more.
    s.run(`GuildedStandings.updatedAt = "2026-11-10T11:59:00Z"`);
    expect(s.run(first)).toBe("1T 2H 1D 1M");
    // Standings older than the answer cannot know about it yet: it is shown.
    s.run(`GuildedStandings.updatedAt = "2026-11-10T10:00:00Z"`);
    expect(s.run(first)).toBe("2T 2H 1D 1M");
  });
});

describe("RaidSignup.lua answering", () => {
  it("saves the click for the companion with the role and time, and remembers the role", () => {
    const s = withSignup();
    expect(s.run(`return tostring(NS.raidSignup.answer(NS.raidSignup.events()[1], "ACCEPTED", "HEALER"))`)).toBe("true");
    expect(s.run(`local a = DB.signupAnswers.r1; return a.status .. "/" .. a.role .. "/" .. a.at .. "/" .. a.name`)).toBe(`ACCEPTED/HEALER/${NOW}/Kev`);
    expect(s.run(`return NS.raidSignup.role()`)).toBe("HEALER");
    expect(s.run(`return CHAT[#CHAT]`)).toContain("Signed up for Molten Core as Healer.");
    // No calendar event is linked to this raid, so no calendar reply is attempted.
    expect(s.run(`return #REPLIES`)).toBe("0");
  });

  it("also answers the game's calendar when the raid is a calendar event, on the click", () => {
    const s = withSignup(`DB.calendarEvents = { events = { { ref = "501", botRaidId = "r1", title = "Molten Core", startsAt = ${NOW + 100000}, invites = {} } } }`);
    s.run(`NS.raidSignup.answer(NS.raidSignup.events()[1], "TENTATIVE", "DPS")`);
    expect(s.run(`return REPLIES[1]`)).toBe("501:TENTATIVE");
    expect(s.run(`return CHAT[1]`)).toContain("Answered in the game calendar too");
  });

  it("after a calendar sync, sets the player's own game answer to their Discord answer, once per event", () => {
    // Kev made the event (WoW: Confirmed) but said "can't come" on Discord: the game answer becomes Declined.
    const s = withSignup(`GuildedRaids[1].signups[7] = nil; GuildedRaids[1].out = { "Kev-Realm" }
      DB.calendarEvents = { events = { { ref = "501", botRaidId = "r1", title = "Molten Core", startsAt = ${NOW + 100000}, invites = {}, me = "ACCEPTED" } } }`);
    expect(s.run(`return NS.raidSignup.events()[1].wanted`)).toBe("DECLINED");
    expect(s.run(`return NS.raidSignup.alignCalendar()`)).toBe("1");
    expect(s.run(`return REPLIES[1]`)).toBe("501:DECLINED");
    expect(s.run(`return CHAT[#CHAT]`)).toBe("Your answer in the game calendar now matches Discord: Molten Core.");
    // Tried once: a second sync does not ask again.
    expect(s.run(`return NS.raidSignup.alignCalendar()`)).toBe("0");
  });

  it("leaves the game answer alone when it already matches or when the player gave no answer", () => {
    const s = withSignup(`DB.calendarEvents = { events = { { ref = "501", botRaidId = "r1", title = "Molten Core", startsAt = ${NOW + 100000}, invites = {}, me = "ACCEPTED" } } }`);
    expect(s.run(`return NS.raidSignup.alignCalendar()`)).toBe("0");
    s.run(`GuildedRaids[1].signups[7] = nil; DB.calendarEvents.events[1].me = "NONE"`);
    expect(s.run(`return tostring(NS.raidSignup.events()[1].wanted)`)).toBe("nil");
    expect(s.run(`return NS.raidSignup.alignCalendar()`)).toBe("0");
    expect(s.run(`return #REPLIES`)).toBe("0");
  });

  // (13 Dec 2026, owner: "if Vaquero uses the addon can it sign him up auto") Whoever made the event.
  it("signs the player up in the game when they are on Discord's list but not on the event's", () => {
    const s = withSignup(`DB.calendarEvents = { events = { { ref = "501", botRaidId = "r1", title = "Molten Core", startsAt = ${NOW + 100000}, invites = {} } } }`);
    expect(s.run(`return NS.raidSignup.alignCalendar()`)).toBe("1");
    expect(s.run(`return REPLIES[1]`)).toBe("501:ACCEPTED");
    // Not on the list and can't come: nothing to do in the game.
    const t = withSignup(`GuildedRaids[1].signups[7] = nil; GuildedRaids[1].out = { "Kev" }
      DB.calendarEvents = { events = { { ref = "501", botRaidId = "r1", title = "Molten Core", startsAt = ${NOW + 100000}, invites = {} } } }`);
    expect(t.run(`return NS.raidSignup.alignCalendar()`)).toBe("0");
  });

  it("knows a Discord sign-up with no character linked by the player's first name", () => {
    const s = withSignup();
    expect(s.run(`return tostring(NS.raidSignup.isMe("Vaquero", "Vaquero Gordo"))`)).toBe("true");
    expect(s.run(`return tostring(NS.raidSignup.isMe("Vaquero Flaco", "Vaquero Gordo"))`)).toBe("false");
    expect(s.run(`return tostring(NS.raidSignup.isMe("Vaq", "Vaquero Gordo"))`)).toBe("false");
    expect(s.run(`return tostring(NS.raidSignup.isMe("Kev", "Kev"))`)).toBe("true");
  });

  it("says so when the game keeps the old answer", () => {
    const s = withSignup(`DB.calendarEvents = { events = { { ref = "501", botRaidId = "r1", title = "Molten Core", startsAt = ${NOW + 100000}, invites = {}, me = "DECLINED" } } }
      NS.calendar.reply = function(ref, answer, done) REPLIES[#REPLIES + 1] = ref .. ":" .. answer; done(false) end`);
    expect(s.run(`return NS.raidSignup.alignCalendar()`)).toBe("1");
    expect(s.run(`return REPLIES[1]`)).toBe("501:ACCEPTED");
    expect(s.run(`return CHAT[#CHAT]`)).toContain("kept your old answer for Molten Core");
  });

  it("lists calendar events that are no Discord raid and answers them in the calendar only", () => {
    const s = withSignup(`DB.calendarEvents = { events = { { ref = "900", title = "Guild picnic", startsAt = ${NOW + 200000}, invites = { { name = "Ann", status = "ACCEPTED" }, { name = "Bea", status = "TENTATIVE" }, { name = "Cy", status = "DECLINED" } } } } }`);
    expect(s.run(`return #NS.raidSignup.events()`)).toBe("2");
    expect(s.run(`local e = NS.raidSignup.events()[2]; return e.title .. "|" .. tostring(e.calendarOnly) .. "|" .. e.counts.yes .. e.counts.maybe .. e.counts.no`)).toBe("Guild picnic|true|111");
    s.run(`NS.raidSignup.answer(NS.raidSignup.events()[2], "ACCEPTED")`);
    expect(s.run(`return REPLIES[1]`)).toBe("900:ACCEPTED");
    // Nothing for the bot to apply: the calendar-only answer is not an upload.
    expect(s.run(`return tostring(DB.signupAnswers)`)).toBe("nil");
    expect(s.run(`return NS.raidSignup.mineText(NS.raidSignup.events()[2])`)).toBe("You said yes in the calendar.");
  });

  it("ignores a calendar event that is the same as a Discord raid (same title, same hour)", () => {
    const s = withSignup(`DB.calendarEvents = { events = { { ref = "502", title = "molten core", startsAt = NS.util.isoEpoch("${RAID_AT}") + 600, invites = {} } } }`);
    expect(s.run(`return #NS.raidSignup.events()`)).toBe("1");
  });

  it("does nothing when the module is turned off, and refuses an unknown status", () => {
    const s = withSignup();
    s.run(`NS.moduleActive = function() return false end`);
    expect(s.run(`return tostring(NS.raidSignup.answer(NS.raidSignup.events()[1], "ACCEPTED"))`)).toBe("false");
    s.run(`NS.moduleActive = function() return true end`);
    expect(s.run(`return tostring(NS.raidSignup.answer(NS.raidSignup.events()[1], "NONSENSE"))`)).toBe("false");
    expect(s.run(`return tostring(DB.signupAnswers)`)).toBe("nil");
  });

  it("drops answers older than thirty days", () => {
    const s = withSignup();
    s.run(`DB.signupAnswers = { old = { status = "ACCEPTED", role = "DPS", at = ${NOW - 40 * 86400}, name = "Kev" }, fresh = { status = "ACCEPTED", role = "DPS", at = ${NOW - 86400}, name = "Kev" } }; NS.raidSignup.prune()`);
    expect(s.run(`return tostring(DB.signupAnswers.old) .. "/" .. tostring(DB.signupAnswers.fresh ~= nil)`)).toBe("nil/true");
  });
});

describe("RaidSignup.lua command", () => {
  const run = (s: LuaSession, line: string) => s.run(`local a = {}; for w in string.gmatch(${JSON.stringify(line)}, "%S+") do a[#a + 1] = w end; NS.commandHandlers["signups"](a); return CHAT[#CHAT]`);

  it("lists the raids with their counts and answers by number", () => {
    const s = withSignup();
    expect(run(s, "")).toContain("1 T · 2 H · 2 D");
    expect(run(s, "yes 1 tank")).toContain("Signed up for Molten Core as Tank.");
    expect(s.run(`return DB.signupAnswers.r1.role`)).toBe("TANK");
    expect(run(s, "no 1")).toContain("You can't make Molten Core.");
    expect(s.run(`return DB.signupAnswers.r1.status`)).toBe("DECLINED");
    expect(run(s, "maybe 9")).toBe("Use the number from /guilded signups.");
  });
});

const NOWPLUS = (s: LuaSession) => s.run(`NOW = NOW + 5`);

describe("RaidSignup.lua I'll be late", () => {
  const flags = `local a = DB.signupAnswers.r1; return a.status .. "/" .. a.role .. "/" .. tostring(a.late) .. "/" .. tostring(NS.raidSignup.events()[1].mine.late)`;

  it("saves the mark without touching the answer, and drops it once a newer list has it", () => {
    const s = withSignup(`GuildedRaids[1].signups[7][3] = "SHAMAN"`);
    expect(s.run(`return tostring(NS.raidSignup.setLate(NS.raidSignup.events()[1], true))`)).toBe("true");
    expect(s.run(flags)).toBe("ACCEPTED/DPS/true/true");
    expect(s.run(`return NS.raidSignup.mineText(NS.raidSignup.events()[1])`)).toBe("Signed up as DPS. You'll be late.");
    // Off again before anything was sent.
    s.run(`NS.raidSignup.setLate(NS.raidSignup.events()[1], false)`);
    expect(s.run(flags)).toBe("ACCEPTED/DPS/false/nil");
    // Saved, sent, and a list written after it: Discord's word counts from here on.
    s.run(`NS.raidSignup.setLate(NS.raidSignup.events()[1], true); NS.util.listKnowsClick = function() return true end; NS.raidSignup.events()`);
    expect(s.run(flags)).toBe("ACCEPTED/DPS/nil/nil");
  });

  it("keeps the mark with another answer, ends it with can't come, and needs a sign-up first", () => {
    const s = withSignup();
    s.run(`NS.raidSignup.setLate(NS.raidSignup.events()[1], true); NS.raidSignup.answer(NS.raidSignup.events()[1], "TENTATIVE", "HEALER")`);
    expect(s.run(flags)).toBe("TENTATIVE/HEALER/true/true");
    s.run(`NS.raidSignup.answer(NS.raidSignup.events()[1], "DECLINED")`);
    expect(s.run(`return tostring(DB.signupAnswers.r1.late)`)).toBe("nil");
    expect(s.run(`return tostring(NS.raidSignup.setLate(NS.raidSignup.events()[1], true))`)).toBe("false");
  });

  it("tells a player without the Guilded app how the answer gets to Discord", () => {
    const s = withSignup(`NS.syncNow = { companionSeenAge = function() return nil end }`);
    s.run(`NS.raidSignup.answer(NS.raidSignup.events()[1], "ACCEPTED", "DPS")`);
    expect(s.run(`return CHAT[#CHAT]`)).toBe("Signed up for Molten Core as DPS. Online guildmates see it now. Not on Discord yet: it goes there after an officer with the Guilded app does /reload or logs out.");
  });
});

describe("RaidSignup.lua page", () => {
  // Plain widgets standing in for the tools window's helpers.
  const PAGE = String.raw`
    local function widget()
      local w = { text = "", shown = true }
      function w:SetText(t) self.text = t end
      function w:GetText() return self.text end
      function w:Show() self.shown = true end
      function w:Hide() self.shown = false end
      function w:IsShown() return self.shown end
      function w:SetWidth(v) self.width = v end
      function w:SetHeight(v) self.height = v end
      function w:SetScript(name, fn) self[name] = fn end
      function w:LockHighlight() self.locked = true end
      function w:UnlockHighlight() self.locked = false end
      return w
    end
    PAGE = widget()
    PAGEWIDGETS = {}
    UI = {
      newLabel = function(_, text) local w = widget(); w.text = text; PAGEWIDGETS[#PAGEWIDGETS + 1] = w; return w end,
      newButton = function(_, text, _, onClick) local w = widget(); w.text = text; w.click = onClick; PAGEWIDGETS[#PAGEWIDGETS + 1] = w; return w end,
      at = function(w) return w end,
      width = 500,
    }
    NS.raidSignup.buildPage(PAGE, UI)
  `;

  const names = `local out = {}; for _, column in ipairs(NS.raidSignup.view.columns) do local list = {}
    for _, row in ipairs(column.rows) do if row.name:IsShown() then list[#list + 1] = row.name:GetText():gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "") .. (row.side:GetText() ~= "" and ("=" .. row.side:GetText():gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")) or "") end end
    out[#out + 1] = column.title:GetText() .. " " .. column.count:GetText():gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "") .. ": " .. table.concat(list, ", ") end; return table.concat(out, " / ")`;

  it("names everyone by role, and a click on Coming saves the answer for the selected role", () => {
    const s = withSignup();
    s.run(PAGE);
    const view = (expr: string) => s.run(`return ${expr}`);
    expect(view(`NS.raidSignup.view.title:GetText()`)).toBe("Molten Core");
    // Two Shaman DPS whose spec nobody knows: marked, in the shorter column first.
    expect(s.run(names)).toBe("Tanks 1: Ann / Healers 2: Bea, Cy / Melee 1: Kev=DPS / Ranged 1: Dee=DPS");
    expect(view(`NS.raidSignup.view.extras[1].label:GetText():match("Waitlist %(1%)") and NS.raidSignup.view.extras[1].names:GetText():match("Fay")`)).toBe("Fay");
    expect(view(`NS.raidSignup.view.extras[2].names:GetText():match("Eve")`)).toBe("Eve");
    expect(view(`tostring(NS.raidSignup.view.extras[3].label:GetText())`)).toBe("");
    // Kev already answered: picking another role changes that answer at once.
    NOWPLUS(s);
    s.run(`NS.raidSignup.view.roleButtons.TANK.click()`);
    expect(view(`tostring(NS.raidSignup.view.roleButtons.TANK.locked) .. ":" .. tostring(NS.raidSignup.view.roleButtons.DPS.locked)`)).toBe("true:false");
    expect(view(`DB.signupAnswers.r1.role .. "/" .. DB.signupAnswers.r1.status`)).toBe("TANK/ACCEPTED");
    expect(s.run(names)).toContain("Tanks 2: Ann, Kev");
    expect(view(`NS.raidSignup.view.mine:GetText()`)).toBe("|cff55dd55Signed up as Tank.|r");
    expect(view(`tostring(NS.raidSignup.view.yes.locked) .. ":" .. tostring(NS.raidSignup.view.no.locked)`)).toBe("true:false");
    // Can't clears it, and names him under Can't come.
    s.run(`NS.raidSignup.view.no.click()`);
    expect(view(`NS.raidSignup.view.mine:GetText()`)).toBe("|cff999999You can't make it.|r");
    expect(view(`tostring(NS.raidSignup.view.yes.locked) .. ":" .. tostring(NS.raidSignup.view.no.locked)`)).toBe("false:true");
    expect(view(`NS.raidSignup.view.extras[3].names:GetText():match("Kev")`)).toBe("Kev");
    expect(view(`tostring(NS.raidSignup.view.late:IsShown())`)).toBe("false");
  });

  it("shows the open spots and what is missing when the officer set a size", () => {
    const s = withSignup(`GuildedRaids[1].seats = { t = 2, h = 2, d = 6, m = 3, r = 3 }
      GuildedRaids[1].signups[4][6] = "M"; GuildedRaids[1].signups[7][6] = "R"; GuildedRaids[1].signups[4][7] = "L"`);
    s.run(PAGE);
    expect(s.run(names)).toBe("Tanks 1/2: Ann, open spot / Healers 2/2: Bea, Cy / Melee 1/3: Dee=late, open spot, open spot / Ranged 1/3: Kev, open spot, open spot");
    expect(s.run(`return NS.raidSignup.view.need:GetText()`)).toBe("|cffffb840Still needed: 1 tank, 2 melee, 2 ranged|r");
    expect(s.run(`local b = NS.raidSignup.board(NS.raidSignup.events()[1]); return b.total .. "/" .. b.room`)).toBe("5/10");
    // Only a DPS total: the missing DPS are said without a kind.
    s.run(`GuildedRaids[1].seats = { t = 1, h = 2, d = 3 }`);
    expect(s.run(`return NS.raidSignup.needText(NS.raidSignup.board(NS.raidSignup.events()[1]))`)).toContain("Still needed: 1 DPS");
    s.run(`GuildedRaids[1].seats = { t = 1 }`);
    expect(s.run(`local b = NS.raidSignup.board(NS.raidSignup.events()[1]); return NS.raidSignup.needText(b) .. tostring(b.room)`)).toBe("|cff59d96bEvery spot is filled.|rnil");
  });

  it("fits a long list: every row above the answer bar, the rest counted", () => {
    const s = withSignup(`for i = 1, 40 do table.insert(GuildedRaids[1].signups, { "Mage" .. i, "D", "MAGE", "S", ${NOW - 100} + i }) end`);
    s.run(PAGE);
    expect(s.run(names)).toMatch(/Ranged 40: Mage1, .*, \+\d+ more$/);
  });

  it("names a core's silent members on its own raid only, and drops this player once they answered", () => {
    const s = withSignup(`GuildedRaids[1].coreOnly = true; GuildedRaids[1].silent = { "Zed", "Kev", "Ann" }; GuildedRaids[1].signups[7] = nil`);
    const silent = `local out = {}; for _, row in ipairs(NS.raidSignup.board(NS.raidSignup.events()[1]).silent) do out[#out + 1] = row.name end; return table.concat(out, ",")`;
    // Ann is on the list: a stale name never shows twice.
    expect(s.run(silent)).toBe("Zed,Kev");
    s.run(`NS.raidSignup.answer(NS.raidSignup.events()[1], "DECLINED")`);
    expect(s.run(silent)).toBe("Zed");
    s.run(PAGE);
    expect(s.run(`return NS.raidSignup.view.sub:GetText()`)).toContain("Only the core sees this");
  });

  it("says how old the Discord list is, from the newest stamp the companion wrote", () => {
    const s = withSignup();
    expect(s.run(`return NS.raidSignup.freshText()`)).toBe("|cffffb840Discord list: 1 h ago|r");
    s.run(`GuildedPublicRaids = { fetchedAt = "2026-11-10T11:56:00Z" }`);
    expect(s.run(`return NS.raidSignup.freshText()`)).toBe("|cff59d96bDiscord list: 4 min ago|r");
    s.run(`GuildedStandings = nil`);
    expect(s.run(`return NS.raidSignup.freshText()`)).toBe("|cffffb840Discord list not received yet|r");
  });

  it("opens on the raid asked for, and falls back to the next one when it is over", () => {
    const s = withSignup(`table.insert(GuildedRaids, { id = "r2", title = "Hyjal Summit", at = "2026-11-13T02:00:00.000Z", core = "", note = "" })
      NS.openToolsPage = function(name) OPENED = name end`);
    s.run(PAGE);
    s.run(`NS.raidSignup.open(NS.raidSignup.events()[2])`);
    expect(s.run(`return OPENED .. ":" .. NS.raidSignup.view.title:GetText()`)).toBe("Signups:Hyjal Summit");
    expect(s.run(`return NS.raidSignup.view.need:GetText()`)).toContain("Nobody has signed up yet");
    s.run(`table.remove(GuildedRaids); NS.raidSignup.refreshView()`);
    expect(s.run(`return NS.raidSignup.view.title:GetText()`)).toBe("Molten Core");
  });

  it("says so when no raid is known", () => {
    const s = withSignup();
    s.run(`GuildedRaids = {}`);
    s.run(PAGE);
    expect(s.run(`return NS.raidSignup.view.empty:GetText()`)).toContain("No upcoming raids known yet");
  });
});

describe("RaidSignup.lua open raids (December 2026)", () => {
  // The calendar stub passes the open raid fields as Calendar.lua does.
  const open = (lead: string) => String.raw`
    GuildedRaids[1].open = true; GuildedRaids[1].loot = "MS_OS"; GuildedRaids[1].lead = ${lead}
    NS.calendar.discordRaids = function()
      local out = {}
      for _, raid in ipairs(GuildedRaids) do
        out[#out + 1] = { id = raid.id, title = raid.title, at = NS.util.isoEpoch(raid.at), core = raid.core, signups = raid.signups, open = raid.open, loot = raid.loot, lead = raid.lead }
      end
      return out
    end`;

  it("shows the loot method and asks for a leader", () => {
    const s = withSignup(open("nil"));
    expect(s.run(`return NS.raidSignup.openText(NS.raidSignup.events()[1])`)).toBe("Loot: Need roll, main spec > off spec · Leader wanted");
  });

  it("names the leader, and nothing for a raid that is not open", () => {
    expect(withSignup(open(`"Ann"`)).run(`return NS.raidSignup.openText(NS.raidSignup.events()[1])`)).toBe("Loot: Need roll, main spec > off spec · Leader: Ann");
    session?.close();
    expect(withSignup().run(`return tostring(NS.raidSignup.openText(NS.raidSignup.events()[1]))`)).toBe("nil");
  });

  it("Lead saves a Lead request on the signed-up player's answer, for the companion to upload", () => {
    const s = withSignup(open("nil"));
    expect(s.run(`return tostring(NS.raidSignup.lead(NS.raidSignup.events()[1]))`)).toBe("true");
    expect(s.run(`local a = DB.signupAnswers.r1; return a.status .. "/" .. a.role .. "/" .. tostring(a.lead) .. "/" .. a.name`)).toBe("ACCEPTED/DPS/true/Kev");
    expect(s.run(`return NS.raidSignup.openText(NS.raidSignup.events()[1])`)).toContain("you asked");
  });

  it("drops the request once the standings name a leader, and refuses a taken seat", () => {
    const s = withSignup(open("nil"));
    s.run(`NS.raidSignup.lead(NS.raidSignup.events()[1])`);
    s.run(`GuildedRaids[1].lead = "Ann"`);
    s.run(`NS.raidSignup.events()`);
    expect(s.run(`return tostring(DB.signupAnswers.r1.lead)`)).toBe("nil");
    expect(s.run(`return tostring(NS.raidSignup.lead(NS.raidSignup.events()[1]))`)).toBe("false");
    expect(s.run(`return CHAT[#CHAT]`)).toBe("Ann already leads this raid.");
  });

  it("Can't drops a pending Lead request", () => {
    const s = withSignup(open("nil"));
    s.run(`NS.raidSignup.lead(NS.raidSignup.events()[1])`);
    s.run(`NOW = NOW + 5; NS.raidSignup.answer(NS.raidSignup.events()[1], "DECLINED")`);
    expect(s.run(`return tostring(DB.signupAnswers.r1.lead)`)).toBe("nil");
  });
});

describe("RaidSignup.lua sign-up panel beside the game's event window (11 Dec 2026)", () => {
  it("guesses the role from the talent tree with the most points, certain for damage-only classes, remembered once picked", () => {
    const s = withSignup(`TALENTS = { 5, 0, 31 }
      function GetTalentTabInfo(i) return i, "Tree", "", "icon", TALENTS[i] end`);
    // A Restoration Shaman (newer return order: id, name, description, icon, points).
    expect(s.run(`local p, g = NS.raidSignup.guessPick(); return p .. ":" .. tostring(g)`)).toBe("HEALER:true");
    // Older clients answer name, icon, points.
    s.run(`function GetTalentTabInfo(i) return "Tree", "icon", ({ 31, 0, 5 })[i] end`);
    expect(s.run(`local p, g = NS.raidSignup.guessPick(); return p .. ":" .. tostring(g)`)).toBe("RANGED:true");
    expect(s.run(`local p, g = NS.raidSignup.guessPick("ROGUE"); return p .. ":" .. tostring(g)`)).toBe("MELEE:false");
    expect(s.run(`local p, g = NS.raidSignup.guessPick("WARRIOR"); return p .. ":" .. tostring(g)`)).toBe("MELEE:true");
    s.run(`NS.raidSignup.rememberPick("TANK")`);
    expect(s.run(`local p, g = NS.raidSignup.guessPick(); return p .. ":" .. tostring(g)`)).toBe("TANK:false");
  });

  it("finds the open event's raid, confirms the guess on the first click, cycles on the next, and answers with role and kind", () => {
    const s = withSignup(`C_Calendar = { GetEventInfo = function() return { title = "molten core" } end }`);
    // Kev has not answered yet.
    s.run(`GuildedRaids[1].signups[7] = nil; NS.raidSignup.showSignupPanel(CreateFrame("Frame"))`);
    expect(s.run(`local p, g = NS.raidSignup.panelState(); return p .. ":" .. tostring(g)`)).toBe("MELEE:true");
    // Answering while guessed sends the guess, marked.
    s.run(`NS.raidSignup.panelAnswer("TENTATIVE")`);
    expect(s.run(`local a = DB.signupAnswers.r1; return a.status .. ":" .. a.role .. ":" .. a.kind .. ":" .. tostring(a.guessed)`)).toBe("TENTATIVE:DPS:M:true");
    expect(s.run(`return NS.raidSignup.cyclePick()`)).toBe("MELEE");
    expect(s.run(`local p, g = NS.raidSignup.panelState(); return tostring(g)`)).toBe("false");
    expect(s.run(`return NS.raidSignup.cyclePick() .. NS.raidSignup.cyclePick()`)).toBe("RANGEDTANK");
    s.run(`NS.raidSignup.panelAnswer("ACCEPTED")`);
    expect(s.run(`local a = DB.signupAnswers.r1; return a.status .. ":" .. a.role .. ":" .. tostring(a.kind) .. ":" .. tostring(a.guessed) .. ":" .. DB.signupPicks.Kev`)).toBe("ACCEPTED:TANK:nil:nil:TANK");
  });

  it("starts from the role already given, so pressing an answer never changes it by surprise", () => {
    const s = withSignup(`C_Calendar = { GetEventInfo = function() return { title = "molten core" } end }; GuildedRaids[1].signups[7][2] = "H"`);
    s.run(`NS.raidSignup.showSignupPanel(CreateFrame("Frame"))`);
    expect(s.run(`local p, g = NS.raidSignup.panelState(); return p .. ":" .. tostring(g)`)).toBe("HEALER:false");
    s.run(`NS.raidSignup.panelAnswer("TENTATIVE")`);
    expect(s.run(`local a = DB.signupAnswers.r1; return a.status .. ":" .. a.role`)).toBe("TENTATIVE:HEALER");
  });

  // Frames that remember what was put in them, for the panel's own content.
  const REAL = String.raw`
    local function region()
      local r = { shown = true, text = "" }
      setmetatable(r, { __index = function(_, k) if k ~= "entry" then return function(self) return self end end end })
      function r:SetText(t) self.text = t end
      function r:GetText() return self.text end
      function r:Show() self.shown = true end
      function r:Hide() self.shown = false end
      function r:IsShown() return self.shown end
      function r:IsVisible() return self.shown end
      function r:SetSize(w, h) self.w, self.h = w, h end
      function r:SetScript(name, fn) local t = rawget(self, "scripts") or {}; rawset(self, "scripts", t); t[name] = fn end
      function r:HookScript(name, fn) self:SetScript(name, fn) end
      return r
    end
    LABELS = {}
    function CreateFrame(_, name)
      local f = region()
      function f:CreateFontString() local r = region(); LABELS[#LABELS + 1] = r; return r end
      function f:CreateTexture() return region() end
      if name then _G[name] = f end
      return f
    end
    function shown() local out = {}; for _, l in ipairs(LABELS) do if l.shown and l.text ~= "" then out[#out + 1] = (l.text:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")) end end return table.concat(out, " / ") end
  `;

  it("lists who is coming beside the event, and follows a change while it is open", () => {
    const s = withSignup(`${REAL}
      C_Calendar = { GetEventInfo = function() return { title = "molten core" } end }
      GuildedRaids[1].seats = { t = 2, h = 2, m = 1, r = 1 }; GuildedRaids[1].coreOnly = true; GuildedRaids[1].silent = { "Zed" }; GuildedRaids[1].signups[1][7] = "L"`);
    s.run(`NS.raidSignup.showSignupPanel(CreateFrame("Frame"))`);
    const text = s.run(`return shown()`);
    for (const part of ["Discord sign-ups", "5/6", "Core only", "Still needed: 1 tank", "Tanks", "1/2", "Ann", "late", "1 open spot", "Bea", "Cy", "Dee", "> Kev", "Waitlist (1)  Fay", "Maybe (1)  Eve", "No answer yet (1)  Zed", "Signed up as DPS."]) expect(text).toContain(part);
    s.run(`NOW = NOW + 5; NS.raidSignup.panelAnswer("DECLINED")`);
    expect(s.run(`return shown()`)).toContain("Can't come (1)  Kev");
    expect(s.run(`return shown()`)).toContain("You can't make it.");
  });

  it("shows the raid's hours when it has a planned end, also past midnight, and nothing more when it has none", () => {
    const s = withSignup(`${REAL}
      C_Calendar = { GetEventInfo = function() return { title = "molten core" } end }`);
    s.run(`NS.raidSignup.showSignupPanel(CreateFrame("Frame"))`);
    expect(s.run(`return shown()`)).not.toMatch(/\d\d:\d\d to /);
    const start = s.run(`return NS.raidSignup.whenText({ at = NOW })`);
    expect(s.run(`return NS.raidSignup.whenText({ at = NOW, endsAt = NOW + 50400 })`)).toBe(`${start} to ${s.run(`return date("%H:%M", NOW + 50400)`)}`);
    s.run(`GuildedRaids[1].endsAt = NS.util.isoEpoch(GuildedRaids[1].at) + 10800; NS.raidSignup.refreshPanel()`);
    expect(s.run(`return shown()`)).toMatch(/\d\d:\d\d to \d\d:\d\d/);
  });

  it("names the raid's core under the title, with the hours or alone, and nothing for an open raid", () => {
    const s = withSignup(`${REAL}
      C_Calendar = { GetEventInfo = function() return { title = "molten core" } end }
      GuildedRaids[1].core = ""`);
    s.run(`NS.raidSignup.showSignupPanel(CreateFrame("Frame"))`);
    expect(s.run(`return shown()`)).not.toContain("Pull Before Ready");
    s.run(`GuildedRaids[1].core = "Pull Before Ready"; NS.raidSignup.refreshPanel()`);
    expect(s.run(`return shown()`)).toContain("/ Pull Before Ready /");
    s.run(`GuildedRaids[1].endsAt = NS.util.isoEpoch(GuildedRaids[1].at) + 10800; NS.raidSignup.refreshPanel()`);
    expect(s.run(`return shown()`)).toMatch(/to \d\d:\d\d \u00b7 Pull Before Ready \//);
  });

  it("is only the answer for an event Discord does not know, and stays away from a new event its maker is still writing", () => {
    const s = withSignup(`${REAL}
      TITLE = "molten core"
      C_Calendar = { GetEventInfo = function() return { title = TITLE } end }
      CalendarViewEventFrame = CreateFrame("Frame"); CalendarCreateEventFrame = CreateFrame("Frame")`);
    s.run(`TITLE = "Guild picnic"; NS.raidSignup.showSignupPanel(CalendarViewEventFrame)`);
    expect(s.run(`return shown()`)).not.toContain("Discord sign-ups");
    expect(s.run(`return shown()`)).toContain("No Discord raid for this event yet");
    // The maker's window: nothing for a new event, the list for one Discord knows.
    s.run(`NS.raidSignup.showSignupPanel(CalendarCreateEventFrame, true)`);
    expect(s.run(`return tostring(GuildedSignupPanel:IsShown())`)).toBe("false");
    s.run(`TITLE = "molten core"; NS.raidSignup.showSignupPanel(CalendarCreateEventFrame, true)`);
    expect(s.run(`return tostring(GuildedSignupPanel:IsShown()) .. shown()`)).toMatch(/^true.*Discord sign-ups/);
  });

  // 14 Dec 2026: calendar hours are read in the server's time zone; a player on another clock gets the real start.
  it("gives the Discord raid's start on the player's own clock when the calendar hour differs, and nothing when they match", () => {
    const s = withSignup(`
      C_Calendar = { GetEventInfo = function() return { title = "Raid", startTime = { year = 2026, month = 12, monthDay = 15, hour = 19, minute = 0 } } end }
      LOCAL = "18:00"
      date = function(fmt, t) return LOCAL end
    `);
    expect(s.run(`return NS.raidSignup.localStartLine({ at = 1797382800 })`)).toBe("\nStarts 18:00 on your clock (19:00 in the calendar).");
    s.run(`LOCAL = "19:00"`);
    expect(s.run(`return NS.raidSignup.localStartLine({ at = 1797382800 })`)).toBe("");
    s.run(`LOCAL = "18:00"`);
    expect(s.run(`return NS.raidSignup.localStartLine({ at = 1797382800, calendarOnly = true })`)).toBe("");
    expect(s.run(`return NS.raidSignup.localStartLine(nil)`)).toBe("");
    s.run(`C_Calendar = nil`);
    expect(s.run(`return NS.raidSignup.localStartLine({ at = 1797382800 })`)).toBe("");
  });
});

describe("RaidSignup.lua: one sign-up per player, asked before another character's is replaced", () => {
  const click = (s: LuaSession, status: string) => s.run(`return tostring(NS.raidSignup.answer(NS.raidSignup.events()[1], "${status}", "DPS"))`);
  // Bea (healer) and Kev belong to the same Discord member.
  const SAME = `GuildedStandings.players = { { name = "Bea", account = "a1" }, { name = "Kev", account = "a1" }, { name = "Cy", account = "a2" } }; table.remove(GuildedRaids[1].signups)`;

  it("the first click names the other character, the second one replaces it, and it is not asked again", () => {
    const s = withSignup(SAME);
    expect(click(s, "ACCEPTED")).toBe("false");
    expect(s.run(`return tostring(DB.signupAnswers)`)).toBe("nil");
    expect(s.run(`return CHAT[1]`)).toBe("Bea is signed up for Molten Core as Healer. You have one sign-up per raid: click again to replace it with Kev.");
    expect(click(s, "ACCEPTED")).toBe("true");
    expect(click(s, "TENTATIVE")).toBe("true");
  });

  it("asks again for another answer or after half a minute, and before Can't cancels the other character", () => {
    const s = withSignup(SAME);
    expect(click(s, "ACCEPTED")).toBe("false");
    expect(click(s, "DECLINED")).toBe("false");
    expect(s.run(`return CHAT[2]`)).toContain("click again to cancel it");
    s.run(`NOW = NOW + 31`);
    expect(click(s, "DECLINED")).toBe("false");
    expect(click(s, "DECLINED")).toBe("true");
  });

  it("Lead asks too, and saves nothing on the first click", () => {
    const s = withSignup(SAME);
    const lead = () => s.run(`local e = NS.raidSignup.events()[1]; e.open = true; return tostring(NS.raidSignup.lead(e))`);
    expect(lead()).toBe("false");
    expect(s.run(`return tostring(DB.signupAnswers)`)).toBe("nil");
    expect(lead()).toBe("true");
  });

  it("knows an alt from the alts list and from this PC's characters, and leaves other players alone", () => {
    const other = (extra: string) => {
      session?.close();
      return withSignup(`table.remove(GuildedRaids[1].signups); ${extra}`).run(`local o = NS.raidSignup.otherCharacter(NS.raidSignup.events()[1]); return o and o.name or "none"`);
    };
    expect(other("")).toBe("none");
    expect(other(`GuildedPromotion = { alts = { { name = "Kev", main = "Dee" } } }`)).toBe("Dee");
    expect(other(`DB.myCharacters = { a = { name = "Cy" }, b = { name = "Kev" } }`)).toBe("Cy");
    expect(other(`GuildedStandings.players = { { name = "Bea", account = "" }, { name = "Kev", account = "" } }`)).toBe("none");
  });
});

describe("RaidSignup.lua: what waits for the companion, and classes that add up", () => {
  it("knows a click the companion has not sent", () => {
    const s = withSignup("table.remove(GuildedRaids[1].signups)");
    const unsent = () => s.run(`return tostring(NS.raidSignup.hasUnsent())`);
    expect(unsent()).toBe("false");
    s.run(`NS.raidSignup.answer(NS.raidSignup.events()[1], "ACCEPTED", "DPS")`);
    expect(unsent()).toBe("true");
    s.run(`GuildedStandings = nil`);
    expect(unsent()).toBe("false");
  });

  it("counts the sign-ups of unknown class", () => {
    const s = withSignup();
    expect(s.run(`return NS.raidSignup.classText(NS.raidSignup.counts({ { status = "S", role = "HEALER", class = "PRIEST" }, { status = "S", role = "DPS" }, { status = "M", role = "DPS" } }))`))
      .toMatch(/^Priest 1 .* 1 of unknown class$/);
  });
});
