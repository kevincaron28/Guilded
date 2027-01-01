import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { standingsToLua } from "../../companion/standings-format.mjs";
import { isPrivateRaid, maySeeRaid } from "../../src/services/core-privacy.js";
import { newLuaSession, type LuaSession } from "./harness.js";
import { readDatabase } from "../../companion/lua-export-content.mjs";
import { report } from "../../scripts/selfcheck-report.mjs";

// A small guild, each player with the whole addon loaded in .toc order, around one core raid (owner, 27 and 31 December 2026): private,
// recruiting, recruiting switched off. The bot's own rule decides who gets the raid, the companion's own code writes it, addon messages
// and calendar events go between the players as the game sends them, and everything an outsider's game holds is searched for the raid.
//
// What this cannot show: how the real game delivers a message or draws its calendar, and what the game itself refuses.
const toc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "addon", "Guilded", "Guilded.toc"), "utf8");
const FILES = toc.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.endsWith(".lua")).map((line) => line.replace(/\\/g, "/"));

const START = Math.floor(Date.UTC(2026, 11, 31, 18, 0) / 1000);
const RAID_AT = Math.floor(Date.UTC(2027, 0, 4, 20, 0) / 1000);
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
/** Words that stand only in the core's raid: its title, its note and its id. The core's name is no secret, its raid is. */
const SECRETS = ["Hidden Chillhowl", "Bring frost resistance", "secretraid1"];

interface Person { name: string; member: string; rank: number; app: boolean; className: string; sees?: Person }
const BOSS: Person = { name: "Boss Oakheart", member: "boss", rank: 1, app: true, className: "WARRIOR" };
const CORE: Person = { name: "Cora Ironvale", member: "core", rank: 4, app: false, className: "PRIEST" };
const OUT: Person = { name: "Olaf Outsider", member: "out", rank: 4, app: false, className: "MAGE" };
const OUT_APP: Person = { name: "Opal Outlander", member: "outapp", rank: 4, app: true, className: "ROGUE" };
/** A second WoW account on the officer's own PC: one AddOns folder, so it loads the officer's lists (Modules/GuestView.lua). */
const TWIN: Person = { name: "Tova Twinning", member: "twin", rank: 4, app: true, className: "MAGE", sees: BOSS };
const PUG: Person = { name: "Pia Pugson", member: "pug", rank: 4, app: true, className: "HUNTER" };
const EVERYONE = [BOSS, CORE, OUT, OUT_APP, PUG, TWIN];

interface Message { from: string; kind: string; channel: string; to: string; text: string }
interface GameEvent { id: number; type: "GUILD_EVENT" | "PLAYER"; owner: string; title: string; description: string; at: number; invites: { name: string; status: number }[] }
interface Online extends Person { session: LuaSession }

let now = START;
let online: Online[] = [];
let wire: Message[] = [];
let events: GameEvent[] = [];
let saved = new Map<string, string>();
let raid = { recruiting: false, board: false, signups: [] as { member: string; name: string; role: string; className: string; at: number }[] };
let stamp = START - 600;
afterEach(() => {
  for (const one of online) one.session.close();
  now = START; online = []; wire = []; events = []; saved = new Map(); stamp = START - 600;
  raid = { recruiting: false, board: false, signups: [] };
});

const lua = (value: string) => JSON.stringify(value).replace(/\\n/g, "\\n");

