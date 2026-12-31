import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it, vi } from "vitest";
vi.setConfig({ testTimeout: 300000 });
import { newLuaSession, type LuaSession } from "./harness.js";

// Guild leader setup (NV3, 26 December 2026, Modules/LeaderSetup.lua): four pages inside the first-run window for officers.
// Members keep the window they had, nobody is asked twice, and nothing leaves the game without its own button.
let session: LuaSession | undefined;
afterAll(() => { session?.close(); session = undefined; });

const toc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "addon", "Guilded", "Guilded.toc"), "utf8");
const FILES = toc.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.endsWith(".lua")).map((l) => l.replace(/\\/g, "/"));

const WORLD = String.raw`
  local numbers = { GetWidth = 100, GetHeight = 100, GetEffectiveScale = 1, GetFrameLevel = 1, GetLeft = 0, GetTop = 0, GetRight = 100, GetBottom = 0, GetStringWidth = 50 }
  function CreateFrame(kind, name)
    local f = { scripts = {}, shown = true, text = "", enabled = true }
    setmetatable(f, { __index = function(_, k)
      if numbers[k] then return function() return numbers[k] end end
      if k == "GetText" then return function(self) return self.text end end
      if k == "SetText" then return function(self, v) self.text = v or "" end end
      if k == "Show" then return function(self) self.shown = true end end
      if k == "Hide" then return function(self) self.shown = false end end
      if k == "IsShown" then return function(self) return self.shown end end
      if k == "Enable" then return function(self) self.enabled = true end end
      if k == "Disable" then return function(self) self.enabled = false end end
      if k == "HasFocus" or k == "GetChecked" or k == "IsVisible" then return function() return false end end
      if k == "GetCenter" then return function() return 0, 0 end end
      if k == "CreateFontString" or k == "CreateTexture" then return function() return CreateFrame() end end
      return function(self) return self end
    end })
    f.SetScript = function(self, n, fn) self.scripts[n] = fn end
    f.GetScript = function(self, n) return self.scripts[n] end
    f.HookScript = function(self, n, fn) self.scripts[n] = self.scripts[n] or fn end
    if name then NAMED = NAMED or {}; NAMED[name] = f; f.shown = false end
    FRAMES[#FRAMES + 1] = f
    return f
  end
  Minimap = CreateFrame(); UIParent = CreateFrame(); GameTooltip = CreateFrame(); UISpecialFrames = {}
  function UnitIsPlayer() return true end
  GuildedDB = nil; NS = {}
  MOCK_UNITS = { player = { name = "Kev", buffs = {} } }
  function GetInventoryItemLink() return nil end
  function GetInventoryItemDurability() return nil end
  function InCombatLockdown() return IN_COMBAT end
  function IsInInstance() return false, "none" end
  RANK = 0
  function GetGuildInfo() return "Test Guild", "Rank", RANK end
  C_Timer = { After = function(delay, fn) TIMERS[#TIMERS + 1] = { delay = delay, fn = fn } end }
  TIMERS, SAID = {}, {}
  SendChatMessage = function(text, channel) SAID[#SAID + 1] = tostring(channel) .. ": " .. text end
  C_ChatInfo.SendChatMessage = SendChatMessage
  function runTimers() local t = TIMERS; TIMERS = {}; for _, x in ipairs(t) do x.fn() end end
  -- The game's calendar: one day's guild events, kept by day number.
  CALENDAR = { days = {}, added = 0 }
  C_DateAndTime = { GetCurrentCalendarTime = function() return { year = 2027, month = 1, monthDay = 15, hour = 8, minute = 0 } end }
  CALENDAR_API = {
    OpenCalendar = function() end, SetAbsMonth = function() end, CanAddEvent = function() return true end,
    GetNumDayEvents = function(offset, day) return #(CALENDAR.days[offset .. "/" .. day] or {}) end,
    GetDayEvent = function(offset, day, i) return CALENDAR.days[offset .. "/" .. day][i] end,
    CreateGuildSignUpEvent = function() CALENDAR.draft = { calendarType = "GUILD_EVENT", startTime = {} } end,
    EventSetTitle = function(v) CALENDAR.draft.title = v end, EventSetDescription = function(v) CALENDAR.draft.description = v end,
    EventSetType = function(v) CALENDAR.draft.eventType = v end,
    EventSetDate = function(m, d, y) local t = CALENDAR.draft.startTime; t.month, t.monthDay, t.year = m, d, y end,
    EventSetTime = function(h, m) local t = CALENDAR.draft.startTime; t.hour, t.minute = h, m end,
    AddEvent = function() CALENDAR.added = CALENDAR.added + 1; CALENDAR.last = CALENDAR.draft end }
  -- What the server does a moment later.
  function calendarAnswers() local t = CALENDAR.last.startTime; local k = (t.month - 1) .. "/" .. t.monthDay; CALENDAR.days[k] = { CALENDAR.last } end
`;

