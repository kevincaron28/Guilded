import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

const utc = (y: number, m: number, d: number, h: number, min = 0) => Math.floor(Date.UTC(y, m - 1, d, h, min) / 1000);

// The server clock is 3 hours ahead of UTC (it says 20:00 when it is 17:00 UTC), on 2026-10-01.
function withCalendar(options: { api?: boolean; officer?: boolean } = {}): LuaSession {
  const { api = true, officer = true } = options;
  session = newLuaSession();
  session.run(String.raw`
    NOW_UTC = ${utc(2026, 10, 1, 17)}
    function GetServerTime() return NOW_UTC end
    C_DateAndTime = { GetCurrentCalendarTime = function() return { year = 2026, month = 10, monthDay = 1, hour = 20, minute = 0 } end }
    C_Timer = { After = function(_, fn) fn() end }
    CREATED = {}
    OPENED = nil
    EVENTS = {
      [2] = {
        { title = "Molten Core", calendarType = "GUILD_EVENT", eventID = 501, startTime = { year = 2026, month = 10, monthDay = 2, hour = 21, minute = 0 },
          invites = { { name = "Ann-Realm", inviteStatus = 1 }, { name = "Bob", inviteStatus = 8 }, { name = "Cy", inviteStatus = 2 }, { name = "Dee", inviteStatus = 0 }, { name = "Eve", inviteStatus = 3 } } },
        { title = "Someone's party", calendarType = "PLAYER", startTime = { year = 2026, month = 10, monthDay = 2, hour = 22, minute = 0 }, invites = {} },
      }
    }
    if ${api} then
      C_Calendar = {
        OpenCalendar = function() end, SetAbsMonth = function() end, CanAddEvent = function() return true end,
        GetNumDayEvents = function(monthOffset, day) return monthOffset == 0 and EVENTS[day] and #EVENTS[day] or 0 end,
        GetDayEvent = function(monthOffset, day, index) return EVENTS[day][index] end,
        OpenEvent = function(monthOffset, day, index) OPENED = EVENTS[day][index] end,
        CloseEvent = function() OPENED = nil end,
        GetNumInvites = function() return OPENED and #OPENED.invites or 0 end,
        EventGetInvite = function(i) return OPENED.invites[i] end,
        CreateGuildSignUpEvent = function() CREATED = { kind = "guild" } end,
        EventSetTitle = function(t) CREATED.title = t end,
        EventSetDescription = function(t) CREATED.description = t end,
        EventSetDate = function(month, day, year) CREATED.date = year .. "-" .. month .. "-" .. day end,
        EventSetTime = function(hour, minute) CREATED.time = hour .. ":" .. minute end,
        AddEvent = function() CREATED.added = true end
      }
    end
    DB = {}
    NS = {
      L = function(t) return t end,
      isOfficer = function() return ${officer} end,
      normalizeName = function(n) return (string.gsub(n or "", "%-.*", "")) end,
      now = function() return "2026-10-01T17:00:00Z" end,
      message = function(text) CHAT_LOG = CHAT_LOG or {}; CHAT_LOG[#CHAT_LOG + 1] = text end,
      getDb = function() return DB end,
      commandHandlers = {}, commandHelp = {}
    }
  `);
  session.load("Modules/Calendar.lua");
  return session;
}

const cmd = (s: LuaSession, line: string) =>
  s.run(`local a = {}; for w in string.gmatch(${JSON.stringify(line)}, "%S+") do a[#a + 1] = w end; NS.commandHandlers["calendar"](a)`);
const last = (s: LuaSession) => s.run("return CHAT_LOG[#CHAT_LOG]");
const lines = (s: LuaSession) => s.run("return table.concat(CHAT_LOG or {}, '\\n')");

describe("Calendar.lua time", () => {
  it("turns a server clock time into UTC and back, whatever the time zone of this PC", () => {
    const s = withCalendar();
    // 21:00 on the server (3 hours ahead of UTC) is 18:00 UTC.
    expect(s.run(`return NS.calendar.eventEpoch({ year = 2026, month = 10, monthDay = 2, hour = 21, minute = 0 })`)).toBe(String(utc(2026, 10, 2, 18)));
    const clock = s.run(`local c = NS.calendar.serverClock(${utc(2026, 10, 2, 18)}); return c.year .. "-" .. c.month .. "-" .. c.monthDay .. " " .. c.hour .. ":" .. c.minute`);
    expect(clock).toBe("2026-10-2 21:0");
  });

  it("reads Discord's ISO time", () => {
    const s = withCalendar();
    expect(s.run(`return NS.calendar.isoEpoch("2026-10-02T18:00:00.000Z")`)).toBe(String(utc(2026, 10, 2, 18)));
    expect(s.run(`return tostring(NS.calendar.isoEpoch("garbage"))`)).toBe("nil");
  });
});