/** The file the companion writes for one player, from what the bot answers that player. */
function standingsFor(person: Person): string {
  const row = { coreId: "core", recruitingAt: raid.recruiting ? new Date() : null };
  const secret = isPrivateRaid(row);
  const viewers = secret ? new Set(["boss", "core", ...raid.signups.map((one) => one.member)]) : null;
  const visible = maySeeRaid({ id: "secretraid1", at: new Date(RAID_AT * 1000), viewers }, { memberId: person.member, leads: person.rank <= 1 });
  const signups = raid.signups.map((one) => ({ name: one.name, role: one.role, class: one.className, status: "S", at: one.at }));
  const core = { id: "secretraid1", title: "Hidden Chillhowl", at: iso(RAID_AT), core: "Pull Before Ready", note: "Bring frost resistance", signups, seats: { t: 2, h: 3, d: 5 },
    ...(secret ? { crew: [BOSS.name, CORE.name], silent: [CORE.name], ...(person === BOSS ? { make: true, invite: [CORE.name, BOSS.name] } : {}) } : {}) };
  const open = { id: "openraid1", title: "Onyxia for all", at: iso(RAID_AT + 86_400), core: "", note: "", signups: [] };
  const text = standingsToLua({ updatedAt: iso(stamp), baseGp: 0, standings: EVERYONE.map((one) => ({ character: one.name, ep: 10, gp: 5, main: true })),
    raids: [...(visible && !secret ? [core] : []), open], coreRaids: visible && secret ? [core] : [],
    publicRaids: { fetchedAt: iso(stamp), raids: [] } } as never) as string | string[];
  return `${Array.isArray(text) ? text.join("\n") : text}\nGuildedCompanionFeatures = { bt = ${now - 60}, at = ${now - 60} }`;
}