// One session for the file (loading the whole addon is slow); every test starts from a guild leader's fresh install.
function addon(): LuaSession {
  if (!session) {
    session = newLuaSession();
    session.run(WORLD);
    for (const file of FILES) session.load(file);
    session.run(`fire_event("PLAYER_LOGIN"); W = NS.firstRunSetup; M = NS.leaderSetup`);
  }
  session.run(`
    IN_COMBAT = false; RANK = 0; C_Calendar = CALENDAR_API; CALENDAR.days, CALENDAR.added, CALENDAR.last = {}, 0, nil
    fire_event("PLAYER_REGEN_ENABLED"); fire_event("PLAYER_ENTERING_WORLD")
    if W.frame() then W.frame():Hide() end
    local d, s = NS.getDb(), NS.getSettings()
    GuildedStandings, GuildedRaids, GuildedCompanion = nil, nil, nil
    d.setupWizard, d.localGuild, d.lootRules, d.standings, d.officerBridge, d.calendarEvents = nil, nil, nil, nil, nil, nil
    s.setupMode, s.activeCore, s.lootMode = "local", nil, nil
    TIMERS, SAID, CHAT_LOG = {}, {}, {}
    F = function() return W.frame() end
    function press(b) assert(b.shown and b.enabled, "not pressable"); b.scripts.OnClick(b) end
    -- The visible button with this text.
    function button(text) for _, f in ipairs(FRAMES) do if f.scripts.OnClick and f.text == text then return f end end error("no button " .. text) end
  `);
  return session;
}
const at = (s: LuaSession) => s.run(`return tostring(W.path) .. ":" .. tostring(W.current())`);

describe("who gets the guild leader pages", () => {
  it("leaves a member's window as it was: no question, the same five steps", () => {
    const s = addon();
    s.run(`RANK = 4; NS.runCommand("setup")`);
    expect(s.run(`return tostring(M.asks()) .. tostring(button("Yes, set up my guild").shown and M.asks())`)).toBe("falsefalse");
    expect(s.run(`return F().counter.text .. "|" .. F().header.text .. "|" .. M.render(F(), "welcome", 100)`)).toBe("Step 1 of 5|Guilded setup|0");
    s.run(`press(F().next)`);
    expect(at(s)).toBe("nil:companion");
    s.run(`NS.runCommand("setup leader")`);
    expect(at(s)).toBe("nil:companion");
    expect(s.chat().join("\n")).toContain("for the guild master and the rank just below");
  });

  it("asks the guild leader and officers on the welcome page, and only until they answered", () => {
    const s = addon();
    s.run(`NS.runCommand("setup")`);
    expect(s.run(`return tostring(M.asks()) .. M.render(F(), "welcome", 100)`)).toBe("true84");
    s.run(`press(button("No, just me"))`);
    expect(at(s)).toBe("nil:companion");
    s.run(`NS.runCommand("setup")`);
    expect(s.run(`return tostring(M.asks())`)).toBe("false");
    // The command still opens the pages.
    s.run(`NS.runCommand("setup leader")`);
    expect(at(s)).toBe("leader:bot");
  });

  it("does not ask a guild that is set up already", () => {
    const s = addon();
    s.run(`GuildedStandings = { updatedAt = "2027-01-14T10:00:00Z" }; NS.getSettings().setupMode = "connected"
      NS.getDb().lootRules = { default = "EPGP", cores = { { id = "c1", name = "Tuesday", mode = "COUNCIL" } } }`);
    expect(s.run(`return tostring(M.asks())`)).toBe("false");
  });

  it("opens nothing by itself for someone who closed or finished the setup before", () => {
    const s = addon();
    for (const field of ["done", "dismissed"]) {
      s.run(`NS.getDb().setupWizard = { ${field} = true }; TIMERS = {}; fire_event("PLAYER_ENTERING_WORLD"); runTimers()`);
      expect(s.run(`return tostring(W.isOpen())`)).toBe("false");
    }
    expect(s.run(`return #SAID`)).toBe("0");
  });
});