describe("Calendar.lua reading the guild calendar", () => {
  it("reads guild events with who answered what, and skips other kinds of events", () => {
    const s = withCalendar();
    cmd(s, "sync");
    expect(last(s)).toContain("1 guild event(s) with 4 answer(s) read");
    expect(s.run("return #DB.calendarEvents.events")).toBe("1");
    const event = "DB.calendarEvents.events[1]";
    expect(s.run(`return ${event}.title .. "|" .. ${event}.ref .. "|" .. ${event}.startsAt`)).toBe(`Molten Core|501|${utc(2026, 10, 2, 18)}`);
    // Accepted and confirmed count as coming, tentative as maybe, declined as declined; "invited" says nothing.
    expect(s.run(`local t = {}; for _, i in ipairs(${event}.invites) do t[#t + 1] = i.name .. ":" .. i.status end; return table.concat(t, ",")`))
      .toBe("Ann:ACCEPTED,Bob:TENTATIVE,Cy:DECLINED,Eve:ACCEPTED");
    // The scratch fields used while reading are not saved.
    expect(s.run(`return tostring(${event}.monthOffset)`)).toBe("nil");
  });

  it("leaves out the creator's automatic Confirmed and keeps the player's own game answer", () => {
    const s = withCalendar();
    s.run(`UnitName = function() return "Eve" end; EVENTS[2][1].invites[5].modStatus = "CREATOR"`);
    cmd(s, "sync");
    const event = "DB.calendarEvents.events[1]";
    expect(s.run(`local t = {}; for _, i in ipairs(${event}.invites) do t[#t + 1] = i.name end; return table.concat(t, ",")`)).toBe("Ann,Bob,Cy");
    expect(s.run(`return ${event}.me`)).toBe("ACCEPTED");
    // Invited without an answer reads as NONE; not on the list at all as nil.
    s.run(`UnitName = function() return "Dee" end`); cmd(s, "sync");
    expect(s.run(`return ${event}.me`)).toBe("NONE");
    s.run(`UnitName = function() return "Zed" end`); cmd(s, "sync");
    expect(s.run(`return tostring(${event}.me)`)).toBe("nil");
  });

  it("a sync by click and the automatic scan line up the player's own answers; a silent internal read does not", () => {
    const s = withCalendar();
    s.run(`ALIGNED = 0; NS.raidSignup = { alignCalendar = function() ALIGNED = ALIGNED + 1 end }`);
    cmd(s, "sync");
    expect(s.run("return ALIGNED")).toBe("1");
    s.run("NS.calendar.sync(true)");
    expect(s.run("return ALIGNED")).toBe("1");
    s.run("NS.calendar.sync(true, true)");
    expect(s.run("return ALIGNED")).toBe("2");
  });

  it("answers with the game's Sign Up when the player is not on the event's list yet", () => {
    const s = withCalendar();
    s.run(`UnitName = function() return "Zed" end
      C_Calendar.EventSignUp = function() SIGNED = (SIGNED or 0) + 1 end
      C_Calendar.EventAvailable = function() AVAILABLE = (AVAILABLE or 0) + 1 end`);
    s.run(`NS.calendar.reply("501", "ACCEPTED", function(ok) DONE = ok end)`);
    expect(s.run("return tostring(SIGNED) .. '/' .. tostring(AVAILABLE) .. '/' .. tostring(DONE)")).toBe("1/nil/true");
    s.run(`UnitName = function() return "Dee" end; SIGNED = nil`); // invited: Accept, as before
    s.run(`NS.calendar.reply("501", "ACCEPTED", function(ok) DONE = ok end)`);
    expect(s.run("return tostring(SIGNED) .. '/' .. tostring(AVAILABLE)")).toBe("nil/1");
  });

  it("only officers scan by hand", () => {
    const s = withCalendar({ officer: false });
    cmd(s, "sync");
    expect(s.run("return tostring(DB.calendarEvents)")).toBe("nil");
  });
  it("marks the in-game event of a raid cancelled on Discord on the officer's clicks (WoW refuses addon deletes)", () => {
    const s = withCalendar();
    s.run(`C_Calendar.GetEventInfo = function() return OPENED and { title = OPENED.title, description = "[Guilded raid:raid_x] Bring flasks" } or nil end
      GuildedCancelledRaids = { "raid_x" }
      C_Calendar.EventCanEdit = function() return true end
      C_Calendar.EventSetTitle = function(t) NEW_TITLE = t end
      C_Calendar.UpdateEvent = function() OPENED.title = NEW_TITLE; UPDATED = (UPDATED or 0) + 1 end`);
    cmd(s, "sync");
    expect(s.run("return tostring(UPDATED)")).toBe("nil"); // the scan only queues it
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 60)`)).toBe("opening");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 62)`)).toBe("marked");
    expect(s.run("return EVENTS[2][1].title")).toBe("CANCELLED - Molten Core");
    expect(s.run("return table.concat(CHAT_LOG, '\\n')")).toContain("Marked the in-game event Molten Core as cancelled");
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 120))`)).toBe("nil"); // nothing left to do
    cmd(s, "sync"); // the next scan sees the mark and leaves it alone
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 200))`)).toBe("nil");
    expect(s.run("return UPDATED")).toBe("1");
  });

  it("asks once to delete it by hand when the game refuses, and remembers the refusal for this build", () => {
    const s = withCalendar();
    s.run(`C_Calendar.GetEventInfo = function() return OPENED and { title = OPENED.title, description = "[Guilded raid:raid_x]" } or nil end
      GuildedCancelledRaids = { "raid_x" }
      NS.util.clientBuild = function() return "123" end
      TRIES = 0
      C_Calendar.EventSetTitle = function() end
      C_Calendar.UpdateEvent = function() TRIES = TRIES + 1; fire_event("ADDON_ACTION_BLOCKED", "Guilded", "UNKNOWN") end`);
    cmd(s, "sync");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 60)`)).toBe("opening");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 62)`)).toBe("remove-refused");
    expect(s.run("return DB.calendarMarkRefused")).toBe("123");
    expect(s.run("return table.concat(CHAT_LOG, '|')")).toContain("Molten Core was cancelled on Discord: delete its in-game event");
    s.run("CHAT_LOG = {}");
    cmd(s, "sync");
    s.run(`NS.calendar.onWorldClick(NOW_UTC + 120)`);
    expect(s.run("return TRIES")).toBe("1"); // not tried again on this build
    expect(s.run("return table.concat(CHAT_LOG, '|')")).not.toContain("delete its in-game event"); // told once
  });

  it("leaves cancelled raids' events alone for members", () => {
    const s = withCalendar({ officer: false });
    s.run(`NS.sendsToDiscord = function() return true end
      C_Calendar.GetEventInfo = function() return { description = "[Guilded raid:raid_x]" } end
      GuildedCancelledRaids = { "raid_x" }
      C_Calendar.ContextMenuSelectEvent = function() end
      C_Calendar.ContextMenuEventRemove = function() REMOVED = true end
      fire_event("PLAYER_LOGIN")`);
    expect(s.run("return tostring(REMOVED)")).toBe("nil");
    expect(s.run("return #DB.calendarEvents.events")).toBe("1");
  });

  it("reads the explicit raid identity from the opened calendar event", () => {
    const s = withCalendar();
    s.run('C_Calendar.GetEventInfo = function() return { description = "[Guilded raid:raid_core_1] Bring flasks" } end');
    cmd(s, "sync");
    expect(s.run("return DB.calendarEvents.events[1].botRaidId")).toBe("raid_core_1");
  });

  it("says so when the client has no calendar", () => {
    const s = withCalendar({ api: false });
    cmd(s, "sync");
    expect(last(s)).toContain("no calendar for addons");
    expect(s.run("return tostring(DB.calendarEvents)")).toBe("nil");
  });

  it("scans by itself for officers once in a while, quietly", () => {
    const s = withCalendar();
    s.run(`fire_event("PLAYER_LOGIN")`);
    expect(s.run("return #DB.calendarEvents.events")).toBe("1");
    expect(s.run("return tostring(CHAT_LOG)")).toBe("nil"); // the background scan says nothing
    s.run(`DB.calendarEvents = nil; fire_event("PLAYER_LOGIN")`); // too soon for another automatic scan
    expect(s.run("return tostring(DB.calendarEvents)")).toBe("nil");
    s.run(`NOW_UTC = NOW_UTC + 301; fire_event("CALENDAR_UPDATE_GUILD_EVENTS")`); // a guild event changed, 5 minutes later
    expect(s.run("return #DB.calendarEvents.events")).toBe("1");
    const m = withCalendar({ officer: false });
    m.run(`fire_event("PLAYER_LOGIN")`);
    expect(m.run("return tostring(DB.calendarEvents)")).toBe("nil");
  });

  it("scans by itself for a member whose companion sends to Discord, every 15 minutes", () => {
    const s = withCalendar({ officer: false });
    s.run(`NS.sendsToDiscord = function() return true end
      TICKERS = {}; C_Timer.NewTicker = function(every, fn) TICKERS[#TICKERS + 1] = { every = every, fn = fn } end
      fire_event("PLAYER_LOGIN")`);
    expect(s.run("return DB.calendarEvents.events[1].invites[1].name")).toBe("Ann");
    expect(s.run("return TICKERS[1].every")).toBe("900");
    s.run(`DB.calendarEvents = nil; NOW_UTC = NOW_UTC + 900; TICKERS[1].fn()`);
    expect(s.run("return #DB.calendarEvents.events")).toBe("1");
  });

  it("does not scan in combat or while the game's calendar window is open", () => {
    const s = withCalendar();
    s.run(`CalendarFrame = { IsShown = function() return true end }; fire_event("PLAYER_LOGIN")`);
    expect(s.run("return tostring(DB.calendarEvents)")).toBe("nil");
    s.run(`CalendarFrame = nil; InCombatLockdown = function() return true end; fire_event("PLAYER_LOGIN")`);
    expect(s.run("return tostring(DB.calendarEvents)")).toBe("nil");
  });

  it("waits for the invite list after the event opens", () => {
    const s = withCalendar();
    // The game opens the event first, then sends the answers; a timer that never fires stands for "not yet".
    s.run(`PENDING = {}; C_Timer.After = function(_, fn) PENDING[#PENDING + 1] = fn end
      local open = C_Calendar.OpenEvent
      C_Calendar.OpenEvent = function(m, d, i) open(m, d, i); FULL = OPENED.invites; OPENED.invites = {}; fire_event("CALENDAR_OPEN_EVENT") end`);
    cmd(s, "sync");
    expect(s.run("return tostring(DB.calendarEvents)")).toBe("nil");
    s.run(`OPENED.invites = FULL; fire_event("CALENDAR_UPDATE_INVITE_LIST")`);
    expect(s.run("return #DB.calendarEvents.events[1].invites")).toBe("4"); // Ann, Bob, Cy and Eve answered; Dee did not
  });
});