const GAME = String.raw`
  local numbers = { GetWidth = 100, GetHeight = 100, GetEffectiveScale = 1, GetFrameLevel = 1, GetLeft = 0, GetTop = 0, GetRight = 100, GetBottom = 0, GetStringWidth = 50 }
  SHOWN_TEXT = {}
  function CreateFrame(_, name)
    local f = { scripts = {}, shown = false, text = "" }
    setmetatable(f, { __index = function(_, k)
      if numbers[k] then return function() return numbers[k] end end
      if k == "TitleText" then return nil end
      if k == "GetText" then return function(self) return self.text end end
      if k == "SetText" then return function(self, v) self.text = v or ""; SHOWN_TEXT[#SHOWN_TEXT + 1] = tostring(v) end end
      if k == "AddLine" or k == "AddDoubleLine" then return function(_, a, b) SHOWN_TEXT[#SHOWN_TEXT + 1] = tostring(a) .. " " .. tostring(b) end end
      if k == "Show" then return function(self) self.shown = true end end
      if k == "Hide" then return function(self) self.shown = false end end
      if k == "IsShown" then return function(self) return self.shown end end
      if k == "HasFocus" or k == "GetChecked" or k == "IsVisible" then return function() return false end end
      if k == "GetCenter" then return function() return 0, 0 end end
      if k == "CreateFontString" or k == "CreateTexture" then return function() return CreateFrame() end end
      return function(self) return self end
    end })
    f.SetScript = function(self, script, fn) self.scripts[script] = fn end
    f.events = {}
    f.RegisterEvent = function(self, event) self.events[event] = true end
    f.UnregisterEvent = function(self, event) self.events[event] = nil end
    f.GetScript = function(self, script) return self.scripts[script] end
    f.HookScript = function(self, script, fn) self.scripts[script] = self.scripts[script] or fn end
    FRAMES[#FRAMES + 1] = f
    if name then _G[name] = f end
    return f
  end
  -- As in the game, a frame hears only what it asked for.
  function fire_event(event, ...)
    for i = 1, #FRAMES do local f = FRAMES[i]; local fn = f.scripts.OnEvent; if fn and f.events[event] then fn(f, event, ...) end end
  end
  Minimap = CreateFrame(); UIParent = CreateFrame(); GameTooltip = CreateFrame(); UISpecialFrames = {}
  function UnitIsPlayer() return true end
  function GetInventoryItemLink() return nil end
  function GetInventoryItemDurability() return nil end
  function GetBuildInfo() return "1.60.1", "1", "Dec 1 2026", 16001 end
  function InCombatLockdown() return false end
  function IsInRaid() return false end
  function IsInGroup() return false end
  function GetServerTime() return NOW end
  function GetTime() return NOW - 1790000000 end
  time = function(t) if t then return os.time(t) end return NOW end
  local realDate = os.date
  date = function(format, at) return realDate(format, at or NOW) end
  math.random = function(a, b) if a and b then return a elseif a then return 1 end return 0 end
  TIMERS = {}
  C_Timer = { After = function(delay, fn) TIMERS[#TIMERS + 1] = { at = NOW + (tonumber(delay) or 0), fn = fn } end,
    NewTicker = function(every, fn) local t = { every = every, at = NOW + every, fn = fn, Cancel = function(self) self.off = true end }; TIMERS[#TIMERS + 1] = t; return t end,
    NewTimer = function(delay, fn) local t = { at = NOW + delay, fn = fn, Cancel = function(self) self.off = true end }; TIMERS[#TIMERS + 1] = t; return t end }
  function advance(to)
    for _ = 1, 5000 do
      local best
      for i, t in ipairs(TIMERS) do if not t.off and t.at <= to and (not best or t.at < TIMERS[best].at) then best = i end end
      if not best then break end
      local t = TIMERS[best]
      NOW = math.max(NOW, t.at)
      if t.every then t.at = NOW + t.every else table.remove(TIMERS, best) end
      t.fn()
    end
    NOW = to
  end
  SENT = {}
  C_ChatInfo = { RegisterAddonMessagePrefix = function() return true end,
    SendAddonMessage = function(prefix, text, channel, target) SENT[#SENT + 1] = { "addon:" .. tostring(prefix), text, channel or "", target or "" } return 0 end,
    SendChatMessage = function(text, channel, _, target) SENT[#SENT + 1] = { "chat", text, channel or "", target or "" } end }
  SendChatMessage = C_ChatInfo.SendChatMessage
  function GetNumGuildMembers() return #ROSTER, #ROSTER, #ROSTER end
  function GetGuildRosterInfo(i) local r = ROSTER[i]; if not r then return nil end return r.name, "Rank" .. r.rank, r.rank, 60, "Mage", "Orgrimmar", "", "", ONLINE[r.name] == true, 0, r.class end
  GuildControlGetNumRanks = function() return 5 end
  -- The game's calendar as this player sees it. What an addon changes goes to the test, which gives everybody their new view.
  CALENDAR, OPEN, DRAFT, CHANGES = {}, nil, nil, {}
  C_DateAndTime = { GetCurrentCalendarTime = function() local t = os.date("!*t", NOW); return { year = t.year, month = t.month, monthDay = t.day, hour = t.hour, minute = t.min } end }
  local function clock(at) local t = os.date("!*t", at); return { year = t.year, month = t.month, monthDay = t.day, hour = t.hour, minute = t.min } end
  local function onDay(offset, day)
    local out, here = {}, os.date("!*t", NOW)
    for _, e in ipairs(CALENDAR) do local t = os.date("!*t", e.at); if (t.year - here.year) * 12 + t.month - here.month == offset and t.day == day then out[#out + 1] = e end end
    return out
  end
  local function changed(kind, e) CHANGES[#CHANGES + 1] = { kind = kind, id = e.id or 0, title = e.title or "", description = e.description or "", at = e.at or 0, type = e.type or "", name = e.name or "" } end
  local function target() return DRAFT or OPEN end
  C_Calendar = {
    OpenCalendar = function() end, SetAbsMonth = function() end, CanAddEvent = function() return true end,
    GetNumDayEvents = function(offset, day) return #onDay(offset, day) end,
    GetDayEvent = function(offset, day, index) local e = onDay(offset, day)[index]; return e and { title = e.title, calendarType = e.type, eventID = e.id, startTime = clock(e.at), eventType = 0 } end,
    OpenEvent = function(offset, day, index) local e = onDay(offset, day)[index]; DRAFT = nil; OPEN = e and { id = e.id, title = e.title, description = e.description, at = e.at, type = e.type, mine = e.mine, invites = e.invites } or nil end,
    CloseEvent = function() OPEN, DRAFT = nil, nil end,
    GetEventInfo = function() local e = target(); return e and { title = e.title, description = e.description, eventID = e.id, startTime = clock(e.at), eventType = 0, inviteType = e.type == "PLAYER" and 0 or 1 } or nil end,
    GetNumInvites = function() return OPEN and #OPEN.invites or 0 end,
    EventGetInvite = function(i) local v = OPEN.invites[i]; return v and { name = v.name, inviteStatus = v.status, modStatus = v.owner and "CREATOR" or "", inviteIsMine = v.name == ME } end,
    EventCanEdit = function() return OPEN ~= nil and OPEN.mine == true end,
    CreateGuildSignUpEvent = function() DRAFT = { type = "GUILD_EVENT" } end,
    CreatePlayerEvent = function() DRAFT = { type = "PLAYER" } end,
    EventSetTitle = function(t) target().title = t end,
    EventSetDescription = function(t) target().description = t end,
    EventSetType = function() end,
    EventSetDate = function(month, day, year) local e = target(); e.date = { month, day, year } end,
    EventSetTime = function(hour, minute) local e = target(); local t = os.date("!*t", e.at or NOW); local d = e.date or { t.month, t.day, t.year }
      e.at = NS.calendar.utcEpoch(d[3], d[1], d[2], hour, minute, 0) end,
    AddEvent = function() changed("add", DRAFT); DRAFT = nil end,
    UpdateEvent = function() changed("update", OPEN) end,
    EventInvite = function(name) changed("invite", { id = OPEN.id, name = name }); OPEN.invites[#OPEN.invites + 1] = { name = name, status = 0 } end,
    EventSetInviteStatus = function() end, EventSignUp = function() end, EventAvailable = function() end, EventTentative = function() end, EventDecline = function() end
  }
  -- What the game writes to the saved file, as Lua again (for a /reload) and to search in.
  function DUMP(value, depth)
    if type(value) ~= "table" then return type(value) == "string" and string.format("%q", value) or (type(value) == "number" or type(value) == "boolean") and tostring(value) or "nil" end
    if (depth or 0) > 14 then return "nil" end
    local out = {}
    for k, v in pairs(value) do if type(v) ~= "function" and (type(k) == "string" or type(k) == "number") then out[#out + 1] = "[" .. DUMP(k) .. "]=" .. DUMP(v, (depth or 0) + 1) end end
    return "{" .. table.concat(out, ",") .. "}"
  end
`;