describe("walking the pages", () => {
  it("goes through the five pages and on to the member steps at the companion", () => {
    const s = addon();
    s.run(`NS.runCommand("setup"); press(button("Yes, set up my guild"))`);
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) { seen.push(at(s) + " " + s.run(`return F().counter.text`)); s.run(`press(F().next)`); }
    expect(seen).toEqual(["leader:bot Step 1 of 5", "leader:loot Step 2 of 5", "leader:raid Step 3 of 5", "leader:officers Step 4 of 5", "leader:share Step 5 of 5"]);
    expect(at(s)).toBe("nil:companion");
    expect(s.run(`return tostring(M.asks())`)).toBe("false");
    // Walking through sent and changed nothing.
    expect(s.run(`return #SAID .. "|" .. CALENDAR.added .. "|" .. tostring(M.core())`)).toBe("0|0|nil");
  });

  it("goes back to the question, and ends with Finish when the member setup was done before", () => {
    const s = addon();
    s.run(`NS.runCommand("setup"); press(button("Yes, set up my guild")); press(F().back)`);
    expect(at(s)).toBe("nil:welcome");
    s.run(`NS.getDb().setupWizard.done = true; NS.runCommand("setup leader"); W.go(5)`);
    expect(s.run(`return F().next.text`)).toBe("Finish");
    s.run(`press(F().next)`);
    expect(s.run(`return tostring(W.isOpen())`)).toBe("false");
  });

  it("comes back on the same page after a fight, and waits when asked for during one", () => {
    const s = addon();
    s.run(`NS.runCommand("setup leader"); W.go(3); IN_COMBAT = true; fire_event("PLAYER_REGEN_DISABLED")`);
    expect(s.run(`return tostring(W.isOpen())`)).toBe("false");
    s.run(`IN_COMBAT = false; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(s.run(`return tostring(W.isOpen())`) + at(s)).toBe("trueleader:raid");
    s.run(`F():Hide(); IN_COMBAT = true; NS.runCommand("setup leader")`);
    expect(s.run(`return tostring(W.isOpen())`)).toBe("false");
    s.run(`IN_COMBAT = false; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(at(s)).toBe("leader:bot");
  });
});

