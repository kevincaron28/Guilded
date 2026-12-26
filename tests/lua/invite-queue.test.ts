import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
import { foldKey } from "../../src/services/invite-queue.js";

let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

function withQueue(officer = true): LuaSession {
  session = newLuaSession();
  session.run(String.raw`
    DB = {}
    SENT = {}
    CAN = true
    ROSTER = { "Zed Zealot-Realm", "Dan Dorn-Realm" }
    time = function() return CLOCKS end
    function GetServerTime() return CLOCKS end
    function CanGuildInvite() return CAN end
    -- The direct guild invite (9.5.1) is off unless a test sets GuildInvite = GUILD_INVITE_FN: the copy box is the default path.
    GUILD_INVITE_FN = function(name) SENT[#SENT + 1] = name end
    function C_GuildInfo_Invite() end
    IN_COMBAT = false
    CLOCK = 0
    function InCombatLockdown() return IN_COMBAT end
    function GetTime() CLOCK = CLOCK + 1; return CLOCK end
    COPIED = {}; TITLES = {}; OPENED = {}; FS = {}; TEX = {}; CLOCKS = 5000
    -- The Invite buttons (frames inviteButton gave setInvite/inviteLine to), in row order.
    function INVITES()
      local t = {}
      for _, f in ipairs(FRAMES) do if rawget(f, "inviteLine") then t[#t + 1] = f end end
      return t
    end
    -- The Invite buttons on a row (a name is set), in list order: the rows reuse a fixed pool of slots.
    function LIVE()
      local t = {}
      for _, f in ipairs(INVITES()) do if f.inviteLine() then t[#t + 1] = f end end
      return t
    end
    -- Spy: an Invite click must never touch the game chat box.
    function ChatFrame_OpenChat(line) OPENED[#OPENED + 1] = line end
    local make = CreateFrame
    CreateFrame = function(kind, name, parent, template)
      local f = make(kind, name, parent, template)
      f.template = template; f.TitleText = { SetText = function() end }
      local function region(list)
        return function()
          local r = setmetatable({}, { __index = function(t, k)
            if k == "SetText" then return function(self, v) rawset(self, "text", v) end end
            if k == "Show" then return function(self) rawset(self, "shown", true) end end
            if k == "Hide" then return function(self) rawset(self, "shown", false) end end
            return function() end
          end })
          list[#list + 1] = r
          return r
        end
      end
      f.CreateFontString = region(FS); f.CreateTexture = region(TEX)
      f.SetText = function(self, v) rawset(self, "text", v) end; FS[#FS + 1] = f
      return f
    end
    function GetNumGuildMembers() return #ROSTER end
    function GetGuildRosterInfo(i) return ROSTER[i] end
    GuildedInvites = { fetchedAt = "x", names = {
      { name = "Amy Archer", at = "2026-11-06T10:00:00Z" },
      { name = "Zed Zealot", at = "2026-11-06T10:05:00Z" },
      { name = "Bob Brewer", at = "2026-11-06T10:10:00Z" } } }
    NS = {
      isOfficer = function() return ${officer} end,
      getDb = function() return DB end,
      showCopyText = function(text, title) COPIED[#COPIED + 1] = text; TITLES[#TITLES + 1] = title end,
      message = function(text) CHAT = CHAT or {}; CHAT[#CHAT + 1] = text end,
      commandHandlers = {}, commandHelp = {}
    }
  `);
  // The real shared helpers on a scratch namespace (ns.util.inviteButton), so NS keeps its stubs.
  session.run("UTILNS = {}");
  session.load("Util.lua", "UTILNS");
  session.run("NS.util = UTILNS.util");
  session.load("Modules/InviteQueue.lua");
  return session;
}