function view(person: Person): string {
  const mine = events.filter((event) => event.type === "GUILD_EVENT" || event.owner === person.name || event.invites.some((one) => one.name === person.name));
  return `CALENDAR = { ${mine.map((event) => `{ id = ${event.id}, title = ${lua(event.title)}, description = ${lua(event.description)}, at = ${event.at}, type = "${event.type}", mine = ${event.owner === person.name},
    invites = { ${event.invites.map((one) => `{ name = ${lua(one.name)}, status = ${one.status}, owner = ${one.name === event.owner} }`).join(", ")} } }`).join(", ")} }`;
}

/** Logs a player in, with what their game had saved. */
function login(person: Person): Online {
  const session = newLuaSession();
  session.run(`NOW = ${now}; ME = ${lua(person.name)}; ONLINE = {}
    ROSTER = { ${EVERYONE.map((one) => `{ name = ${lua(one.name)}, rank = ${one.rank}, class = "${one.className}" }`).join(", ")} }`);
  session.run(GAME);
  session.run(String.raw`
    function UnitName(unit) if unit == nil or unit == "player" then return string.match(ME, "^(%S+) (%S+)$") end return nil end
    function UnitClass() return "Class", "${person.className}" end
    function GetGuildInfo() return "Alpha", "Rank${person.rank}", ${person.rank} end
    GuildedDB = ${saved.get(person.name) ?? "nil"}; NS = {}`);
  session.run(view(person));
  for (const file of FILES) if (file === "Standings.lua") { if (person.app) session.run(standingsFor(person.sees ?? person)); } else session.load(file);
  const made: Online = { ...person, session };
  online.push(made);
  for (const one of online) for (const other of online) one.session.run(`ONLINE[${lua(other.name)}] = true`);
  session.run(`fire_event("ADDON_LOADED", "Guilded"); fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD"); fire_event("GUILD_ROSTER_UPDATE")`);
  settle();
  return made;
}
function logout(one: Online): void {
  one.session.run(`fire_event("PLAYER_LOGOUT")`);
  settle();
  saved.set(one.name, one.session.run("return DUMP(GuildedDB)"));
  one.session.close();
  online = online.filter((other) => other !== one);
  for (const other of online) other.session.run(`ONLINE[${lua(one.name)}] = nil`);
}
const reload = (one: Online): Online => { logout(one); return login(EVERYONE.find((other) => other.name === one.name)!); };