describe("the bot page", () => {
  it("gives the officer page to copy and says what waits for approval", () => {
    const s = addon();
    s.run(`NS.runCommand("setup leader")`);
    expect(s.run(`return F().body.text`)).toContain("once your server is approved");
    expect(s.run(`return M.render(F(), "bot", 100)`)).toBe("40");
    const paths = JSON.parse(readFileSync("site/pages.json", "utf8")) as unknown;
    expect(JSON.stringify(paths)).toContain('"path":"guide/officers/"');
    expect(s.run(`return M.PAGE .. " " .. M.PAGE_FR`)).toBe("https://guildedwow.com/guide/officers/ https://guildedwow.com/fr/guide/officers/");
    // "The first button on that page adds the bot".
    for (const file of ["site/pages/guide-officers.md", "site/pages/guide-officers.fr.md"]) {
      const first = /<a class="button"[^>]*href="([^"]+)"/.exec(readFileSync(file, "utf8"));
      expect(first?.[1], file).toContain("https://discord.com/oauth2/authorize");
    }
  });

  it("is ticked once Discord data arrives, not from an officer's in-game standings", () => {
    const s = addon();
    s.run(`NS.getDb().standings = { updatedAt = "2027-01-14T10:00:00Z", players = {}, localPublish = true, from = "Kev (in game)" }`);
    expect(s.run(`return tostring(M.stepDone("bot"))`)).toBe("false");
    s.run(`NS.getDb().standings = { updatedAt = "2027-01-14T10:00:00Z", players = {}, from = "companion" }; NS.runCommand("setup leader")`);
    expect(s.run(`return tostring(M.stepDone("bot")) .. M.render(F(), "bot", 100)`)).toBe("true0");
    expect(s.run(`return F().body.text`)).toContain("the bot is connected");
  });
});

describe("the loot page", () => {
  it("saves nothing until Save, then makes the raid team with that rule", () => {
    const s = addon();
    s.run(`NS.runCommand("setup leader"); W.go(2)`);
    expect(s.run(`return tostring(button("Save loot rule").enabled)`)).toBe("false");
    s.run(`local rows = {}; for _, f in ipairs(FRAMES) do if rawget(f, "help") then rows[#rows + 1] = f end end; press(rows[2])`);
    expect(s.run(`return tostring(M.core()) .. tostring(button("Save loot rule").enabled)`)).toBe("niltrue");
    s.run(`press(button("Save loot rule"))`);
    expect(s.run(`local c = M.core(); return c.name .. "|" .. c.mode .. "|" .. NS.loot.mode()`)).toBe("Main raid|COUNCIL|COUNCIL");
    expect(s.run(`return tostring(M.stepDone("loot")) .. " " .. F().body.text`)).toContain("Saved: Main raid (loot council)");
  });

  // A newcomer ticks a rule and presses Next: the choice must not get lost (10.4.0 newcomer pass).
  it("keeps the ticked rule on Next, on this PC only, and leaves no rule when nothing is ticked", () => {
    const s = addon();
    s.run(`NS.runCommand("setup leader"); W.go(2); press(F().next)`);
    expect(s.run(`return tostring(M.core()) .. tostring(W.current())`)).toBe("nilraid");
    s.run(`W.go(2); local rows = {}; for _, f in ipairs(FRAMES) do if rawget(f, "help") then rows[#rows + 1] = f end end; press(rows[3]); press(F().next)`);
    expect(s.run(`local c = M.core(); return tostring(W.current()) .. "|" .. tostring(c and c.mode == NS.loot.mode()) .. "|" .. #NS.localGuild.rules().cores .. "|" .. #SAID`)).toBe("raid|true|1|0");
    // Going back and on again changes nothing.
    s.run(`W.go(2); press(F().next)`);
    expect(s.run(`return #NS.localGuild.rules().cores`)).toBe("1");
  });

  it("offers MS over OS, +1, the rule most new guilds start with, and it runs the drop that way", () => {
    const s = addon();
    s.run(`M.saveLoot("MS_OS_PLUS1", "Main raid")`);
    expect(s.run(`return M.core().mode .. "|" .. NS.loot.mode() .. "|" .. NS.loot.label(NS.loot.mode())`)).toBe("MS_OS_PLUS1|MS_OS_PLUS1|MS > OS rolls, +1");
    s.run(`NS.runCommand("sim start"); NS.runCommand("drop Cape")`);
    expect(s.run(`return NS.council.current.kind`)).toBe("msos");
    s.run(`NS.council.current = nil; NS.runCommand("end"); NS.runCommand("sim clear")`);
  });

  it("goes from the setup to the first loot given without another setting", () => {
    const s = addon();
    s.run(`NS.runCommand("setup leader"); W.go(2)
      ROWS = {}; for _, f in ipairs(FRAMES) do if rawget(f, "help") then ROWS[#ROWS + 1] = f end end
      press(ROWS[1]); press(F().next)
      NS.runCommand("sim start"); NS.runCommand("bid start 10 Cape")
      NS.bidding.addBid("Testbravo", 25); NS.bidding.addBid("Testalpha", 40); NS.runCommand("bid award")`);
    // The winner is written down with the price at once: nothing else had to be set.
    expect(s.chat().join("\n")).toContain("Recorded loot: Cape -> Testalpha.");
    expect(s.chat().join("\n")).toContain("Testalpha EP 0, GP 40 (Bid: Cape)");
    s.run(`NS.runCommand("end"); NS.runCommand("sim clear")`);
    expect(s.run(`return tostring(NS.getActiveRaid())`)).toBe("nil");
  });

  it("changes the rule of the team that is there, without a second team", () => {
    const s = addon();
    s.run(`NS.localGuild.create("Tuesday MC"); NS.localGuild.configure(M.core().id, "RESERVE", 3); M.saveLoot("PRIORITY", "Main raid")`);
    expect(s.run(`local c = NS.localGuild.rules().cores; return #c .. c[1].name .. c[1].mode .. c[1].reserves`)).toBe("1Tuesday MCPRIORITY3");
  });

  it("leaves a connected guild's rules to Discord", () => {
    const s = addon();
    s.run(`NS.getSettings().setupMode = "connected"; NS.getDb().lootRules = { default = "EPGP", cores = { { id = "c1", name = "Tuesday", mode = "COUNCIL" } } }
      NS.runCommand("setup leader"); W.go(2)`);
    expect(s.run(`return F().body.text`)).toContain("come from Discord: Tuesday (loot council)");
    expect(s.run(`return M.render(F(), "loot", 100) .. NS.getSettings().setupMode`)).toBe("0connected");
  });
});