describe("Calendar.lua making in-game events from Discord raids", () => {
  const RAID = `GuildedRaids = { { id = "r1", title = "Blackwing Lair", at = "2026-10-03T18:00:00.000Z", core = "Tuesday MC", note = "" }, { id = "r2", title = "Molten Core", at = "2026-10-02T18:00:00.000Z", core = "", note = "" } }`;

  it("lists upcoming Discord raids soonest first and says which are already in the calendar", () => {
    const s = withCalendar();
    s.run(RAID);
    cmd(s, "sync");
    cmd(s, "list");
    const text = last(s);
    expect(text).toContain("1. Molten Core - ");
    expect(text).toContain("(in the calendar)");
    expect(text).toMatch(/2\. Blackwing Lair - [^\n]*$/);
    expect(text).not.toMatch(/Blackwing Lair[^\n]*in the calendar/);
  });

  it("creates the event on the server's clock", () => {
    const s = withCalendar();
    s.run(RAID);
    cmd(s, "create 2");
    expect(s.run("return CREATED.title .. '|' .. CREATED.date .. '|' .. CREATED.time .. '|' .. tostring(CREATED.added)")).toBe("Blackwing Lair|2026-10-3|21:0|true");
    expect(s.run("return CREATED.description")).toContain("Tuesday MC");
    expect(s.run("return CREATED.description")).toContain("[Guilded raid:r1]");
    // The realm hour can differ from the players' clocks: the description says the Discord time first.
    expect(s.run("return CREATED.description")).toMatch(/\nStarts \d\d:\d\d \(UTC[+-]\d+(:\d\d)?, as on Discord\)\. In the calendar: 21:00\./);
    expect(last(s)).toContain("Created the in-game event");
  });
  // 14 Dec 2026 (owner: "Read hours as server time zone"): the bot sends the raid's hour in the Discord server's zone (wall),
  // and that hour goes into the calendar as typed, whatever the realm's clock is.
  it("creates the event at the server time zone hour the bot sends (wall), and scans send the calendar hour back", () => {
    const s = withCalendar();
    s.run(`GuildedRaids = { { id = "r1", title = "Blackwing Lair", at = "2026-10-03T18:00:00.000Z", wall = "2026-10-03T14:00", core = "", note = "" } }`);
    expect(s.run("local r = NS.calendar.discordRaids()[1]; return tostring(r.cal - r.at)")).toBe(String(-7 * 3600));
    cmd(s, "create 1");
    expect(s.run("return CREATED.date .. '|' .. CREATED.time")).toBe("2026-10-3|14:0");
    expect(s.run("return CREATED.description")).toContain("In the calendar: 14:00.");
    expect(s.run("return NS.calendar.wallText({ year = 2026, month = 12, monthDay = 15, hour = 19, minute = 5 })")).toBe("2026-12-15T19:05");
    expect(s.run("return tostring(NS.calendar.wallEpoch('nope'))")).toBe("nil");
    // An older companion sends no wall: the raid goes at its real instant on the realm's clock, as before.
    s.run(`GuildedRaids[1].wall = nil`);
    expect(s.run("local r = NS.calendar.discordRaids()[1]; return tostring(r.cal == r.at)")).toBe("true");
    cmd(s, "sync");
    expect(s.run("return DB.calendarEvents.events[1].wall")).toBe("2026-10-02T21:00");
  });

  it("does not mistake another core's linked event for this raid with the same title and time", () => {
    const s = withCalendar();
    s.run('C_Calendar.GetEventInfo = function() return { description = "[Guilded raid:core_a]" } end');
    cmd(s, "sync");
    s.run('RAID_B = { id = "core_b", title = "Molten Core", at = 1790964000 }; RAID_B.at = DB.calendarEvents.events[1].startsAt');
    expect(s.run("return tostring(NS.calendar.alreadyInGame(RAID_B))")).toBe("false");
    s.run('RAID_B.id = "core_a"');
    expect(s.run("return tostring(NS.calendar.alreadyInGame(RAID_B))")).toBe("true");
  });

  it("imports the next missing event without needing a stale saved scan and suppresses repeated clicks", () => {
    const s = withCalendar();
    s.run(RAID);
    s.run("NS.calendar.createMissing()");
    expect(s.run("return CREATED.title")).toBe("Blackwing Lair");
    s.run("CREATED = {}; NS.calendar.createMissing()");
    expect(s.run("return tostring(CREATED.added)")).toBe("nil");
    expect(last(s)).toContain("Waiting for the calendar");
  });

  it("does not create one that is already there, or one in the past, or without the API", () => {
    const s = withCalendar();
    s.run(RAID);
    cmd(s, "sync");
    cmd(s, "create 1"); // Molten Core is in the calendar already
    expect(last(s)).toContain("already in the game calendar");
    expect(s.run("return tostring(CREATED.added)")).toBe("nil");
    s.run(`GuildedRaids = { { id = "old", title = "Old", at = "2026-09-01T18:00:00.000Z" } }`);
    cmd(s, "create");
    expect(last(s)).toContain("No upcoming Discord raid");
    const bare = withCalendar({ api: false });
    bare.run(RAID);
    cmd(bare, "create");
    expect(last(bare)).toContain("cannot create calendar events");
  });

  it("gives a clear message when the game refuses", () => {
    const s = withCalendar();
    s.run(RAID);
    s.run(`C_Calendar.AddEvent = function() error("protected") end`);
    cmd(s, "create");
    expect(last(s)).toContain("Could not create the event");
  });

  it("only officers create events, and no raid means nothing to create", () => {
    const s = withCalendar({ officer: false });
    s.run(RAID);
    cmd(s, "create");
    expect(s.run("return tostring(CREATED.added)")).toBe("nil");
    const t = withCalendar();
    cmd(t, "create");
    expect(last(t)).toContain("No upcoming Discord raid");
  });
});