/** Hands on every message, calendar change and answer until nothing moves any more. */
function settle(): void {
  for (let round = 0; round < 400; round++) {
    let moved = false;
    for (const from of [...online]) {
      const count = Number(from.session.run("return #SENT"));
      for (let i = 0; i < count; i++) {
        moved = true;
        const [kind, text, channel, to] = [1, 2, 3, 4].map((part) => from.session.run(`return tostring(SENT[1][${part}])`)) as [string, string, string, string];
        from.session.run("table.remove(SENT, 1)");
        wire.push({ from: from.name, kind, channel, to, text });
        if (!kind.startsWith("addon:")) continue;
        for (const other of online) {
          if (other === from || !(channel === "GUILD" || (channel === "WHISPER" && to.replace(/-.*$/, "").toLowerCase() === other.name.toLowerCase()))) continue;
          other.session.run(`fire_event("CHAT_MSG_ADDON", ${lua(kind.slice(6))}, ${lua(text)}, "${channel}", ${lua(from.name)})`);
        }
      }
      const changes = Number(from.session.run("return #CHANGES"));
      for (let i = 0; i < changes; i++) {
        moved = true;
        const get = (field: string) => from.session.run(`return tostring(CHANGES[1].${field})`);
        const id = Number(get("id"));
        if (get("kind") === "add") events.push({ id: 700 + events.length, type: get("type") as GameEvent["type"], owner: from.name, title: get("title"), description: get("description"), at: Number(get("at")), invites: [{ name: from.name, status: 3 }] });
        const event = events.find((one) => one.id === id);
        if (event && get("kind") === "update") Object.assign(event, { title: get("title"), description: get("description"), at: Number(get("at")) });
        if (event && get("kind") === "invite") event.invites.push({ name: get("name"), status: 0 });
        from.session.run("table.remove(CHANGES, 1)");
      }
      if (changes) for (const one of online) one.session.run(`${view(one)}; fire_event("CALENDAR_UPDATE_GUILD_EVENTS"); fire_event("CALENDAR_UPDATE_EVENT_LIST")`);
    }
    if (!moved) return;
  }
  throw new Error("the guild never went quiet");
}
/** Lets time pass while everybody plays: timers run, keys are pressed. */
function play(minutes: number): void {
  for (let i = 0; i < minutes * 6; i++) {
    now += 10;
    for (const one of online) one.session.run(`advance(${now}); NS.calendar.onWorldClick()`);
    settle();
  }
}
/** Discord changed something: the bot's list gets a new time. */
const discord = (change: () => void): void => { now += 30; change(); stamp = now; now += 30; };