describe("Home for somebody new", () => {
  const home = (s: LuaSession) => {
    s.run(`NS.openToolsPage("Home")`);
    return s.run(`local h = NS.windowState().homeLinks; local out = {}
      for _, k in ipairs({ "Calendar", "Setup" }) do out[#out + 1] = h[k].shown and h[k].text or "hidden" end
      return table.concat(out, "|") .. "|" .. (NS.windowState().homeNow.text:gsub("%c", " / "))`);
  };

  it("gives the guild leader the way into the setup, until it is done", () => {
    const s = addon();
    const first = home(s);
    expect(first).toContain("Calendar|Set up my guild|");
    expect(first).toContain("No loot rule chosen yet. /guilded setup leader sets one in a few clicks.");
    s.run(`press(NS.windowState().homeLinks.Setup)`);
    expect(at(s)).toBe("leader:bot");
    s.run(`M.saveLoot("RESERVE", "Main raid"); M.finish(); W.complete(); F():Hide()`);
    const done = home(s);
    expect(done).toContain("Calendar|hidden|");
    expect(done).not.toContain("No loot rule");
  });

  it("gives a member the raid sign-up, not the officers' calendar page, and their own setup", () => {
    const s = addon();
    s.run(`RANK = 4`);
    const text = home(s);
    expect(text).toContain("Raid sign-up|Finish setup|");
    expect(text).toContain("No loot rule on this PC yet: your officers decide.");
    // A player who is linked to Discord has nothing left to set up.
    s.run(`KEEP = NS.verifyStatus; NS.verifyStatus = function() return { linked = true } end`);
    expect(home(s)).toContain("Raid sign-up|hidden|");
    s.run(`NS.verifyStatus = KEEP`);
    home(s);
    s.run(`press(NS.windowState().homeLinks.Calendar)`);
    expect(s.run(`local w = NS.windowState(); return w.tabs[w.currentTab].name`)).toBe("Signups");
    s.run(`NS.openToolsPage("Home"); press(NS.windowState().homeLinks.Setup)`);
    expect(at(s)).toBe("nil:welcome");
  });

  it("every Home button opens a page the player can see", () => {
    const s = addon();
    for (const rank of [0, 4]) {
      s.run(`RANK = ${rank}; NS.openToolsPage("Home")`);
      for (const key of ["Me", "Dungeons", "Standings", "Calendar", "Layer invite"]) {
        s.run(`NS.openToolsPage("Home"); press(NS.windowState().homeLinks["${key}"])`);
        expect(s.run(`local w = NS.windowState(); return tostring(w.tabs[w.currentTab].name ~= "Home" and w.tabs[w.currentTab].visible)`), `${rank} ${key}`).toBe("true");
      }
    }
  });

  it("explains empty standings and open raids in plain words, in every language", () => {
    const s = addon();
    expect(s.run(`return NS.standingProblemText("Ray")`)).toBe("Ray has no points yet. They show here once an officer gives EP or GP and shares the standings.");
    expect(s.run(`return NS.publicRaids.statusText()`)).toContain("The Website button shows them now, without the companion.");
    s.run(`NS.getSettings().language = "fr"; NS.getSettings().setupMode = "connected"`);
    expect(s.run(`return NS.standingProblemText("Ray")`)).toContain("Les points de Discord ne sont pas encore");
    s.run(`NS.getSettings().language = nil`);
  });
});