describe("InviteQueue.lua", () => {
  it("lists the waiting names and hides those already in the guild", () => {
    const s = withQueue();
    expect(s.run(String.raw`local l = NS.inviteQueue.list(); return #l .. ":" .. l[1].name .. "," .. l[2].name`)).toBe("2:Amy Archer,Bob Brewer");
  });
  // The Invite buttons, in row order (every frame that has an inviteLine; hidden rows have none).
  const lines = (lua: LuaSession) => lua.run(String.raw`local t = {} for _, f in ipairs(INVITES()) do if f.inviteLine() then t[#t + 1] = f.inviteLine() end end return table.concat(t, "|")`);
  const click = (lua: LuaSession, index: number) => lua.run(String.raw`local f = LIVE()[${index}] f.scripts.OnClick(f)`);

  it("makes each row a plain button that holds /ginvite with the full two-word name, never the invite API", () => {
    const s = withQueue();
    s.run("NS.inviteQueue.open()");
    expect(lines(s)).toBe("/ginvite Amy Archer|/ginvite Bob Brewer");
    expect(s.run(String.raw`local n, bad = 0, 0 for _, f in ipairs(INVITES()) do n = n + 1 if f.template ~= "UIPanelButtonTemplate" or rawget(f, "attrs") then bad = bad + 1 end end return n .. ":" .. bad`)).toBe("15:0"); // a fixed pool of row slots (the lines that fit, plus one)
    expect(s.run(String.raw`local t = {} for _, f in ipairs(LIVE()) do t[#t + 1] = tostring(f.inviteName()) end return table.concat(t, "|", 1, 2)`)).toBe("Amy Archer|Bob Brewer");
    // Nothing is shown or sent until the officer clicks.
    expect(s.run("return #COPIED .. #OPENED")).toBe("00");
    expect(s.run("return #SENT")).toBe("0");
  });
  it("shows the line in the copy box on a click, moves the row to the invited section and says to paste it and press Enter", () => {
    const s = withQueue();
    s.run("NS.inviteQueue.open()");
    click(s, 1);
    expect(s.run("return #COPIED .. COPIED[1]")).toBe("1/ginvite Amy Archer");
    expect(s.run("return TITLES[1]")).toBe("Copy with Ctrl+C, then paste in chat");
    expect(s.run("return #OPENED")).toBe("0");
    expect(s.run("return CHAT[#CHAT]")).toBe("2 invites waiting: copy each line from the box (Ctrl+C), paste it in your chat box and press Enter; Next shows the following name.");
    expect(s.run("return #CHAT")).toBe("1");
    expect(s.run(String.raw`return tostring(NS.inviteQueue.sections().invited[1].sent ~= nil)`)).toBe("true");
    expect(s.run("return #SENT")).toBe("0");
  });
  // 9.5.1: the guild Invite button calls the invite API inside its own click first; a refusal falls back to the copy box.
  it("invites straight from the click when the game takes it: no copy box, row marked invited, one chat line", () => {
    const s = withQueue();
    s.run("DB.inviteDirect = { guildTry = true }; GuildInvite = GUILD_INVITE_FN; NS.inviteQueue.open()");
    click(s, 1);
    expect(s.run("return #SENT .. SENT[1]")).toBe("1Amy Archer");
    expect(s.run("return #COPIED")).toBe("0");
    expect(s.run("return CHAT[#CHAT]")).toBe("Invited Amy Archer.");
    expect(s.run(String.raw`return tostring(NS.inviteQueue.sections().invited[1].sent ~= nil)`)).toBe("true");
  });
  it("remembers a refusal for this client build, shows the copy box at once and never tries the guild API again", () => {
    const s = withQueue();
    s.run("DB.inviteDirect = { guildTry = true }; GuildInvite = function(name) SENT[#SENT + 1] = name; UTILNS.util.noteInviteBlocked('UNKNOWN') end; NS.inviteQueue.open()");
    click(s, 1);
    expect(s.run("return #SENT")).toBe("1");
    expect(s.run("return #COPIED .. COPIED[1]")).toBe("1/ginvite Amy Archer");
    expect(s.run("return tostring(DB.inviteDirect.refusedGuild ~= nil) .. tostring(UTILNS.util.directInviteRefused('guild')) .. tostring(UTILNS.util.directInviteRefused())")).toBe("truetruefalse");
    click(s, 1);
    expect(s.run("return #SENT")).toBe("1"); // not tried again
    expect(s.run("return #COPIED")).toBe("2");
  });
  // 23 Nov 2026 (owner, 9.5.1): WoW Forever refused the guild invite even from a click, so on Forever it is never called.
  it("on WoW Forever never calls the guild invite API: the copy box comes first, with no refusal to remember", () => {
    const s = withQueue();
    s.run(`GetBuildInfo = function() return "1.60.1", "71037", "Nov 20 2026", 16001 end; GuildInvite = GUILD_INVITE_FN; NS.inviteQueue.open()`);
    click(s, 1);
    expect(s.run("return #SENT")).toBe("0");
    expect(s.run("return #COPIED .. COPIED[1]")).toBe("1/ginvite Amy Archer");
    expect(s.run("return tostring(DB.inviteDirect and DB.inviteDirect.refusedGuild)")).toBe("nil");
    // A hand-set inviteDirect.guildTry = true brings the attempt back (for a future client build).
    s.run("DB.inviteDirect = { guildTry = true }");
    click(s, 1);
    expect(s.run("return #SENT")).toBe("1");
  });
  it("does not invite directly in combat, without invite rights, or after the player switched direct invites off", () => {
    const s = withQueue();
    s.run("DB.inviteDirect = { guildTry = true }; GuildInvite = GUILD_INVITE_FN; NS.inviteQueue.open(); IN_COMBAT = true");
    click(s, 1);
    s.run("IN_COMBAT = false; CAN = false");
    click(s, 1);
    s.run("CAN = true; UTILNS.util.setDirectInvite(false)");
    click(s, 1);
    expect(s.run("return #SENT")).toBe("0");
    expect(s.run("return #COPIED")).toBe("3");
  });
  it("says which line to type when there is no copy box", () => {
    const s = withQueue();
    s.run("NS.showCopyText = nil; NS.inviteQueue.open()");
    click(s, 2);
    expect(s.run("return CHAT[#CHAT]")).toBe("Type /ginvite Bob Brewer to invite them.");
    expect(s.run("return #OPENED")).toBe("0");
    expect(s.run("return #CHAT")).toBe("1");
    // The click is still remembered, and the invite API is still never called.
    expect(s.run(String.raw`return tostring(NS.inviteQueue.sections().invited[1].name)`)).toBe("Bob Brewer");
    expect(s.run("return #SENT")).toBe("0");
  });
  it("takes the invite from the click in combat and refreshes the rows afterwards", () => {
    const s = withQueue();
    s.run("NS.inviteQueue.open()");
    s.run("IN_COMBAT = true");
    // The button is plain (no secure frame): a click in combat still shows the copy box.
    click(s, 1);
    expect(s.run("return COPIED[1]")).toBe("/ginvite Amy Archer");
    s.run(String.raw`GuildedInvites.names[1].name = "Cat Carter"`);
    s.run("NS.inviteQueue.refresh()");
    expect(lines(s)).toBe("/ginvite Amy Archer|/ginvite Bob Brewer");
    s.run(String.raw`IN_COMBAT = false; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(lines(s)).toBe("/ginvite Cat Carter|/ginvite Bob Brewer");
    click(s, 1);
    expect(s.run("return COPIED[#COPIED]")).toBe("/ginvite Cat Carter");
    expect(s.run("return #OPENED")).toBe("0");
  });
  it("builds the window after combat when opened in combat", () => {
    const s = withQueue();
    s.run("IN_COMBAT = true; NS.inviteQueue.open()");
    expect(s.run("return #INVITES()")).toBe("0");
    s.run(String.raw`IN_COMBAT = false; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(lines(s)).toBe("/ginvite Amy Archer|/ginvite Bob Brewer");
  });
  it("refuses when the rank cannot invite and for non-officers", () => {
    const s = withQueue();
    expect(s.run(String.raw`return tostring((NS.inviteQueue.canInvite()))`)).toBe("true");
    s.run("CAN = false");
    expect(s.run(String.raw`return tostring((NS.inviteQueue.canInvite()))`)).toBe("false");
    expect(s.run(String.raw`return tostring((NS.inviteQueue.markInvited("Amy\nArcher")))`)).toBe("false");
    const plain = withQueue(false);
    expect(plain.run(String.raw`return tostring((NS.inviteQueue.canInvite()))`)).toBe("false");
    expect(plain.run(String.raw`return tostring((NS.inviteQueue.list()))`)).toBe("nil");
  });
  it("matches a name in the guild with accents and capitals folded like the bot does", () => {
    const s = withQueue();
    s.run(String.raw`ROSTER = { "\195\137lise Dupont-Realm", "Zo\195\171 Quinn-Realm" }`);
    s.run(String.raw`GuildedInvites.names = { { name = "Elise Dupont", at = "a" }, { name = "\195\169lise Dupont", at = "b" }, { name = "Zoe Quinn", at = "c" }, { name = "Amy Archer", at = "d" } }`);
    expect(s.run(String.raw`local t = {} for _, l in ipairs(NS.inviteQueue.list()) do t[#t + 1] = l.name end return table.concat(t, "|")`)).toBe("Amy Archer");
  });
  it("cuts only a realm from roster names, never a hyphenated surname (same rule as the bot)", () => {
    const names = (lua: LuaSession) => lua.run(String.raw`local t = {} for _, l in ipairs(NS.inviteQueue.list()) do t[#t + 1] = l.name end return table.concat(t, "|")`);
    const s = withQueue();
    s.run(String.raw`GuildedInvites.names = { { name = "Anna Smith", at = "a" }, { name = "Anna Smith-Forever", at = "b" }, { name = "Cat Carter", at = "c" } }`);
    // Anna Smith-Jones is a surname: the request for Anna Smith stays
    s.run(String.raw`ROSTER = { "Anna Smith-Jones" }`);
    expect(names(s)).toBe("Anna Smith|Anna Smith-Forever|Cat Carter");
    // a real realm (carried by most names) is cut, on the roster and on a request typed with it
    s.run(String.raw`ROSTER = { "Anna Smith-Forever", "Bob Brewer-Forever", "Zed Zealot-Forever" }`);
    expect(names(s)).toBe("Cat Carter");
    s.run(String.raw`ROSTER = { "Anna Smith", "Bob Brewer-Forever", "Cat Zed-Forever" }`);
    expect(names(s)).toBe("Cat Carter");
    expect(s.run(String.raw`local a, b = NS.inviteQueue.splitRealm("anna smith-jones") return a .. "|" .. tostring(b)`)).toBe("anna smith|jones");
  });
  it("folds every letter exactly like the bot's foldKey (shared table, Latin-1 and Latin Extended-A)", () => {
    const s = withQueue();
    const mismatches: string[] = [];
    for (let cp = 0xc0; cp <= 0x17f; cp++) {
      if (cp === 0xd7 || cp === 0xf7) continue;
      const letter = String.fromCodePoint(cp);
      const name = `Ab${letter}Cd Xy`;
      const escaped = [...Buffer.from(name, "utf8")].map((b) => `\\${b}`).join("");
      const lua = s.run(`return NS.inviteQueue.foldKey("${escaped}")`);
      // The bot's key for the same name (letters outside the shared set stay as they are on both sides).
      if (lua !== foldKey(name)) mismatches.push(`${letter} U+${cp.toString(16)}: lua ${lua} bot ${foldKey(name)}`);
    }
    expect(mismatches).toEqual([]);
  });
  it("answers Officers only to /guilded invites for a non-officer, and opens nothing", () => {
    const plain = withQueue(false);
    plain.run(String.raw`CHAT = {}; NS.commandHandlers.invites({}); NS.commandHandlers.invites({ "list" })`);
    expect(plain.run("return table.concat(CHAT, '|')")).toBe("Officers only.|Officers only.");
    expect(plain.run("return #COPIED")).toBe("0");
    const officer = withQueue();
    officer.run(String.raw`CHAT = {}; NS.commandHandlers.invites({ "list" })`);
    expect(officer.run("return #COPIED")).toBe("1");
  });
  it("prints a copyable ginvite list and a one-line reminder", () => {
    const s = withQueue();
    expect(s.run("return NS.inviteQueue.text()")).toBe("/ginvite Amy Archer\n/ginvite Bob Brewer");
    s.run("NS.inviteQueue.notify()");
    expect(s.run("return CHAT[1]")).toContain("2 waiting for a guild invite");
    s.run("NS.inviteQueue.notify()");
    expect(s.run("return #CHAT")).toBe("1");
  });
  const say = (lua: LuaSession, text: string) => lua.run(`NS.inviteQueue.onSystemMessage(${JSON.stringify(text)})`);
  const labels = (lua: LuaSession) => lua.run(String.raw`local sec = NS.inviteQueue.sections() local t = {} for _, g in ipairs({ "todo", "invited", "handled" }) do for _, l in ipairs(sec[g]) do t[#t + 1] = g .. ":" .. l.name .. "=" .. tostring(l.state) end end return table.concat(t, "|")`);

  it("shows the game's answer on the row and removes a row that joined", () => {
    const s = withQueue();
    s.run("NS.inviteQueue.open()");
    click(s, 1); click(s, 1); // each click moves the row out of the main list
    say(s, "Player Amy Archer not found.");
    say(s, "Bob Brewer is already in a guild.");
    // Not found stays in the main list (with Remove); another guild's member is handled and out of the default view.
    expect(labels(s)).toBe("todo:Amy Archer=notfound|handled:Bob Brewer=inguild");
    say(s, "Bob Brewer declines your guild invitation.");
    // A declined invitation stays in the invited section (with Invite again): the officer may be asked to try again.
    expect(labels(s)).toBe("todo:Amy Archer=notfound|invited:Bob Brewer=declined");
    say(s, "Bob Brewer has joined the guild.");
    expect(labels(s)).toBe("todo:Amy Archer=notfound");
    // A name the officer never sent from the panel is ignored.
    say(s, "Player Zoe Zed not found.");
    expect(labels(s)).toBe("todo:Amy Archer=notfound");
  });
  it("finds the mark of a request posted with its realm: the click is saved without the realm, the game's reply may carry it", () => {
    const s = withQueue();
    s.run(String.raw`GuildedInvites.names = { { name = "Anna Smith-Realm", at = "a" } }`);
    s.run("NS.inviteQueue.open()");
    click(s, 1);
    expect(s.run(String.raw`local sec = NS.inviteQueue.sections() return #sec.todo .. ":" .. #sec.invited .. ":" .. tostring(sec.invited[1] and sec.invited[1].copied)`)).toBe("0:1:true");
    say(s, "You have invited Anna Smith-Realm to join your guild.");
    expect(labels(s)).toBe("invited:Anna Smith-Realm=sent");
    say(s, "Anna Smith declines your guild invitation.");
    expect(labels(s)).toBe("invited:Anna Smith-Realm=declined");
    // Remove clears both forms of the mark.
    s.run(String.raw`NS.inviteQueue.remove("Anna Smith-Realm")`);
    expect(labels(s)).toBe("");
  });

  it("matches the game's reply to a hyphenated surname instead of cutting it at the first hyphen", () => {
    const s = withQueue();
    s.run(String.raw`GuildedInvites.names = { { name = "Anna Smith-Jones", at = "a" } }`);
    s.run("NS.inviteQueue.open()");
    s.run(String.raw`NS.inviteQueue.markInvited("Anna Smith-Jones")`);
    say(s, "Anna Smith-Jones is already in a guild.");
    expect(labels(s)).toBe("handled:Anna Smith-Jones=inguild");
    // A reply with a realm suffix on a plain name still matches.
    s.run(String.raw`GuildedInvites.names = { { name = "Amy Archer", at = "a" } }; NS.inviteQueue.markInvited("Amy Archer")`);
    say(s, "Amy Archer-Realm declines your guild invitation.");
    expect(labels(s)).toBe("invited:Amy Archer=declined");
  });

  it("brings a name back when its requester posts it again after joining or being in another guild", () => {
    const s = withQueue();
    s.run(String.raw`GuildedInvites.names = { { name = "Amy Archer", at = "2026-11-10T10:00:00Z" } }`);
    s.run("NS.inviteQueue.open()");
    click(s, 1);
    say(s, "Amy Archer has joined the guild.");
    expect(labels(s)).toBe(""); // joined, and not on the roster list: hidden for that post
    s.run("CLOCKS = CLOCKS + NS.inviteQueue.PENDING_SECONDS + 80"); // (the click's pending window is over)
    s.run(String.raw`GuildedInvites.names[1].at = "2026-11-12T10:00:00Z"`); // she left and posted again
    expect(labels(s)).toBe("todo:Amy Archer=nil");
    // Another guild's member: handled for that post, a todo again after a newer post.
    say(s, "Amy Archer is already in a guild.");
    expect(labels(s)).toBe("handled:Amy Archer=inguild");
    s.run("CLOCKS = CLOCKS + 200");
    s.run(String.raw`GuildedInvites.names[1].at = "2026-11-13T10:00:00Z"`);
    expect(labels(s)).toBe("todo:Amy Archer=nil");
    // Without a post time to compare, an answer expires after a day.
    s.run(String.raw`GuildedInvites.names[1].at = "x"; NS.inviteQueue.markInvited("Amy Archer"); DB.inviteState["amy archer"] = { state = "inguild", at = CLOCKS }`);
    expect(labels(s)).toBe("handled:Amy Archer=inguild");
    s.run("CLOCKS = CLOCKS + 86401");
    expect(labels(s)).toBe("todo:Amy Archer=nil");
  });

  it("offers Remove on a not-found row, never lists it for sending, and shows it again only after a repost", () => {
    const s = withQueue();
    s.run("NS.inviteQueue.open()");
    click(s, 1);
    say(s, "Player Amy Archer not found.");
    expect(s.run("return NS.inviteQueue.text()")).toBe("/ginvite Bob Brewer");
    expect(s.run(String.raw`return tostring(INVITES()[1].shown)`)).not.toBe("true");
    s.run(`NS.inviteQueue.remove("Amy Archer")`);
    expect(labels(s)).toBe("todo:Bob Brewer=nil");
    s.run(String.raw`GuildedInvites.names[1].at = "2026-11-10T12:00:00Z"`);
    expect(labels(s)).toBe("todo:Amy Archer=nil|todo:Bob Brewer=nil");
  });
  // What the window shows, read from the recorded font strings and textures (creation order: header, section heads, rows).
  const shown = (lua: LuaSession) => lua.run(String.raw`local t = {} for _, r in ipairs(FS) do local x = rawget(r, "text") if type(x) == "string" and x ~= "" and rawget(r, "shown") ~= false then t[#t + 1] = x end end return table.concat(t, "\n")`);
  const highlights = (lua: LuaSession) => lua.run(String.raw`local n = 0 for _, r in ipairs(TEX) do if rawget(r, "shown") then n = n + 1 end end return n`);

  it("shows three sections: to invite now, invited and waiting with the time since, and handled behind a toggle", () => {
    const s = withQueue();
    s.run(String.raw`GuildedInvites.names = { { name = "Amy Archer", at = "a" }, { name = "Bob Brewer", at = "b" }, { name = "Cat Carter", at = "c" }, { name = "Eve Ellis", at = "d" }, { name = "Zed Zealot", at = "e" } }`);
    s.run("NS.inviteQueue.open()");
    click(s, 1); // Amy: invited
    click(s, 3); // todo is now Bob, Cat, Eve: Eve
    say(s, "Eve Ellis is already in a guild.");
    s.run("CLOCKS = CLOCKS + 90; NS.inviteQueue.refresh()");
    const text = shown(s);
    expect(text).toContain("To invite now (2)");
    expect(text).toContain("Bob Brewer");
    expect(text).toContain("Cat Carter");
    expect(text).toContain("Invited, waiting for them to accept (1)");
    // Only copied, no game message yet: "copied ... waiting", not "invited".
    expect(text).toContain("Amy Archer  |cff8c96a3copied 1 min ago, waiting|r");
    expect(text).toContain("Show handled (1)");
    expect(text).not.toContain("Eve Ellis"); // another guild: out of the default view
    expect(text).not.toContain("Zed Zealot"); // already in our guild: gone
    expect(text).not.toContain("already in a guild");
    // The toggle shows and hides the handled name.
    s.run("NS.inviteQueue.showHandled = true; NS.inviteQueue.refresh()");
    expect(shown(s)).toContain("Eve Ellis (already in a guild)");
    expect(shown(s)).toContain("Hide handled (1)");
    s.run("NS.inviteQueue.showHandled = false; NS.inviteQueue.refresh()");
    expect(shown(s)).not.toContain("Eve Ellis");
  });

  it("shows Invite again on an invited row only from 60 s, and an expired invite goes back to the main list", () => {
    const s = withQueue();
    s.run("NS.inviteQueue.open()");
    click(s, 1);
    expect(lines(s)).toBe("/ginvite Bob Brewer"); // Amy is waiting: no button yet
    expect(s.run("return #COPIED")).toBe("1");
    s.run("CLOCKS = CLOCKS + 60; NS.inviteQueue.refresh()");
    expect(lines(s)).toBe("/ginvite Bob Brewer|/ginvite Amy Archer");
    click(s, 2); // the Invite again button on the invited row (Bob to invite, then Amy)
    expect(s.run("return COPIED[#COPIED]")).toBe("/ginvite Amy Archer");
    expect(lines(s)).toBe("/ginvite Bob Brewer"); // marked again: waiting afresh
    s.run("CLOCKS = CLOCKS + NS.inviteQueue.PENDING_SECONDS + 1; NS.inviteQueue.refresh()");
    expect(s.run("local sec = NS.inviteQueue.sections() return #sec.todo .. ':' .. #sec.invited")).toBe("2:0");
    expect(shown(s)).not.toContain("Invited, waiting");
    expect(s.run("return #SENT .. #OPENED")).toBe("00"); // no invite API, nothing in the chat box
  });

  it("says copied until the game confirms the invite, then invited; declined and expired act at once", () => {
    const s = withQueue();
    s.run("NS.inviteQueue.open()");
    click(s, 1);
    expect(shown(s)).toContain("Amy Archer  |cff8c96a3copied just now, waiting|r");
    say(s, "You have invited Amy Archer to join your guild.");
    expect(shown(s)).toContain("Amy Archer  |cff8c96a3invited just now|r");
    expect(shown(s)).not.toContain("copied");
    say(s, "Amy Archer declines your guild invitation.");
    expect(shown(s)).toContain("Amy Archer  |cff8c96a3declined|r");
    expect(lines(s)).toBe("/ginvite Bob Brewer|/ginvite Amy Archer"); // Invite again at once
    click(s, 2);
    expect(s.run("return tostring(NS.inviteQueue.sections().invited[1].state)")).toBe("nil"); // a new click starts over
    say(s, "The guild invitation to Amy Archer has expired.");
    expect(s.run("local sec = NS.inviteQueue.sections() return #sec.todo .. ':' .. #sec.invited")).toBe("2:0");
  });

  it("keeps the window current by itself: a 30 s ticker moves an expired invite, and a roster update refreshes it", () => {
    const s = withQueue();
    s.run(String.raw`ROSTER = {}; WIN = nil; for _, f in ipairs(FRAMES) do if rawget(f, "template") == "BasicFrameTemplateWithInset" then WIN = f end end`);
    s.run("NS.inviteQueue.open()");
    s.run(String.raw`WIN = nil; for _, f in ipairs(FRAMES) do if rawget(f, "template") == "BasicFrameTemplateWithInset" then WIN = f end end`);
    // Opened before the roster loaded: Zed (already in the guild) is listed as to invite.
    expect(shown(s)).toContain("To invite now (3)");
    s.run(String.raw`ROSTER = { "Zed Zealot-Realm", "Dan Dorn-Realm" }; WIN.IsShown = function() return true end; C_Timer.After = function(_, fn) fn() end
      for _, f in ipairs(FRAMES) do if f.scripts.OnEvent and not rawget(f, "template") then f.scripts.OnEvent(f, "GUILD_ROSTER_UPDATE") end end`);
    expect(shown(s)).toContain("To invite now (2)");
    expect(s.run("return tostring(WIN.scripts.OnUpdate ~= nil)")).toBe("true");
    click(s, 1);
    expect(shown(s)).toContain("Invited, waiting for them to accept (1)");
    s.run("CLOCKS = CLOCKS + NS.inviteQueue.PENDING_SECONDS + 5"); // expired, but nothing refreshed yet
    expect(shown(s)).toContain("Invited, waiting for them to accept (1)");
    s.run("WIN.scripts.OnUpdate(WIN, 10)"); // under 30 s: nothing
    expect(shown(s)).toContain("Invited, waiting for them to accept (1)");
    s.run("WIN.scripts.OnUpdate(WIN, 25)"); // 35 s in all
    expect(shown(s)).not.toContain("Invited, waiting");
    expect(shown(s)).toContain("To invite now (2)");
  });

  it("counts the waiting names for the login notice only once the roster is loaded", () => {
    const s = withQueue();
    s.run("ROSTER = {}");
    s.run("NS.inviteQueue.notify()");
    expect(s.run("return #(CHAT or {})")).toBe("0");
    s.run('ROSTER = { "Zed Zealot-Realm", "Dan Dorn-Realm" }');
    s.run("NS.inviteQueue.notify()");
    expect(s.run("return CHAT[1]")).toContain("2 waiting for a guild invite");
  });

  it("scrolls a 400-name list through a fixed pool of rows, with the mouse wheel, a search box and a height that fits the screen", () => {
    // Owner report (6 Dec 2026): in a 400-member guild the window was crowded and could not show the rest of the names.
    const s = withQueue();
    s.run(String.raw`ROSTER = {}; local t = {} for i = 1, 400 do t[i] = { name = string.format("Name%03d Last", i), at = "t" .. i } end GuildedInvites.names = t`);
    s.run(String.raw`HEIGHTS = {}; local make = CreateFrame
      CreateFrame = function(kind, name, parent, template)
        local f = make(kind, name, parent, template)
        if template == "BasicFrameTemplateWithInset" then f.SetSize = function(self, w, h) HEIGHTS[#HEIGHTS + 1] = h end end
        if template == "UIPanelScrollFrameTemplate" then SCROLL = f; f.SetVerticalScroll = function(self, v) SCROLLED = v end end
        if kind == "EditBox" then SEARCH = f end
        return f
      end`);
    s.run("NS.inviteQueue.open()");
    expect(s.run(String.raw`return #NS.inviteQueue.sections().todo`)).toBe("400");
    // A fixed pool: one Invite button per slot, never one per name.
    const slots = Number(s.run("return #INVITES()"));
    expect(slots).toBeGreaterThan(5);
    expect(slots).toBeLessThan(25);
    expect(s.run("return LIVE()[1].inviteLine()")).toBe("/ginvite Name001 Last");
    expect(shown(s)).toContain("To invite now (400)");
    expect(shown(s)).not.toContain("more"); // no "+N more": every name can be reached
    // The mouse wheel: down three lines a notch, never past the end, back up to the top.
    s.run("SCROLL.scripts.OnMouseWheel(SCROLL, -1)");
    expect(s.run("return NS.inviteQueue.offset")).toBe("3");
    expect(s.run("return LIVE()[1].inviteLine()")).toBe("/ginvite Name003 Last"); // line 4 = the third name (line 1 is the head)
    expect(s.run("return SCROLLED")).toBe(String(3 * 28));
    s.run("NS.inviteQueue.scroll(1000)"); // far past the end
    const visible = Number(s.run("return NS.inviteQueue.visibleLines()"));
    expect(s.run("return NS.inviteQueue.offset")).toBe(String(401 - visible)); // 401 lines: the head and 400 names
    expect(s.run(String.raw`local t = LIVE() return t[#t].inviteLine()`)).toBe("/ginvite Name400 Last");
    // Dragging the scrollbar moves the rows too.
    s.run("SCROLL.scripts.OnVerticalScroll(SCROLL, 28 * 100)");
    expect(s.run("return LIVE()[1].inviteLine()")).toBe("/ginvite Name100 Last");
    s.run("NS.inviteQueue.scroll(-1000); SCROLL.scripts.OnMouseWheel(SCROLL, 1)"); // far past the top
    expect(s.run("return NS.inviteQueue.offset")).toBe("0");
    // The search keeps the names that contain the text and starts at the top; clearing it brings every name back.
    s.run(String.raw`SEARCH.GetText = function() return "name25" end; SEARCH.scripts.OnTextChanged(SEARCH)`);
    expect(s.run(String.raw`local t = {} for _, f in ipairs(LIVE()) do t[#t + 1] = f.inviteName() end return table.concat(t, "|")`))
      .toBe("Name250 Last|Name251 Last|Name252 Last|Name253 Last|Name254 Last|Name255 Last|Name256 Last|Name257 Last|Name258 Last|Name259 Last");
    expect(shown(s)).toContain("10 found");
    s.run(String.raw`SEARCH.GetText = function() return "nobody" end; SEARCH.scripts.OnTextChanged(SEARCH)`);
    expect(shown(s)).toContain("No name matches the search.");
    expect(s.run("return #LIVE()")).toBe("0");
    s.run(String.raw`SEARCH.GetText = function() return "" end; SEARCH.scripts.OnTextChanged(SEARCH)`);
    expect(s.run("return LIVE()[1].inviteLine()")).toBe("/ginvite Name001 Last");
    // At most 560 high and never more than 85% of a short screen.
    expect(Number(s.run("return HEIGHTS[#HEIGHTS]"))).toBeLessThanOrEqual(560);
    expect(s.run(String.raw`UIParent = { GetHeight = function() return 400 end } return NS.inviteQueue.windowHeight() <= 400 * 0.85 and "fits" or "no"`)).toBe("fits");
  });

  it("is as tall as its list, and keeps its height and its top left corner while someone types (SP7)", () => {
    const s = withQueue();
    s.run(String.raw`
      local names = {}
      for i = 1, 10 do names[i] = { name = string.format("Name%02d Last", i), at = tostring(i) } end
      GuildedInvites.names = names
      H = {}; POINT = nil
      local make = CreateFrame
      CreateFrame = function(kind, name, parent, template)
        local f = make(kind, name, parent, template)
        if name == "GuildedInviteQueuePanel" then
          f.SetHeight = function(_, h) H[#H + 1] = h end
          f.GetLeft = function() return 100 end; f.GetTop = function() return 700 end
          f.SetPoint = function(_, ...) POINT = table.concat({ (select(1, ...)), tostring((select(4, ...))), tostring((select(5, ...))) }, " ") end
        end
        if kind == "EditBox" then SEARCH = f end
        return f
      end
      NS.inviteQueue.open()`);
    expect(s.run("return H[#H]")).toBe(String(92 + 70 + 11 * 28)); // the head and ten names
    s.run(String.raw`SEARCH.GetText = function() return "name01" end; SEARCH.scripts.OnTextChanged(SEARCH)`);
    expect(s.run("return #H")).toBe("1");
    s.run(String.raw`SEARCH.GetText = function() return "" end; SEARCH.scripts.OnTextChanged(SEARCH)`);
    s.run("GuildedInvites.names = {}; NS.inviteQueue.refresh()");
    expect(s.run("return H[#H]")).toBe(String(92 + 70 + 4 * 28));
    expect(s.run("return POINT")).toBe("TOPLEFT 100 700");
    expect(Number(s.run("return NS.inviteQueue.fitHeight(400)"))).toBeLessThanOrEqual(560);
  });

  it("says plainly that the marks stay on this computer", () => {
    const s = withQueue();
    s.run("NS.inviteQueue.open()");
    expect(shown(s)).toContain("Marks stay on this computer: another officer may invite the same names.");
  });

  it("says Nobody to invite right now when nothing needs an invite, and keeps the invited ones out of the main count", () => {
    const s = withQueue();
    s.run("GuildedInvites.names = {}; NS.inviteQueue.open()");
    expect(shown(s)).toContain("To invite now (0)");
    expect(shown(s)).toContain("Nobody to invite right now.");
    s.run(String.raw`GuildedInvites.names = { { name = "Amy Archer", at = "a" } }; NS.inviteQueue.refresh()`);
    click(s, 1);
    expect(shown(s)).toContain("To invite now (0)");
    expect(shown(s)).toContain("Nobody to invite right now.");
    expect(shown(s)).toContain("Invited, waiting for them to accept (1)");
    expect(s.run("NS.inviteQueue.notify(); return #(CHAT or {})")).toBe("1"); // only the click message: nothing is waiting to be invited
  });

  it("highlights the first name still to invite and names it in the header, never an invited one", () => {
    const s = withQueue();
    s.run("NS.inviteQueue.open()");
    expect(s.run("return NS.inviteQueue.selected")).toBe("amy archer");
    expect(highlights(s)).toBe("1");
    expect(shown(s)).toContain("Click Invite on a row, then Ctrl+C, paste it in your chat box (Ctrl+V) and press Enter.");
    click(s, 1); // Amy is invited: the next one is highlighted
    expect(s.run("return NS.inviteQueue.selected")).toBe("bob brewer");
    expect(highlights(s)).toBe("1");
    expect(shown(s)).toContain("Click Invite on a row, then Ctrl+C");
    expect(shown(s)).not.toContain("Copy /ginvite Amy Archer");
    click(s, 1);
    expect(s.run("return tostring(NS.inviteQueue.selected)")).toBe("nil");
    expect(highlights(s)).toBe("0");
    expect(shown(s)).not.toContain("for the highlighted row");
  });

  it("names the first and last name in the invite line, even when the row waits behind a not-found name", () => {
    const s = withQueue();
    s.run("NS.inviteQueue.open()");
    click(s, 1);
    say(s, "Player Amy Archer not found.");
    // Amy needs a fix (Remove): the highlight and header go to the next name.
    expect(s.run("return NS.inviteQueue.selected")).toBe("bob brewer");
    expect(shown(s)).toContain("Click Invite on a row, then Ctrl+C");
  });

  it("speaks French on a French client", () => {
    const s = withQueue();
    s.run(`GetLocale = function() return "frFR" end; NS.L = function(x) return x end`);
    s.load("Locale.lua");
    s.run("NS.inviteQueue.open()");
    expect(shown(s)).toContain("\u00c0 inviter maintenant (2)");
  });
});

// 9.3.1: marks survive a slow /reload; the copy box and the list age.
describe("InviteQueue.lua: after a slow reload", () => {
  const click = (lua: LuaSession, index: number) => lua.run(String.raw`local f = LIVE()[${index}] f.scripts.OnClick(f)`);
  it("keeps a sent invitation as waiting for 30 minutes, so a three-minute /reload cannot make an officer invite twice", () => {
    const s = withQueue();
    s.run("NS.inviteQueue.open()");
    click(s, 1);
    s.run("CLOCKS = CLOCKS + 400"); // more than the three minutes a reload took on the owner's PC
    expect(s.run("local sec = NS.inviteQueue.sections() return #sec.invited")).toBe("1");
    expect(s.run("return NS.inviteQueue.PENDING_SECONDS")).toBe("1800");
    // The mark itself is saved data (GuildedDB.inviteSent), not window state.
    expect(s.run("local n = 0 for _ in pairs(DB.inviteSent or {}) do n = n + 1 end return n")).toBe("1");
  });
  it("says when the companion last wrote the list, and asks for the copy box below the window", () => {
    const s = withQueue();
    s.run(String.raw`GuildedInvites.fetchedAt = "2026-11-13T22:09:36Z"`);
    s.run("NS.inviteQueue.open()");
    expect(s.run(String.raw`local t = {} for _, r in ipairs(FS) do local x = rawget(r, "text") if type(x) == "string" and x:find("^List from") then t[#t + 1] = x end end return table.concat(t, "|")`)).toContain("Reload after the companion syncs.");
    s.run(String.raw`ANCHORS = {}; NS.showCopyText = function(text, title, anchor) ANCHORS[#ANCHORS + 1] = tostring(anchor ~= nil and anchor.GetBottom ~= nil) end`);
    click(s, 1);
    expect(s.run("return table.concat(ANCHORS, ',')")).toBe("true");
  });
});

describe("InviteQueue.lua: capture of the game's reply (9.3.2)", () => {
  const fire = (s: LuaSession, event: string, ...args: string[]) => s.run(`for _, f in ipairs(FRAMES) do if f.scripts.OnEvent and not rawget(f, "template") then f.scripts.OnEvent(f, ${JSON.stringify(event)}, ${args.map((a) => JSON.stringify(a)).join(", ")}) end end`);
  const setup = () => {
    const s = withQueue();
    s.run(String.raw`DIAG = {}; NS.logDiagnostic = function(kind, detail) DIAG[#DIAG + 1] = kind .. "|" .. detail end; CLOCK = 100; function GetTime() return CLOCK end`);
    s.run("NS.inviteQueue.open()");
    return s;
  };
  const kept = (s: LuaSession) => s.run(String.raw`local t = {} for _, r in ipairs(DB.inviteReplies or {}) do t[#t + 1] = r.text end return table.concat(t, ";")`);
  it("never logs online/offline lines, and never writes a diagnostic (no red chat line) for an invite reply", () => {
    const s = setup();
    s.run(String.raw`local f = LIVE()[1] f.scripts.OnClick(f)`);
    fire(s, "CHAT_MSG_SYSTEM", "Assabim Lepoq has gone offline.");
    fire(s, "CHAT_MSG_SYSTEM", "|Hplayer:Rosenoire Blackrose|h[Rosenoire Blackrose]|h has come online.");
    fire(s, "CHAT_MSG_SYSTEM", "Amy Archer has gone offline."); // even the invited name
    fire(s, "CHAT_MSG_SYSTEM", "Largent Dubeurre has gone offline.");
    expect(kept(s)).toBe("");
    fire(s, "CHAT_MSG_SYSTEM", "Amy Archer did something unexpected.");
    expect(kept(s)).toBe("system: Amy Archer did something unexpected.");
    expect(s.run("return #DIAG")).toBe("0");
  });
  it("ignores unrelated system lines, and lines before a click or after ten seconds", () => {
    const s = setup();
    fire(s, "CHAT_MSG_SYSTEM", "Amy Archer is busy.");
    s.run(String.raw`local f = LIVE()[1] f.scripts.OnClick(f)`);
    fire(s, "CHAT_MSG_SYSTEM", "Someone else entirely.");
    s.run("CLOCK = 200");
    fire(s, "CHAT_MSG_SYSTEM", "Amy Archer is late.");
    expect(kept(s)).toBe("");
  });
  it("matches each real outcome in English and in French (the client's localized strings)", () => {
    const outcomes: [string, string, string, string, string][] = [
      ["ERR_GUILD_PLAYER_NOT_FOUND_S", "Joueur %s introuvable.", "Joueur Amy Archer introuvable.", "Amy Archer", "notfound"],
      ["ERR_ALREADY_IN_GUILD_S", "%s est d\u00e9j\u00e0 dans une guilde.", "Amy Archer est d\u00e9j\u00e0 dans une guilde.", "Amy Archer", "inguild"],
      ["ERR_ALREADY_INVITED_TO_GUILD_S", "%s a d\u00e9j\u00e0 \u00e9t\u00e9 invit\u00e9 dans une guilde.", "Amy Archer a d\u00e9j\u00e0 \u00e9t\u00e9 invit\u00e9 dans une guilde.", "Amy Archer", "already"],
      ["ERR_GUILD_DECLINE_S", "%s refuse votre invitation.", "Amy Archer refuse votre invitation.", "Amy Archer", "declined"],
      ["ERR_IGNORING_YOU_S", "%s vous ignore.", "Amy Archer vous ignore.", "Amy Archer", "ignored"],
    ];
    for (const [g, fmt, text, , state] of outcomes) {
      const fr = setup();
      fr.run(`_G.${g} = ${JSON.stringify(fmt)}`);
      fr.run(String.raw`local f = LIVE()[1] f.scripts.OnClick(f)`);
      expect(fr.run(`return tostring(NS.inviteQueue.onSystemMessage(${JSON.stringify(text)}))`)).toBe("true");
      expect(fr.run(`return DB.inviteState["amy archer"].state`)).toBe(state);
    }
    const en = setup();
    en.run(String.raw`local f = LIVE()[1] f.scripts.OnClick(f)`);
    for (const [text, state] of [["Amy Archer is ignoring you.", "ignored"], ["Amy Archer declines your guild invitation.", "declined"], ["Amy Archer has already been invited to a guild.", "already"], ["Your guild is full.", "full"]]) {
      expect(en.run(`return tostring(NS.inviteQueue.onSystemMessage(${JSON.stringify(text)}))`)).toBe("true");
      expect(en.run(`return DB.inviteState["amy archer"].state`)).toBe(state);
    }
  });
  it("shows one reminder line for several waiting invites, repeats it only for new names, and Next walks through the names", () => {
    const s = setup();
    s.run(String.raw`CHAT = {}; NEXTS = {}; NS.showCopyText = function(text, title, anchor, onNext) COPIED[#COPIED + 1] = text; NEXTS[#NEXTS + 1] = onNext end`);
    s.run(String.raw`local f = LIVE()[1] f.scripts.OnClick(f)`);
    expect(s.run("return #CHAT")).toBe("1"); // one line for the list, not one per click
    expect(s.run("return CHAT[1]")).toContain("invites waiting");
    expect(s.run("return type(NEXTS[1])")).toBe("function"); // other names wait: Next is offered
    s.run(String.raw`CHAT = {}; COPIED = {}; NEXTS[1]()`);
    expect(s.run("return COPIED[1]")).toMatch(/^\/ginvite /);
    expect(s.run("return #CHAT")).toBe("0");
  });
});

describe("InviteQueue.lua: which reply lines are kept (9.3.3)", () => {
  const fire = (s: LuaSession, event: string, ...args: string[]) => s.run(`for _, f in ipairs(FRAMES) do if f.scripts.OnEvent and not rawget(f, "template") then f.scripts.OnEvent(f, ${JSON.stringify(event)}, ${args.map((a) => JSON.stringify(a)).join(", ")}) end end`);
  const kept = (s: LuaSession) => s.run(String.raw`local t = {} for _, r in ipairs(DB.inviteReplies or {}) do t[#t + 1] = r.text end return table.concat(t, ";")`);
  // `names`: the waiting names in GuildedInvites (none of them in the guild).
  const setup = (names: string[] = ["Amy Archer", "Bob Brewer"]) => {
    const s = withQueue();
    s.run(`GuildedInvites = { fetchedAt = "x", names = { ${names.map((n, i) => `{ name = ${JSON.stringify(n)}, at = "2026-11-06T10:0${i}:00Z" }`).join(", ")} } }`);
    s.run(String.raw`DIAG = {}; NS.logDiagnostic = function(kind, detail) DIAG[#DIAG + 1] = kind .. "|" .. detail end; CLOCK = 100; function GetTime() return CLOCK end`);
    s.run("NS.inviteQueue.open()");
    return s;
  };
  const clickName = (s: LuaSession, name: string) => s.run(String.raw`for _, f in ipairs(INVITES()) do if f.inviteName() == ${JSON.stringify(name)} then f.scripts.OnClick(f) return end end error("no row for " .. ${JSON.stringify(name)})`);

  it("never keeps a French client's online and offline lines, from its strings or from the fallback words", () => {
    const s = setup();
    s.run(`ERR_FRIEND_ONLINE_SS = "|Hplayer:%s|h[%s]|h s'est connect\\195\\169(e)."; ERR_FRIEND_OFFLINE_S = "%s s'est d\\195\\169connect\\195\\169(e)."`);
    clickName(s, "Amy Archer");
    fire(s, "CHAT_MSG_SYSTEM", "|Hplayer:Amy Archer|h[Amy Archer]|h s'est connecté(e).");
    fire(s, "CHAT_MSG_SYSTEM", "Amy Archer s'est déconnecté(e).");
    fire(s, "CHAT_MSG_SYSTEM", "Amy Archer est maintenant en ligne.");
    expect(kept(s)).toBe("");
  });

  it("never keeps German or Spanish online and offline lines, even without the client's strings", () => {
    const s = setup();
    clickName(s, "Amy Archer");
    for (const line of ["Amy Archer ist jetzt online.", "Amy Archer ist jetzt offline.", "Amy Archer se ha conectado.", "Amy Archer se ha desconectado."]) fire(s, "CHAT_MSG_SYSTEM", line);
    expect(kept(s)).toBe("");
  });

  it("reads the game's positional strings (%1$s) like the plain ones", () => {
    const s = setup();
    s.run(`ERR_GUILD_DECLINE_S = "%1$s lehnt Eure Gildeneinladung ab."`);
    clickName(s, "Amy Archer");
    expect(s.run(`return tostring(NS.inviteQueue.onSystemMessage("Amy Archer lehnt Eure Gildeneinladung ab."))`)).toBe("true");
    expect(s.run(`return DB.inviteState["amy archer"].state`)).toBe("declined");
  });

  it("keeps an error line only when it names the player just clicked, with or without a realm", () => {
    const s = setup();
    clickName(s, "Amy Archer");
    fire(s, "UI_ERROR_MESSAGE", "51", "You can't do that right now.");
    fire(s, "UI_ERROR_MESSAGE", "51", "Bob Brewer is busy.");
    expect(kept(s)).toBe("");
    fire(s, "UI_ERROR_MESSAGE", "51", "Amy Archer-Mirage is busy.");
    expect(kept(s)).toBe("error: Amy Archer-Mirage is busy.");
  });

  it("matches the whole name only: Ann Lee is not found inside Joann Lee or Ann Leeroy", () => {
    const s = setup(["Ann Lee", "Bob Brewer"]);
    clickName(s, "Ann Lee");
    fire(s, "CHAT_MSG_SYSTEM", "Joann Lee did something unexpected.");
    fire(s, "CHAT_MSG_SYSTEM", "Ann Leeroy did something unexpected.");
    expect(kept(s)).toBe("");
    fire(s, "CHAT_MSG_SYSTEM", "|Hplayer:Ann Lee|h[Ann Lee]|h did something unexpected.");
    expect(kept(s)).toBe("system: |Hplayer:Ann Lee|h[Ann Lee]|h did something unexpected.");
    expect(s.run("return tostring(NS.inviteQueue.namesPlayer('ann lee-mirage is busy', 'ann lee'))")).toBe("true");
  });

  it("finds an accented name however the line writes its accents", () => {
    const s = setup(["Émilie Dûr", "Bob Brewer"]);
    clickName(s, "Émilie Dûr");
    fire(s, "CHAT_MSG_SYSTEM", "Émilie Dûr did something unexpected.");
    expect(kept(s)).toBe("system: Émilie Dûr did something unexpected.");
    fire(s, "CHAT_MSG_SYSTEM", "Amémilie Dûr did something unexpected.");
    expect(s.run("return #DB.inviteReplies")).toBe("1");
  });

  it("keeps the newest 20 lines at most", () => {
    const s = setup();
    clickName(s, "Amy Archer");
    for (let i = 1; i <= 12; i++) fire(s, "CHAT_MSG_SYSTEM", `Amy Archer odd line ${i}.`);
    clickName(s, "Bob Brewer");
    for (let i = 1; i <= 12; i++) fire(s, "CHAT_MSG_SYSTEM", `Bob Brewer odd line ${i}.`);
    expect(s.run("return #DB.inviteReplies")).toBe("20");
    expect(s.run("return DB.inviteReplies[1].text")).toBe("system: Amy Archer odd line 5.");
    expect(s.run("return DB.inviteReplies[20].text")).toBe("system: Bob Brewer odd line 12.");
  });

  it("Next walks through every waiting name once, then the box offers no Next", () => {
    const s = setup(["Amy Archer", "Bob Brewer", "Cid Cole", "Dee Dale"]);
    s.run(String.raw`NEXTS = {}; NS.showCopyText = function(text, title, anchor, onNext) COPIED[#COPIED + 1] = text; NEXTS[#NEXTS + 1] = onNext or false end`);
    clickName(s, "Amy Archer");
    s.run("COPIED = {}");
    // Each Next puts the following name in the box; the last box has no Next, so it closes after its copy.
    for (let i = 0; i < 3; i++) s.run("local f = NEXTS[#NEXTS]; if f then f() end");
    expect(s.run("return table.concat(COPIED, '|')")).toBe("/ginvite Bob Brewer|/ginvite Cid Cole|/ginvite Dee Dale");
    expect(s.run("return tostring(NEXTS[#NEXTS])")).toBe("false");
  });
});

describe("InviteQueue.lua: reports for the bot's request expiry (9.3.5)", () => {
  const withIds = (extra = "") => {
    const s = withQueue();
    s.run(`GuildedInvites.names = { { name = "Amy Archer", at = "2026-11-10T10:00:00Z", id = "req_amy_0001"${extra} }, { name = "Bob Brewer", at = "2026-11-14T10:00:00Z", id = "req_bob_0001" } }`);
    return s;
  };
  const say = (lua: LuaSession, text: string) => lua.run(`return tostring(NS.inviteQueue.onSystemMessage(${JSON.stringify(text)}))`);
  const report = (lua: LuaSession, id: string) => lua.run(`local r = DB.inviteReports and DB.inviteReports[${JSON.stringify(id)}] if not r then return "none" end return tostring(r.sent) .. ":" .. tostring(r.state) .. ":" .. tostring(r.removed)`);

  it("counts every invite the game confirms per request and follows the bot's own count", () => {
    const s = withIds(`, sent = 2`);
    s.run(`NS.inviteQueue.markInvited("Amy Archer")`);
    expect(say(s, "You have invited Amy Archer to join your guild.")).toBe("true");
    expect(report(s, "req_amy_0001")).toBe("3:nil:nil");
    s.run(`NS.inviteQueue.markInvited("Amy Archer")`);
    say(s, "You have invited Amy Archer to join your guild.");
    expect(report(s, "req_amy_0001")).toBe("4:nil:nil");
  });
  it("reports declined, already in a guild and not found from the game's own message", () => {
    const s = withIds();
    for (const [text, name, state] of [
      ["Amy Archer declines your guild invitation.", "Amy Archer", "declined"],
      ["Bob Brewer is already in a guild.", "Bob Brewer", "inguild"],
      ["Player Amy Archer not found.", "Amy Archer", "notfound"]
    ] as Array<[string, string, string]>) {
      s.run(`NS.inviteQueue.markInvited(${JSON.stringify(name)})`);
      say(s, text);
      expect(report(s, name === "Amy Archer" ? "req_amy_0001" : "req_bob_0001")).toContain(`:${state}:`);
    }
  });
  it("matches the answers through the client's localized global strings, not English text", () => {
    const s = withQueue();
    s.run(`ERR_GUILD_DECLINE_S = "%s refuse votre invitation."; ERR_ALREADY_IN_GUILD_S = "%s est d%s dans une guilde."; ERR_GUILD_INVITE_S = "Vous avez invit\u00e9 %s dans votre guilde."`);
    s.run(`GuildedInvites.names = { { name = "Amy Archer", at = "2026-11-10T10:00:00Z", id = "req_amy_0001" } }`);
    s.run(`NS.inviteQueue.markInvited("Amy Archer")`);
    expect(say(s, "Amy Archer refuse votre invitation.")).toBe("true");
    expect(report(s, "req_amy_0001")).toContain(":declined:");
    expect(say(s, "Vous avez invit\u00e9 Amy Archer dans votre guilde.")).toBe("true");
    expect(report(s, "req_amy_0001")).toBe("1:nil:nil");
  });
  it("sends nothing for a row without an id, and ignores names the officer never invited", () => {
    const s = withQueue();
    s.run(`NS.inviteQueue.markInvited("Amy Archer")`);
    say(s, "You have invited Amy Archer to join your guild.");
    expect(s.run("return tostring(DB.inviteReports)")).toBe("nil");
    const t = withIds();
    say(t, "Amy Archer declines your guild invitation."); // never clicked here
    expect(report(t, "req_amy_0001")).toBe("none");
  });
  it("marks a removed row so the bot closes the request", () => {
    const s = withIds();
    s.run(`NS.inviteQueue.remove("Amy Archer")`);
    expect(report(s, "req_amy_0001")).toBe("0:nil:true");
  });
  it("keeps at most 60 reports, dropping the oldest", () => {
    const s = withQueue();
    s.run(`local t = {} for i = 1, 62 do t[i] = { name = "First" .. i .. " Last" .. i, at = "2026-11-10T10:00:00Z", id = "req_n_" .. string.format("%04d", i) } end GuildedInvites.names = t
      for i = 1, 62 do CLOCKS = 6000 + i; NS.inviteQueue.reportFor("first" .. i .. " last" .. i, "declined") end`);
    expect(s.run(`local n = 0 for _ in pairs(DB.inviteReports) do n = n + 1 end return n`)).toBe("60");
    expect(report(s, "req_n_0001")).toBe("none");
    expect(report(s, "req_n_0062")).toContain("declined");
  });
  it("lists a fresher day first and keeps the bot's order inside one day", () => {
    const s = withQueue();
    s.run(`GuildedInvites.names = { { name = "Old One", at = "2026-11-01T10:00:00Z" }, { name = "Mid Day", at = "2026-11-10T09:00:00Z" }, { name = "Mid Later", at = "2026-11-10T18:00:00Z" }, { name = "Fresh One", at = "2026-11-14T10:00:00Z" } }`);
    expect(s.run(`local t = {} for _, l in ipairs(NS.inviteQueue.list()) do t[#t + 1] = l.name end return table.concat(t, "|")`)).toBe("Fresh One|Mid Day|Mid Later|Old One");
  });
  it("shows age, invites sent and the bot's status on the row", () => {
    const s = withQueue();
    s.run(`CLOCKS = UTILNS.util.isoEpoch("2026-11-15T10:00:00Z")`);
    s.run(`GuildedInvites.names = { { name = "Amy Archer", at = "2026-11-10T10:00:00Z", id = "req_amy_0001", sent = 3, state = "confirm" }, { name = "Bob Brewer", at = "2026-11-15T07:00:00Z", id = "req_bob_0001", state = "declined" } }`);
    s.run("NS.inviteQueue.open()");
    const texts = s.run(`local t = {} for _, r in ipairs(FS) do local x = rawget(r, "text") if type(x) == "string" and (string.find(x, "Amy Archer") or string.find(x, "Bob Brewer")) then t[#t + 1] = x end end return table.concat(t, "|")`);
    expect(texts).toContain("5d old, 3 sent, asked to confirm");
    expect(texts).toContain("3h old, declined in game");
  });
  it("tags names on the officers' do-not-invite list in red, with or without a realm, and only for officers", () => {
    const s = withQueue();
    s.run(String.raw`GuildedDni = { names = { "bob brewer-Forever", "Nobody Here" } }`);
    s.run("NS.inviteQueue.open()");
    expect(s.run(String.raw`local t = {} for _, i in ipairs(NS.inviteQueue.sections().todo) do t[#t + 1] = i.name .. ":" .. tostring(i.dni) end return table.concat(t, "|")`)).toBe("Amy Archer:nil|Bob Brewer:true");
    const texts = s.run(`local t = {} for _, r in ipairs(FS) do local x = rawget(r, "text") if type(x) == "string" and string.find(x, "[Dd]o.not.invite") then t[#t + 1] = x end end return table.concat(t, "|")`);
    expect(texts).toContain("|cffff4040On the do-not-invite list: Bob Brewer|r");
    expect(texts).toContain("Do not invite");
    // No list, no tag; a non-officer gets no sections at all.
    s.run("GuildedDni = nil");
    expect(s.run(String.raw`local n = 0 for _, i in ipairs(NS.inviteQueue.sections().todo) do if i.dni then n = n + 1 end end return n`)).toBe("0");
    const member = withQueue(false);
    member.run(String.raw`GuildedDni = { names = { "Bob Brewer" } }`);
    expect(member.run("return tostring(NS.inviteQueue.sections())")).toBe("nil");
  });
});