/** Everything one player's game holds or showed: every page's text, the chat, the saved data, the companion's lists and the calendar. */
function holds(one: Online): string {
  one.session.run(`for _, page in ipairs({ "Home", "Me", "Guild overview", "Standings", "Dungeon board", "Guild groups", "Open raids", "Ready", "Reserves", "Signups", "Raid", "Loot", "Council", "Crafting", "Calendar", "EPGP", "Officer tools", "Tools", "Info" }) do
    pcall(NS.openToolsPage, page) end
    for _, command in ipairs({ "signups", "calendar", "raid", "status", "peers" }) do if NS.commandHandlers[command] then pcall(NS.commandHandlers[command], { "list" }) end end`);
  settle();
  return [one.session.run(`return table.concat(SHOWN_TEXT, "\\n")`), one.session.chat().join("\n"),
    one.session.run("return DUMP(GuildedDB) .. DUMP(GuildedRaids) .. DUMP(GuildedCoreRaids) .. DUMP(GuildedNextRaid) .. DUMP(GuildedPublicRaids)"),
    one.session.run("return DUMP(CALENDAR)")].join("\n");
}
/** Starts a fresh look: what was on the screen before no longer counts. */
const lookAgain = (one: Online): void => { one.session.run("SHOWN_TEXT = {}; CHAT_LOG = {}"); };
const secretsIn = (text: string): string[] => SECRETS.filter((word) => text.includes(word) || text.includes(Buffer.from(word).toString("hex")) || text.replace(/%20/g, " ").includes(word));
const calendarOf = (person: Person): string[] => events.filter((event) => event.type === "GUILD_EVENT" || event.owner === person.name || event.invites.some((one) => one.name === person.name)).map((event) => event.title).sort();
const raidsOn = (one: Online): string => one.session.run(`local t = {}; for _, e in ipairs(NS.raidSignup.events()) do t[#t + 1] = e.title .. (e.coreOnly and " (core)" or "") end; return table.concat(t, ", ")`);
const answer = (one: Online, id: string, status: string): void => { one.session.run(`for _, e in ipairs(NS.raidSignup.events()) do if e.raidId == ${lua(id)} then NS.raidSignup.answer(e, "${status}", "DPS") end end`); settle(); };
/** Core raid words may leave a game only in a whisper to somebody on the raid's list. */
const leaks = (allowed: Person[]): Message[] => wire.filter((one) => secretsIn(one.text).length > 0 && !(one.channel === "WHISPER" && allowed.some((person) => person.name === one.to.replace(/-.*$/, ""))));