describe("the raid night page", () => {
  it("adds one guild raid at the chosen day and hour, only from the button", () => {
    const s = addon();
    s.run(`NS.runCommand("setup leader"); W.go(3); M.move(-6, 30)`);
    expect(s.run(`return CALENDAR.added`)).toBe("0");
    s.run(`press(button("Add to the guild calendar"))`);
    expect(s.run(`local e = CALENDAR.last; local t = e.startTime; return table.concat({ CALENDAR.added, e.title, e.eventType, t.year, t.month, t.monthDay, t.hour, t.minute }, "|")`))
      .toBe("1|Raid night|0|2027|1|16|20|30");
    // An in-game plan has no Discord hour to explain.
    expect(s.run(`return CALENDAR.last.description`)).toBe("Planned with Guilded. Sign up here so we know who comes.");
    // Sent is not "there" until the game's calendar shows it.
    expect(s.run(`return tostring(M.stepDone("raid")) .. " " .. F().body.text`)).toMatch(/^false Sent to the guild calendar: Raid night/);
    s.run(`calendarAnswers(); runTimers()`);
    expect(s.run(`return tostring(M.stepDone("raid")) .. " " .. F().body.text`)).toContain("In the guild calendar: Raid night, Sat 16 Jan 20:30");
    s.run(`M.move(6, -30)`);
  });

  it("refuses an hour that is over, and says why the game refused", () => {
    const s = addon();
    s.run(`M.move(-7, -720)`); // today 08:00, the mock's now
    s.run(`M.move(0, -60)`);
    expect(s.run(`return tostring(M.addRaid("Raid")) .. CALENDAR.added`)).toBe("false0");
    s.run(`M.move(7, 780); C_Calendar = setmetatable({ CanAddEvent = function() return false end }, { __index = CALENDAR_API })`);
    expect(s.run(`return tostring(M.addRaid("Raid")) .. CALENDAR.added`)).toBe("false0");
    expect(s.chat().join("\n")).toContain("This character cannot add calendar events right now.");
  });

  it("knows a night that is planned already, and versions of the game without a calendar", () => {
    const s = addon();
    s.run(`GuildedRaids = { { id = "r1", title = "Molten Core", at = "2027-01-17T20:00:00Z" } }; NS.runCommand("setup leader"); W.go(3)`);
    expect(s.run(`return tostring(M.stepDone("raid")) .. " " .. F().body.text`)).toContain("Next raid: Molten Core");
    s.run(`GuildedRaids = nil; C_Calendar = nil; W.render()`);
    expect(s.run(`return M.render(F(), "raid", 100) .. " " .. F().body.text`)).toMatch(/^0 This game version has no guild calendar/);
  });
});