describe("Calendar.lua answering an event (the Signups page)", () => {
  const stubAnswers = (s: LuaSession) => s.run(`
    ANSWERED = {}
    for _, name in ipairs({ "EventAvailable", "EventTentative", "EventDecline" }) do
      C_Calendar[name] = function() ANSWERED[#ANSWERED + 1] = name .. ":" .. tostring(OPENED and OPENED.title) end
    end
  `);

  it("opens the event and gives the game's own answer, then closes it", () => {
    const s = withCalendar();
    stubAnswers(s);
    expect(s.run(`local r; NS.calendar.reply("501", "TENTATIVE", function(ok) r = ok end); return tostring(r) .. "|" .. ANSWERED[1] .. "|" .. tostring(OPENED)`)).toBe("true|EventTentative:Molten Core|nil");
    s.run(`NS.calendar.reply("501", "DECLINED")`);
    expect(s.run("return ANSWERED[2]")).toBe("EventDecline:Molten Core");
  });

  it("falls back to signing up when the event has no Available answer", () => {
    const s = withCalendar();
    s.run(`C_Calendar.EventSignUp = function() ANSWERED = "signed up" end`);
    expect(s.run(`local r; NS.calendar.reply("501", "ACCEPTED", function(ok) r = ok end); return tostring(r) .. "|" .. tostring(ANSWERED)`)).toBe("true|signed up");
  });

  it("says no when the event is unknown or the client has no calendar API", () => {
    const s = withCalendar();
    stubAnswers(s);
    expect(s.run(`local r; NS.calendar.reply("999", "ACCEPTED", function(ok) r = ok end); return tostring(r) .. "|" .. #ANSWERED`)).toBe("false|0");
    const none = withCalendar({ api: false });
    expect(none.run(`local r; NS.calendar.reply("501", "ACCEPTED", function(ok) r = ok end); return tostring(r)`)).toBe("false");
  });

  it("reads a raid's planned end, also past midnight, and drops one that makes no sense (31 Dec 2026)", () => {
    const s = withCalendar();
    const end = (at: string, ends: string) => s.run(`GuildedRaids = { { id = "r1", title = "MC", at = "${at}", endAt = ${ends} } }
      local r = NS.calendar.discordRaids()[1]; return tostring(r.endsAt and r.endsAt - r.at)`);
    expect(end("2026-10-02T23:00:00.000Z", `"2026-10-03T02:30:00.000Z"`)).toBe(String(3.5 * 3600));
    expect(end("2026-10-02T23:00:00.000Z", "nil")).toBe("nil");
    expect(end("2026-10-02T23:00:00.000Z", `"2026-10-02T22:00:00.000Z"`)).toBe("nil");
    expect(end("2026-10-02T23:00:00.000Z", `"2026-10-10T22:00:00.000Z"`)).toBe("nil");
  });

  it("passes the bot's signup list through discordRaids", () => {
    const s = withCalendar();
    s.run(`GuildedRaids = { { id = "r1", title = "MC", at = "2026-10-02T18:00:00.000Z", core = "", note = "", signups = { { "Ann", "T", "WARRIOR", "S", 5 } } } }`);
    expect(s.run(`return NS.calendar.discordRaids()[1].signups[1][1]`)).toBe("Ann");
    s.run(`GuildedRaids[1].out = { "Kev" }`);
    expect(s.run(`return NS.calendar.discordRaids()[1].out[1]`)).toBe("Kev");
  });
});