describe("a core raid and the players outside the core, with the whole addon", () => {
  it("loads every part of the addon", () => { expect(FILES.length).toBeGreaterThan(60); expect(readdirSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "addon", "Guilded", "Modules")).length).toBeGreaterThan(50); });

  it("private: no message, page, calendar entry, chat line or saved data of an outsider ever holds it", () => {
    const boss = login(BOSS), out = login(OUT), withApp = login(OUT_APP);
    play(4);
    // The control: the officer has it, and the core's own event is there.
    expect(raidsOn(boss)).toContain("Hidden Chillhowl (core)");
    expect(calendarOf(BOSS)).toContain("Hidden Chillhowl");
    expect(events.filter((event) => event.title === "Hidden Chillhowl").map((event) => event.type)).toEqual(["PLAYER"]);
    // An answer to it, and a core player and an outsider who come online late.
    answer(boss, "secretraid1", "ACCEPTED");
    const cora = login(CORE);
    play(12);
    expect(raidsOn(cora)).toContain("Hidden Chillhowl (core)");
    expect(calendarOf(CORE)).toContain("Hidden Chillhowl");
    answer(cora, "secretraid1", "TENTATIVE");
    const late = reload(out);
    // An outsider asks for everything there is to ask for.
    late.session.run(`NS.requestGuildBridge(); NS.signupSync.ask(); for _, name in ipairs({ "bridge", "sync" }) do NS.commandHandlers[name]({ name == "sync" and "peers" or "refresh" }) end`);
    settle(); play(6);
    // And one with a changed addon whispers the officer for the list, and answers for it.
    for (const text of ["G1", "C1|0", `A1|secretraid1|A|D|-|-|0|0|${now}|MAGE`]) {
      boss.session.run(`fire_event("CHAT_MSG_ADDON", "GuildedSignup", ${lua(text)}, "WHISPER", ${lua(OUT.name)})`); settle();
    }
    play(3);
    for (const one of [late, withApp]) {
      expect(secretsIn(holds(one)), one.name).toEqual([]);
      expect(raidsOn(one)).toBe("Onyxia for all");
      expect(calendarOf(one)).toEqual(["Onyxia for all"]);
    }
    expect(leaks([BOSS, CORE])).toEqual([]);
    expect(wire.some((one) => one.channel === "WHISPER" && one.to.startsWith(CORE.name) && one.text.includes("secretraid1"))).toBe(true);
  }, 240_000);

  it.each([{ how: "in our Discord only", board: false }, { how: "outside the guild too", board: true }])("recruiting $how: everybody in the guild gets it in the calendar and on the page, and it leaves again when recruiting stops", ({ board }) => {
    let boss = login(BOSS), withApp = login(OUT_APP), pug = login(PUG);
    const out = login(OUT);
    play(4);
    expect(calendarOf(OUT)).toEqual(["Onyxia for all"]);

    // An officer presses Recruit; the officer's game reads it at its next /reload.
    discord(() => { raid.recruiting = true; raid.board = board; });
    boss = reload(boss);
    play(6);
    const guildEvents = () => events.filter((event) => event.type === "GUILD_EVENT" && event.at === RAID_AT).map((event) => event.title);
    expect(guildEvents()).toEqual(["Hidden Chillhowl"]);
    for (const person of EVERYONE) expect(calendarOf(person), person.name).toContain("Hidden Chillhowl");
    // Also on the page, with its open spots: for a guildmate without the app through the officer's addon, for one with it after a /reload.
    expect(raidsOn(out)).toBe("Hidden Chillhowl, Onyxia for all");
    expect(out.session.run(`local b = NS.raidSignup.board(NS.raidSignup.events()[1]); return tostring(b.room)`)).toBe("10");
    withApp = reload(withApp); pug = reload(pug);
    expect(raidsOn(withApp)).toBe("Hidden Chillhowl, Onyxia for all");
    // Nobody is told who of the core has not answered.
    expect(out.session.run("return DUMP(GuildedRaids)")).not.toContain("silent");
    // It is made once, whoever logs in and however long it stands.
    boss = reload(boss); play(6);
    expect(guildEvents()).toEqual(["Hidden Chillhowl"]);

    // Pia signs up on Discord, then recruiting stops.
    discord(() => { raid.signups = [{ member: "pug", name: PUG.name, role: "D", className: PUG.className, at: now }]; });
    boss = reload(boss); play(3);
    discord(() => { raid.recruiting = false; raid.board = false; });
    boss = reload(boss); withApp = reload(withApp); pug = reload(pug);
    play(12);
    expect(guildEvents()).toEqual(["CANCELLED - recruiting closed"]);
    expect(events.find((event) => event.type === "GUILD_EVENT" && event.at === RAID_AT)?.description).toBe("[Guilded raid:secretraid1]");
    for (const person of [OUT, OUT_APP]) expect(calendarOf(person), person.name).toEqual(["CANCELLED - recruiting closed", "Onyxia for all"]);
    // The core and Pia, who signed up, keep it: on the page and as the core's own event.
    for (const person of [BOSS, CORE, PUG]) expect(calendarOf(person), person.name).toContain("Hidden Chillhowl");
    expect(raidsOn(pug)).toContain("Hidden Chillhowl (core)");
    const later = [reload(out), withApp];
    play(4);
    for (const one of later) {
      lookAgain(one);
      expect(raidsOn(one), one.name).toBe("Onyxia for all");
      // The event's tag names the raid for the addon only; no title, note or player is left.
      expect(secretsIn(holds(one)).filter((word) => word !== "secretraid1"), one.name).toEqual([]);
    }

    // Recruiting again: a new guild event, once.
    discord(() => { raid.recruiting = true; });
    boss = reload(boss); play(6);
    expect(guildEvents().sort()).toEqual(["CANCELLED - recruiting closed", "Hidden Chillhowl"]);
    reload(boss); play(4);
    expect(guildEvents()).toHaveLength(2);
  }, 240_000);

  it("a second account on the officer's PC is a guildmate without the app once /guilded guest is on", () => {
    const boss = login(BOSS);
    let twin = login(TWIN);
    play(4);
    // The control: one AddOns folder for both, so without the switch it reads the officer's own core raids.
    expect(raidsOn(twin)).toContain("Hidden Chillhowl (core)");
    twin.session.run(`NS.runCommand("guest on")`);
    twin = reload(twin);
    lookAgain(twin);
    play(8);
    answer(boss, "secretraid1", "ACCEPTED"); play(3);
    expect(secretsIn(holds(twin))).toEqual([]);
    expect(calendarOf(TWIN)).toEqual(["Onyxia for all"]);
    expect(twin.session.run("return tostring(NS.raidSignup.hasApp())")).toBe("false");
    // It stays on over a /reload, and recruiting reaches it the way it reaches any guildmate: from the officer's addon and the calendar.
    twin = reload(twin);
    expect(secretsIn(holds(twin))).toEqual([]);
    discord(() => { raid.recruiting = true; });
    reload(boss); play(6);
    expect(raidsOn(twin)).toContain("Hidden Chillhowl");
    expect(calendarOf(TWIN)).toContain("Hidden Chillhowl");
  }, 240_000);

  // /guilded check on both accounts (Modules/SelfCheck.lua, test build only) and the report the two saved files give.
  const watching = (one: Online): Online => { one.session.run(`NS.selfCheck.word = "hidden chillhowl"`); return one; };
  const results = () => { for (const one of [...online]) logout(one); return report(readDatabase(`GuildedDB = ${saved.get(BOSS.name)}\n`, "GuildedDB"), readDatabase(`GuildedDB = ${saved.get(TWIN.name)}\n`, "GuildedDB")).filter((one: { text: string }) => !/ractice check|Open groups/.test(one.text)); };
  it("both accounts write down what they see, and the report of the two files passes", () => {
    let boss = watching(login(BOSS)), twin = login(TWIN);
    play(2);
    twin.session.run(`NS.runCommand("guest on")`);
    twin = watching(reload(twin));
    boss.session.run(`NS.runCommand("check")`);
    play(5);
    expect(boss.session.run("return NS.selfCheck.text()")).toContain("private, only the core sees it");
    expect(twin.session.run("return NS.selfCheck.text()")).toContain("On Raid sign-up: not visible");
    answer(twin, "openraid1", "ACCEPTED"); play(1);
    discord(() => { raid.recruiting = true; });
    boss = watching(reload(boss)); play(9);
    expect(twin.session.run("return NS.selfCheck.text()")).toContain("open, the guild sees it");
    discord(() => { raid.recruiting = false; });
    watching(reload(boss)); play(11);
    const all = results();
    expect(all.filter((one: { state: string }) => one.state !== "PASS")).toEqual([]);
    expect(all.length).toBeGreaterThan(9);
  }, 240_000);
  it("the report fails when the second account sees the private raid", () => {
    // Without /guilded guest the second account reads the officer's own list: the fault the watch has to find.
    const boss = watching(login(BOSS)), twin = watching(login(TWIN));
    for (const one of [boss, twin]) one.session.run(`NS.runCommand("check")`);
    play(5);
    const bad = results().filter((one: { state: string }) => one.state === "FAIL").map((one: { text: string }) => one.text).join("\n");
    expect(bad).toContain("plays a guildmate");
    expect(bad).toContain("nothing of Test night on Raid sign-up");
  }, 240_000);

  it("an officer with an old list neither closes a new event nor brings a closed one back", () => {
    // Boss read the list while the raid was private; another officer's event for it is newer than that list.
    const boss = login(BOSS);
    play(3);
    events.push({ id: 900, type: "GUILD_EVENT", owner: BOSS.name, title: "Hidden Chillhowl", description: "[Guilded raid:secretraid1]\nStarts 20:00", at: RAID_AT, invites: [{ name: BOSS.name, status: 3 }] });
    boss.session.run(view(BOSS)); play(20);
    expect(events.find((event) => event.id === 900)?.title).toBe("Hidden Chillhowl");
    // The other way round: the list says recruiting, the event was closed after it.
    discord(() => { raid.recruiting = true; });
    reload(boss); play(3);
    events.find((event) => event.id === 900)!.title = "CANCELLED - recruiting closed";
    for (const one of online) one.session.run(view(one));
    play(40);
    expect(events.filter((event) => event.type === "GUILD_EVENT" && event.at === RAID_AT)).toHaveLength(1);
  }, 240_000);
});