// Which guild ranks are officers in Guilded: the guild master ticks them here and everybody's addon follows (Modules/OfficerRanks.lua).
describe("the officers page", () => {
  const RANKS = `RANK_NAMES = { "Guild Master", "Officer", "Veteran", "Member", "Initiate" }
    function GuildControlGetNumRanks() return #RANK_NAMES end
    function GuildControlGetRankName(i) return RANK_NAMES[i] end
    local set = NS.getSettings(); set.officerRanks, set.officers, set.officerShare = { [0] = true, [1] = true }, {}, nil`;

  it("gives the guild master one tick per rank, and is done once they picked", () => {
    const s = addon();
    s.run(`${RANKS}; NS.runCommand("setup leader"); W.go(4)`);
    expect(at(s)).toBe("leader:officers");
    expect(s.run(`return F().body.text`)).toContain("Tick the guild ranks that may do that.");
    expect(s.run(`local out = {}; for _, name in ipairs({ "Officer", "Veteran", "Member", "Initiate" }) do for _, f in ipairs(FRAMES) do if f.text == name and f.shown then out[#out + 1] = name break end end end return table.concat(out, ",")`)).toBe("Officer,Veteran,Member,Initiate");
    expect(s.run(`return tostring(M.stepDone("officers"))`)).toBe("false");
    s.run(`local row; for _, f in ipairs(FRAMES) do if rawget(f, "rank") == 2 then row = f end end; row.GetChecked = function() return true end; row.scripts.OnClick(row)`);
    expect(s.run(`return tostring(M.stepDone("officers")) .. " " .. F().body.text`)).toMatch(/^true .*Officer ranks now: Guild Master, Officer, Veteran\./s);
  });

  it("shows an officer the ranks without the ticks, and tells a lower rank who to ask", () => {
    const s = addon();
    s.run(`${RANKS}; RANK = 1; NS.runCommand("setup leader"); W.go(4)`);
    expect(s.run(`return M.render(F(), "officers", 100) .. " " .. F().body.text`)).toMatch(/^0 .*Only the guild master picks them\. Officer ranks now: Guild Master, Officer\./s);
    s.run(`RANK = 2; CHAT_LOG = {}; NS.runCommand("start Test")`);
    expect(s.chat().join("\n")).toContain("Your guild master picks the officer ranks in Guilded");
  });
});

describe("the line for the guild", () => {
  it("goes to guild chat once, from its button", () => {
    const s = addon();
    s.run(`NS.runCommand("setup leader"); W.go(5)`);
    expect(s.run(`return #SAID`)).toBe("0");
    // While the game locks chat the line stays unsent and the button stays usable.
    s.run(`C_ChatInfo.InChatMessagingLockdown = function() return true end; press(button("Share in guild chat"))`);
    expect(s.run(`return #SAID .. tostring(M.stepDone("share"))`)).toBe("0false");
    s.run(`C_ChatInfo.InChatMessagingLockdown = nil; press(button("Share in guild chat"))`);
    expect(s.run(`return table.concat(SAID, "/")`)).toBe("GUILD: We use Guilded for our raids, our loot and our dungeon runs. The addon is free: guildedwow.com/guide/start");
    expect(s.run(`return tostring(M.share()) .. #SAID .. tostring(M.stepDone("share"))`)).toBe("false1true");
  });

  it("fits in one chat message in every language", () => {
    const s = addon();
    for (const lang of ["en", "fr", "de", "es"]) {
      s.run(`NS.getSettings().language = "${lang}"`);
      expect(Number(s.run(`return #M.shareText()`)), lang).toBeLessThanOrEqual(255);
      expect(s.run(`return M.shareText()`)).toContain("guildedwow.com/guide/start");
    }
    s.run(`NS.getSettings().language = nil`);
  });
});