describe("Calendar.lua automatic (owner, 10 Dec 2026: make calendar sync automatic)", () => {
  const RAIDS = `GuildedRaids = { { id = "r1", title = "Blackwing Lair", at = "2026-10-03T18:00:00.000Z", core = "", note = "" },
    { id = "r2", title = "Far raid", at = "2026-10-25T18:00:00.000Z", core = "", note = "" } }
    C_Calendar.AddEvent = function()
      CREATED.added = true; ADDED = (ADDED or 0) + 1
      EVENTS[3] = EVENTS[3] or {}
      table.insert(EVENTS[3], { title = CREATED.title, calendarType = "GUILD_EVENT", eventID = 900 + ADDED, startTime = { year = 2026, month = 10, monthDay = 3, hour = 21, minute = 0 } })
    end`;

  it("adds a Discord raid of the next two weeks on the officer's next click, once", () => {
    const s = withCalendar();
    s.run(RAIDS);
    cmd(s, "sync");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 60)`)).toBe("created");
    expect(s.run("return CREATED.title")).toBe("Blackwing Lair");
    expect(s.run("return CREATED.description")).toContain("[Guilded raid:r1]");
    expect(last(s)).toContain("Added Blackwing Lair to the guild calendar");
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 65))`)).toBe("nil"); // one action per 10 s at most
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 120))`)).toBe("nil"); // already there; the far raid waits
    expect(s.run("return ADDED")).toBe("1");
  });

  it("waits for a calendar read in this session, and never for members, in combat, with the calendar open or when off", () => {
    const s = withCalendar();
    s.run(RAIDS);
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 60))`)).toBe("nil"); // not read yet: could add it twice
    cmd(s, "sync");
    s.run("InCombatLockdown = function() return true end");
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 120))`)).toBe("nil");
    s.run("InCombatLockdown = nil; CalendarFrame = { IsShown = function() return true end }");
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 180))`)).toBe("nil");
    s.run("CalendarFrame = nil");
    cmd(s, "auto off");
    expect(last(s)).toContain("Automatic calendar: off");
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 240))`)).toBe("nil");
    cmd(s, "auto on");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 300)`)).toBe("created");
    const m = withCalendar({ officer: false });
    m.run(`NS.sendsToDiscord = function() return true end; ${RAIDS}; fire_event("PLAYER_LOGIN")`);
    expect(m.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 60))`)).toBe("nil");
  });

  it("does not add a raid cancelled on Discord, and stops on a build where the game refuses", () => {
    const s = withCalendar();
    s.run(`${RAIDS}; GuildedCancelledRaids = { "r1" }`);
    cmd(s, "sync");
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 60))`)).toBe("nil");
    const t = withCalendar();
    t.run(`${RAIDS}; NS.util.clientBuild = function() return "77" end
      C_Calendar.AddEvent = function() TRIES = (TRIES or 0) + 1; fire_event("ADDON_ACTION_BLOCKED", "Guilded", "UNKNOWN") end`);
    cmd(t, "sync");
    expect(t.run(`return NS.calendar.onWorldClick(NOW_UTC + 60)`)).toBe("create-refused");
    expect(t.run("return DB.calendarCreateRefused")).toBe("77");
    expect(last(t)).toContain("Use /guilded calendar create");
    expect(t.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 120))`)).toBe("nil");
    expect(t.run("return TRIES")).toBe("1");
  });

  it("also works from any key press, and passes every key on to the game", () => {
    const s = withCalendar();
    s.run(RAIDS);
    cmd(s, "sync");
    s.run(`NOW_UTC = NOW_UTC + 60; local f = NS.calendar.keyFrame; f:GetScript("OnKeyDown")(f, "W")`);
    expect(s.run("return ADDED")).toBe("1");
  });
});

// (11 Dec 2026) The bot makes the Discord raid of an in-game event with none: the scan carries the event's details, and
// Guilded's panel beside the game's Create Event window writes the core / loot / leader line into the description.
describe("Calendar.lua event details and the Create Event panel", () => {
  it("reads the event type, maker, description and the raid chosen in the event window", () => {
    const s = withCalendar();
    s.run(`C_Calendar.GetEventInfo = function() return { description = "[Guilded raid:x1] ", creator = "Kevin-Forever", eventType = 0, textureIndex = 2 } end
      C_Calendar.EventGetTextures = function(kind) return kind == 0 and { { title = "Barrow Deeps" }, { title = "Onyxia's Lair" } } or {} end
      EVENTS[2][1].eventType = 0`);
    cmd(s, "sync");
    expect(s.run("local e = DB.calendarEvents.events[1]; return e.kind .. '|' .. e.creator .. '|' .. e.instance .. '|' .. tostring(e.description)")).toBe("RAID|Kevin|Onyxia's Lair|nil");
    s.run(`C_Calendar.GetEventInfo = function() return { description = "Bring fire resist\\nCore: none | Loot: Soft reserve | Lead: volunteer", eventType = 3 } end`);
    cmd(s, "sync");
    expect(s.run("local e = DB.calendarEvents.events[1]; return e.kind .. '|' .. e.description")).toBe("MEETING|Bring fire resist\nCore: none | Loot: Soft reserve | Lead: volunteer");
  });

  it("keeps who made the event from the invite list when the event info has no maker", () => {
    const s = withCalendar();
    s.run(`EVENTS[2][1].invites[1].modStatus = "CREATOR"; EVENTS[2][1].invites[1].inviteStatus = 3`);
    cmd(s, "sync");
    expect(s.run("return DB.calendarEvents.events[1].creator")).toBe("Ann");
  });

  it("keeps each answer's class and the maker's class (11 Dec 2026)", () => {
    const s = withCalendar();
    s.run(`EVENTS[2][1].invites[1].modStatus = "CREATOR"; EVENTS[2][1].invites[1].inviteStatus = 3; EVENTS[2][1].invites[1].classFilename = "WARRIOR"
      EVENTS[2][1].invites[3].classFilename = "MAGE"; EVENTS[2][1].invites[4].classFilename = "not a class"`);
    cmd(s, "sync");
    expect(s.run("local e = DB.calendarEvents.events[1]; return e.creator .. '|' .. e.creatorClass")).toBe("Ann|WARRIOR");
    expect(s.run("local out = {} for _, i in ipairs(DB.calendarEvents.events[1].invites) do out[#out + 1] = i.name .. ':' .. tostring(i.class) end return table.concat(out, ',')"))
      .toBe("Bob:nil,Cy:MAGE,Eve:nil");
  });

  it("writes one choice line, replacing the one already there, and reads it back", () => {
    const s = withCalendar();
    s.run(`GuildedLoot = { cores = { { name = "Pull Before Ready" }, { name = "Tuesday" } } }`);
    expect(s.run('return NS.calendar.choiceLine({ loot = 1, lead = true }, "Kevin")')).toBe("Core: none | Loot: MS > OS +1 | Lead: Kevin");
    expect(s.run('return NS.calendar.choiceLine({ loot = 3, lead = false }, "Kevin")')).toBe("Core: none | Loot: Soft reserve | Lead: volunteer");
    expect(s.run('return NS.calendar.choiceLine({ core = "Tuesday" }, "Kevin")')).toBe("Core: Tuesday");
    expect(s.run('return NS.calendar.withChoiceLine("Bring flasks\\nCore: Tuesday\\n", "Core: none | Loot: MS > OS | Lead: Kevin")'))
      .toBe("Bring flasks\nCore: none | Loot: MS > OS | Lead: Kevin");
    expect(s.run('return NS.calendar.withChoiceLine("", "Core: Tuesday")')).toBe("Core: Tuesday");
    expect(s.run('local st = NS.calendar.readChoiceLine("x\\nCore: tuesday", NS.calendar.coreNames()); return tostring(st.core)')).toBe("Tuesday");
    expect(s.run('local st = NS.calendar.readChoiceLine("Core: none | Loot: Soft reserve | Lead: volunteer", {}); return tostring(st.core) .. st.loot .. tostring(st.lead)')).toBe("nil3false");
  });

  it("the panel's buttons cycle the choices and write them into the window's description box", () => {
    const s = withCalendar();
    s.run(`GuildedLoot = { cores = { { name = "Pull Before Ready" } } }
      function UnitName() return "Kevin" end
      BOX_TEXT = "Bring flasks"
      CalendarCreateEventDescriptionEdit = { GetText = function() return BOX_TEXT end, SetText = function(_, t) BOX_TEXT = t end }
      WINDOW = CreateFrame("Frame")
      NS.calendar.showPanel(WINDOW)`);
    s.run('NS.calendar.cyclePanel("loot")');
    expect(s.run("return BOX_TEXT")).toBe("Bring flasks\nCore: none | Loot: MS > OS | Lead: Kevin");
    s.run('NS.calendar.cyclePanel("lead")');
    expect(s.run("return BOX_TEXT")).toBe("Bring flasks\nCore: none | Loot: MS > OS | Lead: volunteer");
    s.run('NS.calendar.cyclePanel("core")');
    expect(s.run("return BOX_TEXT")).toBe("Bring flasks\nCore: Pull Before Ready");
    s.run('NS.calendar.cyclePanel("core")');
    expect(s.run("return BOX_TEXT")).toBe("Bring flasks\nCore: none | Loot: MS > OS | Lead: volunteer");
  });

  // Frames that keep what is set on them, and named ones as globals, like the game's.
  const NAMED = String.raw`
    local function region()
      local r = { shown = true, text = "" }
      setmetatable(r, { __index = function() return function(self) return self end end })
      function r:SetText(t) self.text = t end
      function r:GetText() return self.text end
      function r:Show() self.shown = true end
      function r:Hide() self.shown = false end
      function r:IsShown() return self.shown end
      function r:CreateFontString() return region() end
      return r
    end
    function CreateFrame(_, name) local f = region(); if name then _G[name] = f end return f end
  `;

  // 31 Dec 2026, seen in game: "Core: none (open raid)" beside an event of Pull Before Ready, whose core only Discord sets.
  it("shows the choices for an event the bot still has to make a raid of, never for a raid Discord has", () => {
    const s = withCalendar();
    s.run(`${NAMED} GuildedLoot = { cores = { { name = "Pull Before Ready" } } }
      function UnitName() return "Kevin" end
      BOX_TEXT, INFO = "", { title = "Chillhowl 10", description = "" }
      CalendarCreateEventDescriptionEdit = { GetText = function() return BOX_TEXT end, SetText = function(_, t) BOX_TEXT = t end }
      C_Calendar.GetEventInfo = function() return INFO end
      WINDOW = CreateFrame("Frame"); WINDOW.mode = "create"
      function open(mode) WINDOW.mode = mode; NS.calendar.showPanel(WINDOW); return tostring(GuildedCalendarPanel:IsShown()) end`);
    expect(s.run('return open("create")')).toBe("true");
    // The maker opens the event again before the bot read it: the choices are still theirs to change.
    expect(s.run('return open("edit")')).toBe("true");
    // Guilded's own event names its raid: also when this player's list does not have it, so nothing is said about its core.
    s.run(`INFO = { title = "Chillhowl 10", description = "[Guilded raid:raid_x]\\nGuilded raid - Pull Before Ready" }; BOX_TEXT = INFO.description`);
    expect(s.run('return open("edit")')).toBe("false");
    expect(s.run("return BOX_TEXT")).toBe("[Guilded raid:raid_x]\nGuilded raid - Pull Before Ready");
    // An event made by hand, which the raid list knows by its title and time.
    s.run(`INFO = { title = "Chillhowl 10", description = "" }; NS.raidSignup = { entryForOpenEvent = function() return { raidId = "raid_y", core = "Pull Before Ready" } end }`);
    expect(s.run('return open("edit")')).toBe("false");
    // A new event is never taken for the one that was open before.
    expect(s.run('return open("create")')).toBe("true");
    // Known to the game's calendar only.
    s.run(`NS.raidSignup = { entryForOpenEvent = function() return { calendarOnly = true } end }`);
    expect(s.run('return open("edit")')).toBe("true");
    s.run(`NS.raidSignup = nil; C_Calendar.GetEventInfo = nil`);
    expect(s.run('return open("edit")')).toBe("true");
  });

  it("says the whole guild sees the event when a core is picked for it", () => {
    const s = withCalendar();
    s.run(`${NAMED} GuildedLoot = { cores = { { name = "Pull Before Ready" } } }
      BOX_TEXT = ""
      CalendarCreateEventDescriptionEdit = { GetText = function() return BOX_TEXT end, SetText = function(_, t) BOX_TEXT = t end }
      NS.calendar.showPanel(CreateFrame("Frame"))`);
    expect(s.run("return GuildedCalendarPanel.hint:GetText()")).toContain("Click to change.");
    s.run('NS.calendar.cyclePanel("core")');
    expect(s.run("return GuildedCalendarPanel.hint:GetText()")).toBe("The whole guild sees a guild event. For a raid only the core sees, make it on Discord.");
    s.run('NS.calendar.cyclePanel("core")');
    expect(s.run("return GuildedCalendarPanel.hint:GetText()")).toContain("Click to change.");
  });

  it("never makes in game the Discord raid the bot made from an in-game event", () => {
    const s = withCalendar();
    s.run(`GuildedRaids = { { id = "g1", title = "Other title", at = "2026-10-02T18:00:00.000Z", core = "", note = "", gref = "501" } }`);
    cmd(s, "sync");
    expect(s.run("local r = NS.calendar.discordRaids()[1]; return tostring(NS.calendar.alreadyInGame(r))")).toBe("true");
  });
});

// (13 Dec 2026, owner: "why doesn't Vaquero show up in the game guild calendar as a sign up") Discord sign-ups go onto the
// in-game event's list: the event's maker or a moderator invites them and sets their status, one step per click.
describe("Calendar.lua Discord sign-ups into the in-game event", () => {
  const SETUP = String.raw`
    GuildedRaids = { { id = "r1", title = "Molten Core", at = "2026-10-02T18:00:00.000Z", core = "", note = "", gref = "501",
      signups = { { "Vaquero", "D", "HUNTER", "S", 5, "R" }, { "Bob", "H", "PRIEST", "S", 6 }, { "Maybe", "T", "WARRIOR", "M", 7 },
        { "Ingame", "D", "MAGE", "S", 0 }, { "Outsider", "D", "ROGUE", "S", 8 } } } }
    NS.isGuildMember = function(n) return n ~= "Outsider" end
    CAN_EDIT = true
    C_Calendar.EventCanEdit = function() return CAN_EDIT end
    INVITE_TYPE = 0 -- an invite event; a guild sign-up event is 1
    C_Calendar.GetEventInfo = function() return OPENED and { title = OPENED.title, inviteType = INVITE_TYPE } or nil end
    C_Calendar.EventInvite = function(name) INVITED = (INVITED or 0) + 1; table.insert(OPENED.invites, { name = name, inviteStatus = 0 }) end
    C_Calendar.EventSetInviteStatus = function(i, status) OPENED.invites[i].inviteStatus = status end`;
  const statusOf = (s: LuaSession, name: string) =>
    s.run(`for _, i in ipairs(EVENTS[2][1].invites) do if i.name == "${name}" then return tostring(i.inviteStatus) end end return "none"`);

  it("invites each Discord sign-up missing from the event and marks them signed up or tentative", () => {
    const s = withCalendar();
    s.run(SETUP);
    cmd(s, "sync");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 60)`)).toBe("opening");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 62)`)).toBe("invited");
    expect(statusOf(s, "Vaquero")).toBe("0");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 80)`)).toBe("status");
    expect(statusOf(s, "Vaquero")).toBe("6"); // Signed up
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 100)`)).toBe("invited");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 120)`)).toBe("status");
    expect(statusOf(s, "Maybe")).toBe("8"); // Tentative
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 140))`)).toBe("nil"); // nothing left
    expect(statusOf(s, "Bob")).toBe("8"); // already on the list: his own game answer stays
    expect(statusOf(s, "Ingame")).toBe("none"); // an in-game answer is not a Discord row
    expect(statusOf(s, "Outsider")).toBe("none"); // not in the guild
    expect(s.run("return INVITED")).toBe("2");
    cmd(s, "sync"); // the next scan sees them on the list
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 200))`)).toBe("nil");
    expect(s.run("return INVITED")).toBe("2");
  });

  // (31 Dec 2026, owner in game: "i keep getting this popup") "Members are automatically invited to sign up for this event."
  it("never invites to a guild sign-up event, nor to one whose kind the game does not say", () => {
    for (const kind of ["1", "nil"]) {
      const s = withCalendar();
      s.run(`${SETUP}; INVITE_TYPE = ${kind}`);
      cmd(s, "sync");
      for (const at of [60, 62, 80, 100, 120]) expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + ${at}))`)).toBe("nil");
      expect(s.run("return tostring(INVITED)")).toBe("nil");
    }
    const late = withCalendar(); // read as an invite event, but the event open at the click is a sign-up event
    late.run(SETUP);
    cmd(late, "sync");
    expect(late.run(`return NS.calendar.onWorldClick(NOW_UTC + 60)`)).toBe("opening");
    late.run("INVITE_TYPE = 1");
    for (const at of [62, 80, 100]) late.run(`NS.calendar.onWorldClick(NOW_UTC + ${at})`);
    expect(late.run("return tostring(INVITED)")).toBe("nil");
  });

  // The owner's picture of 31 Dec 2026: "The game did not add ... to the calendar event Mount Hyjal." four times in a row.
  it("says nothing in chat about the sign-ups of a guild sign-up event, however many", () => {
    const s = withCalendar();
    s.run(`${SETUP}; INVITE_TYPE = 1; for i = 1, 12 do table.insert(GuildedRaids[1].signups, { "Player" .. i, "D", "MAGE", "S", 10 + i }) end`);
    cmd(s, "sync");
    const before = lines(s);
    for (let at = 60; at < 1500; at += 20) expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + ${at}))`)).toBe("nil");
    expect(lines(s)).toBe(before);
    expect(s.run("return tostring(INVITED)")).toBe("nil");
  });

  it("still marks a can't-come player Out on a sign-up event, only where the game offers that status", () => {
    const run = (options: string) => {
      const s = withCalendar();
      s.run(`${SETUP}; INVITE_TYPE = 1; GuildedRaids[1].out = { "Ann" }; C_Calendar.EventGetStatusOptions = function() return ${options} end`);
      cmd(s, "sync");
      s.run(`NS.calendar.onWorldClick(NOW_UTC + 60); NS.calendar.onWorldClick(NOW_UTC + 62); NS.calendar.onWorldClick(NOW_UTC + 80)`);
      expect(s.run("return tostring(INVITED)")).toBe("nil");
      return statusOf(s, "Ann-Realm");
    };
    expect(run("{ { status = 4 }, { status = 6 } }")).toBe("4");
    expect(run("{ { status = 6 } }")).toBe("1");
  });

  it("stops inviting to an event after the game's first calendar error window", () => {
    const s = withCalendar();
    s.run(`${SETUP}; C_Calendar.EventInvite = function() INVITED = (INVITED or 0) + 1; fire_event("CALENDAR_UPDATE_ERROR", "SOME_REASON") end`);
    cmd(s, "sync");
    for (const at of [60, 62, 80, 100, 120]) s.run(`NS.calendar.onWorldClick(NOW_UTC + ${at})`);
    expect(s.run("return INVITED")).toBe("1");
    cmd(s, "sync"); // nor after the next read
    for (const at of [200, 202, 220]) s.run(`NS.calendar.onWorldClick(NOW_UTC + ${at})`);
    expect(s.run("return INVITED")).toBe("1");
  });

  it("finds the guild character of a Discord name, and skips a name two characters share", () => {
    const s = withCalendar();
    s.run(`DB.roster = { ["Vaquero Gordo"] = { inGuild = true }, ["Frank Shifter"] = {}, ["Frank Tank"] = {}, ["Gone Guy"] = { inGuild = false } }
      NS.isGuildMember = function(n) local e = DB.roster[n]; return e ~= nil and e.inGuild ~= false end`);
    expect(s.run(`return NS.calendar.guildName("Vaquero")`)).toBe("Vaquero Gordo");
    expect(s.run(`return NS.calendar.guildName("vaquero gordo")`)).toBe("Vaquero Gordo");
    expect(s.run(`return tostring(NS.calendar.guildName("Frank"))`)).toBe("nil");
    expect(s.run(`return tostring(NS.calendar.guildName("Gone"))`)).toBe("nil");
    expect(s.run(`return NS.calendar.guildName("Frank Tank")`)).toBe("Frank Tank");
  });

  it("works for the event's maker who is no officer, and never for a player who cannot edit the event", () => {
    const m = withCalendar({ officer: false });
    m.run(`NS.sendsToDiscord = function() return true end; ${SETUP}; fire_event("PLAYER_LOGIN")`); // its quiet scan
    expect(m.run(`return NS.calendar.onWorldClick(NOW_UTC + 60)`)).toBe("opening");
    expect(m.run(`return NS.calendar.onWorldClick(NOW_UTC + 62)`)).toBe("invited");
    const o = withCalendar();
    o.run(`${SETUP}; CAN_EDIT = false`);
    cmd(o, "sync");
    expect(o.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 60))`)).toBe("nil");
  });

  it("moves the in-game event of a Discord raid that was moved, with its title and start line, once", () => {
    const s = withCalendar();
    s.run(`GuildedRaids = { { id = "r1", title = "Molten Core 2", at = "2026-10-02T19:30:00.000Z", core = "", note = "" } }
      CAN_EDIT = true
      C_Calendar.EventCanEdit = function() return CAN_EDIT end
      EVENTS[2][1].description = "[Guilded raid:r1]\\nStarts 21:00 (UTC+0, as on Discord). The calendar shows realm time: 21:00.\\nBring flasks"
      C_Calendar.GetEventInfo = function() return OPENED and { title = OPENED.title, description = OPENED.description } or nil end
      C_Calendar.EventSetTitle = function(t) PENDING = PENDING or {}; PENDING.title = t end
      C_Calendar.EventSetDescription = function(t) PENDING = PENDING or {}; PENDING.description = t end
      C_Calendar.EventSetDate = function(m, d, y) PENDING = PENDING or {}; PENDING.date = y .. "-" .. m .. "-" .. d end
      C_Calendar.EventSetTime = function(h, m) PENDING = PENDING or {}; PENDING.time = h .. ":" .. m end
      C_Calendar.UpdateEvent = function() UPDATED = (UPDATED or 0) + 1; for k, v in pairs(PENDING) do OPENED[k] = v end end`);
    cmd(s, "sync");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 60)`)).toBe("opening");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 62)`)).toBe("moved");
    expect(s.run("return EVENTS[2][1].title .. '|' .. EVENTS[2][1].date .. '|' .. EVENTS[2][1].time")).toBe("Molten Core 2|2026-10-2|22:30");
    const description = s.run("return EVENTS[2][1].description");
    expect(description.startsWith("[Guilded raid:r1]\nStarts ")).toBe(true);
    expect(description).toContain("In the calendar: 22:30.");
    expect(description.endsWith("\nBring flasks")).toBe(true);
    expect(description.match(/Starts/g)?.length).toBe(1);
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 100))`)).toBe("nil");
    expect(s.run("return UPDATED")).toBe("1");
  });

  it("marks Out a player still coming in game who said can't come on Discord", () => {
    const s = withCalendar();
    s.run(SETUP);
    s.run(`GuildedRaids[1].signups = {}; GuildedRaids[1].out = { "Ann", "Cy" }`); // Ann is Available in game, Cy already Declined
    cmd(s, "sync");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 60)`)).toBe("opening");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 62)`)).toBe("status");
    expect(statusOf(s, "Ann-Realm")).toBe("4");
    expect(statusOf(s, "Cy")).toBe("2");
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 80))`)).toBe("nil");
  });

  it("gives up on a name the game does not add after two tries, and stops on a build where the game refuses", () => {
    const s = withCalendar();
    s.run(`${SETUP}; C_Calendar.EventInvite = function() INVITED = (INVITED or 0) + 1 end`);
    cmd(s, "sync");
    s.run(`NS.calendar.onWorldClick(NOW_UTC + 60)`);
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 62)`)).toBe("invited");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 80)`)).toBe("invited");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 100)`)).toBe("skipped");
    // One line with every name, once nobody is left to try (Kevin's picture of 31 Dec 2026 had one line per player).
    expect(lines(s)).not.toContain("did not add");
    for (const at of [120, 140, 160]) s.run(`NS.calendar.onWorldClick(NOW_UTC + ${at})`);
    expect(lines(s).match(/did not add/g)).toHaveLength(1);
    expect(last(s)).toContain("The game did not add 2 players to the calendar event Molten Core: Vaquero, Maybe. Invite them from the event window.");
    const one = withCalendar();
    one.run(`${SETUP}; GuildedRaids[1].signups = { GuildedRaids[1].signups[1] }; C_Calendar.EventInvite = function() end`);
    cmd(one, "sync");
    for (const at of [60, 62, 80, 100]) one.run(`NS.calendar.onWorldClick(NOW_UTC + ${at})`);
    expect(last(one)).toContain("The game did not add Vaquero to the calendar event Molten Core.");
    const t = withCalendar();
    t.run(`${SETUP}; NS.util.clientBuild = function() return "88" end
      C_Calendar.EventInvite = function() TRIES = (TRIES or 0) + 1; fire_event("ADDON_ACTION_BLOCKED", "Guilded", "UNKNOWN") end`);
    cmd(t, "sync");
    t.run(`NS.calendar.onWorldClick(NOW_UTC + 60)`);
    expect(t.run(`return NS.calendar.onWorldClick(NOW_UTC + 62)`)).toBe("invite-refused");
    expect(t.run("return DB.calendarInviteRefused")).toBe("88");
    expect(t.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 120))`)).toBe("nil");
    expect(t.run("return TRIES")).toBe("1");
  });
});

// (27 Dec 2026, owner: "make sure they dont also sync to everyones calendar in game but only to those that are supposed to see")
describe("Calendar.lua private core raids", () => {
  const CORE = (extra = "") => `GuildedCoreRaids = { { id = "c1", title = "Core night", at = "2026-10-03T18:00:00.000Z", core = "Pull", note = ""${extra} } }
    CREATEDKINDS = {}
    C_Calendar.CreatePlayerEvent = function() CREATED = { kind = "player" } end
    C_Calendar.GetEventInfo = function() return OPENED and { title = OPENED.title, description = OPENED.description, inviteType = CORE_INVITE_TYPE or 0 } or nil end
    C_Calendar.EventCanEdit = function() return OPENED and OPENED.mine == true end
    C_Calendar.EventInvite = function(name) INVITES = INVITES or {}; INVITES[#INVITES + 1] = name; OPENED.invites[#OPENED.invites + 1] = { name = name, inviteStatus = 0 } end
    C_Calendar.EventSetInviteStatus = function() STATUS_SET = true end
    C_Calendar.AddEvent = function()
      CREATEDKINDS[#CREATEDKINDS + 1] = CREATED.kind
      EVENTS[3] = EVENTS[3] or {}
      table.insert(EVENTS[3], { title = CREATED.title, description = CREATED.description, mine = true, invites = {}, calendarType = CREATED.kind == "player" and "PLAYER" or "GUILD_EVENT", eventID = 700,
        startTime = { year = 2026, month = 10, monthDay = 3, hour = 21, minute = 0 } })
    end`;

  it("never makes a guild event of one, on any officer's click or by hand", () => {
    const s = withCalendar();
    s.run(CORE());
    cmd(s, "sync");
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 60))`)).toBe("nil");
    cmd(s, "create");
    s.run("NS.calendar.createMissing()");
    expect(s.run("return #CREATEDKINDS")).toBe("0");
    expect(s.run("return #NS.calendar.discordRaids() .. '/' .. #NS.calendar.coreRaids()")).toBe("0/1");
  });

  it("the maker's addon adds one event of their own and invites the core, once each, without answering for them", () => {
    const s = withCalendar({ officer: false });
    s.run(`NS.sendsToDiscord = function() return true end; ${CORE(', make = true, invite = { "Thrall", "Jaina" }')}`);
    s.run("NS.calendar.sync(true, true)");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 60)`)).toBe("created");
    expect(s.run("return table.concat(CREATEDKINDS, ',') .. '|' .. CREATED.description:match('%[.-%]')")).toBe("player|[Guilded raid:c1]");
    expect(last(s)).toContain("the guild does not see it");
    s.run("NS.calendar.sync(true, true)");
    s.run("for i = 1, 12 do NS.calendar.onWorldClick(NOW_UTC + 60 + i * 20) end");
    expect(s.run("return table.concat(INVITES, ',')")).toBe("Thrall,Jaina");
    expect(s.run("return #CREATEDKINDS .. tostring(STATUS_SET)")).toBe("1nil");
    // Deleted by hand: not made again.
    s.run("EVENTS[3] = {}; NS.calendar.sync(true, true)");
    expect(s.run(`return tostring(NS.calendar.onWorldClick(NOW_UTC + 900))`)).toBe("nil");
  });

  it("moves its one event when the raid gets another time on Discord, and keeps the invites", () => {
    const s = withCalendar({ officer: false });
    s.run(`NS.sendsToDiscord = function() return true end; ${CORE(', make = true, invite = { "Thrall", "Jaina" }')}`);
    s.run("NS.calendar.sync(true, true)");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 60)`)).toBe("created");
    s.run("NS.calendar.sync(true, true)");
    s.run("for i = 1, 12 do NS.calendar.onWorldClick(NOW_UTC + 60 + i * 20) end");
    s.run(`GuildedCoreRaids[1].at = "2026-10-03T20:00:00.000Z"
      C_Calendar.EventSetTitle = function(t) OPENED.title = t end
      C_Calendar.EventSetDescription = function(t) OPENED.description = t end
      C_Calendar.EventSetDate = function(m, d, y) OPENED.startTime.month, OPENED.startTime.monthDay, OPENED.startTime.year = m, d, y end
      C_Calendar.EventSetTime = function(h, m) OPENED.startTime.hour, OPENED.startTime.minute = h, m end
      C_Calendar.UpdateEvent = function() UPDATED = (UPDATED or 0) + 1 end
      NS.calendar.sync(true, true); RESULTS = {}
      for i = 1, 6 do RESULTS[#RESULTS + 1] = tostring(NS.calendar.onWorldClick(NOW_UTC + 600 + i * 20)) end`);
    expect(s.run("return table.concat(RESULTS, ',')")).toContain("moved");
    expect(s.run("return #EVENTS[3] .. '|' .. EVENTS[3][1].startTime.hour .. '|' .. #EVENTS[3][1].invites .. '|' .. UPDATED .. '|' .. #CREATEDKINDS")).toBe("1|23|2|1|1");
  });

  it("invites nobody when the game says the event takes no invites, and stops at the game's first error window", () => {
    const setup = CORE(', make = true, invite = { "Thrall", "Jaina" }');
    const signUp = withCalendar({ officer: false });
    signUp.run(`NS.sendsToDiscord = function() return true end; ${setup}; CORE_INVITE_TYPE = 1`);
    const failing = withCalendar({ officer: false });
    failing.run(`NS.sendsToDiscord = function() return true end; ${setup}
      C_Calendar.EventInvite = function(name) INVITES = INVITES or {}; INVITES[#INVITES + 1] = name; fire_event("CALENDAR_UPDATE_ERROR", "refused") end`);
    for (const s of [signUp, failing]) {
      s.run("NS.calendar.sync(true, true)");
      expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 60)`)).toBe("created");
      s.run("NS.calendar.sync(true, true)");
      s.run("for i = 1, 12 do NS.calendar.onWorldClick(NOW_UTC + 60 + i * 20) end");
    }
    expect(signUp.run("return tostring(INVITES)")).toBe("nil");
    expect(failing.run("return table.concat(INVITES, ',')")).toBe("Thrall");
  });

  it("reads the core raid's event for its players, and no other private invitation", () => {
    const s = withCalendar();
    s.run(`${CORE()}
      EVENTS[3] = { { title = "Core night", description = "[Guilded raid:c1]", calendarType = "PLAYER", eventID = 700, startTime = { year = 2026, month = 10, monthDay = 3, hour = 21, minute = 0 }, invites = { { name = "Ann", inviteStatus = 1 } } },
        { title = "Core night", description = "just drinks", calendarType = "PLAYER", eventID = 701, startTime = { year = 2026, month = 10, monthDay = 3, hour = 22, minute = 0 }, invites = { { name = "Bob", inviteStatus = 1 } } } }`);
    cmd(s, "sync");
    expect(s.run("local t = {}; for _, e in ipairs(DB.calendarEvents.events) do t[#t + 1] = e.ref end; return table.concat(t, ',')")).toBe("501,700");
  });

  it("remembers a client that refuses it, apart from guild events", () => {
    const s = withCalendar();
    s.run(`${CORE(', make = true, invite = {}')}; NS.util.clientBuild = function() return "77" end
      C_Calendar.AddEvent = function() TRIES = (TRIES or 0) + 1; fire_event("ADDON_ACTION_BLOCKED", "Guilded", "UNKNOWN") end`);
    cmd(s, "sync");
    expect(s.run(`return NS.calendar.onWorldClick(NOW_UTC + 60)`)).toBe("create-refused");
    s.run(`NS.calendar.onWorldClick(NOW_UTC + 120)`);
    expect(s.run("return TRIES .. DB.calendarCoreRefused .. tostring(DB.calendarCreateRefused)")).toBe("177nil");
  });
});