// The game check of 31 December 2026: a raid moved on Discord, a +1 core on a page that said "loot council", GP announced and not recorded.
describe("what the second game check found", () => {
  it("shows a moved raid at its new hour, not at the hour the calendar was read with", () => {
    const s = addon();
    s.run(`GuildedRaids = { { id = "r1", title = "Hyjal Summit", at = "2027-01-17T19:00:00Z" } }
      local old = NS.util.isoEpoch("2027-01-17T07:00:00Z")
      NS.getDb().calendarEvents = { events = { { ref = "9", title = "Hyjal Summit", startsAt = old, kind = "RAID" } } }`);
    expect(s.run(`local r = M.nextRaid(); return r.title .. " " .. (r.at - NS.util.isoEpoch("2027-01-17T19:00:00Z"))`)).toBe("Hyjal Summit 0");
    // Next week's night of the same name, only in the calendar, and one linked by its id, still count for themselves.
    s.run(`GuildedRaids[1].at = "2027-01-24T19:00:00Z"`);
    expect(s.run(`local r = M.nextRaid(); return tostring(r.at == NS.util.isoEpoch("2027-01-17T07:00:00Z"))`)).toBe("true");
    s.run(`NS.getDb().calendarEvents.events[1].botRaidId = "r1"`);
    expect(s.run(`local r = M.nextRaid(); return tostring(r.at == NS.util.isoEpoch("2027-01-24T19:00:00Z"))`)).toBe("true");
  });

  it("gives an item without naming GP when the guild keeps points per core and none is picked", () => {
    const s = addon();
    s.run(`NS.getSettings().setupMode = "connected"
      NS.getDb().lootRules = { default = "EPGP", coreOnly = true, cores = { { id = "a", name = "Tuesday", mode = "EPGP", pool = true, players = {} }, { id = "b", name = "Friday", mode = "EPGP", pool = true, players = {} } } }
      NS.runCommand("sim start"); NS.runCommand("bid start 10 Cape"); NS.bidding.addBid("Testbravo", 15); NS.runCommand("bid award")`);
    const chat = s.chat().join("\n");
    expect(chat).toContain("Cape goes to Testbravo.");
    expect(chat).not.toContain("for 15 GP.");
    expect(chat).toContain("No raid core is picked, so the winner's GP cannot be recorded.");
    expect(chat).toContain("/guilded gp Testbravo 15 Cape");
    expect(s.run(`local l = NS.getDb().loot; return l[#l].player .. "/" .. l[#l].cost`)).toBe("Testbravo/0");
    // With the core picked the price is charged and said, as before.
    s.run(`CHAT_LOG = {}; NS.runCommand("core Tuesday"); NS.runCommand("bid start 10 Cape"); NS.bidding.addBid("Testbravo", 15); NS.runCommand("bid award")`);
    expect(s.chat().join("\n")).toContain("Cape goes to Testbravo for 15 GP.");
    s.run(`NS.runCommand("end"); NS.runCommand("sim clear")`);
  });

  it("speaks of the core's own way while nothing is open, never of a council a +1 core does not have", () => {
    const s = addon();
    s.run(`M.saveLoot("MS_OS_PLUS1", "Main raid")`);
    expect(s.run(`return NS.council.kindNow() .. "|" .. NS.council.statusText() .. "|" .. NS.lootAnswers.current().head`))
      .toBe("msos|No item open yet. MS > OS rolls, +1.|No item open yet. MS > OS rolls, +1.");
    s.run(`CHAT_LOG = {}; NS.runCommand("council award"); NS.runCommand("council cancel")`);
    expect(s.chat().join("\n")).not.toMatch(/council/i);
    s.run(`M.saveLoot("PRIORITY", "Main raid")`);
    expect(s.run(`return NS.council.statusText()`)).toBe("No item open yet. EPGP priority.");
    s.run(`M.saveLoot("COUNCIL", "Main raid")`);
    expect(s.run(`return NS.council.statusText()`)).toBe("No loot council running.");
  });
});
