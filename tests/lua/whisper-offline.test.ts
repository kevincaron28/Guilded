import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// Owner report, 11 December 2026: "No player named 'Nyankhat Faele' is currently playing." in chat. Guilded
// whispers guildmates and officers it heard earlier (ledger sums, carried records, dungeon summaries), who may have
// logged off since. The game's answer to one of Guilded's own whispers is hidden, and the name is skipped for a while.
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

function boot(): LuaSession {
  const s = newLuaSession();
  session = s;
  s.run(String.raw`
    GuildedCommBudget = nil
    NS = {}; NOW = 100; TIMERS = {}; SENT = {}; FILTERS = {}; DIAG = {}; HEARD = {}
    function GetTime() return NOW end
    C_Timer = { After = function(delay, fn) TIMERS[#TIMERS + 1] = { at = NOW + delay, fn = fn } end }
    ERR_CHAT_PLAYER_NOT_FOUND_S = "No player named '%s' is currently playing."
    ERR_FRIEND_OFFLINE_S = "%s has gone offline."
    ERR_FRIEND_ONLINE_SS = "|Hplayer:%s|h[%s]|h has come online."
    function ChatFrame_AddMessageEventFilter(event, fn) if event == "CHAT_MSG_SYSTEM" then FILTERS[#FILTERS + 1] = fn end end
    C_ChatInfo = {
      RegisterAddonMessagePrefix = function() return true end,
      SendAddonMessage = function(prefix, text, channel, target) SENT[#SENT + 1] = { prefix = prefix, channel = channel, target = target }; return 0 end,
      SendChatMessage = function(text, channel, language, target) SENT[#SENT + 1] = { chat = true, channel = channel, target = target } end
    }
    -- The game's post-hook: the original runs, then the hook, with the same arguments.
    function hooksecurefunc(a, b, c)
      local owner, name, hook = a, b, c
      if type(a) == "string" then owner, name, hook = _G, a, b end
      local original = owner[name]
      owner[name] = function(...) local r = { original(...) }; hook(...); return unpack(r) end
    end
    FOCUS = nil
    function GetCurrentKeyBoardFocus() return FOCUS end
    -- Two chat windows show system messages; each asks every filter, as the game does. Returns how many showed it.
    LINE = 0
    function systemLine(text)
      LINE = LINE + 1
      local shown = 0
      for _, window in ipairs({ "ChatFrame1", "ChatFrame3" }) do
        local hidden = false
        for _, fn in ipairs(FILTERS) do
          if fn(window, "CHAT_MSG_SYSTEM", text, "", "", "", "", "", 0, 0, "", 0, LINE, "") then hidden = true break end
        end
        if not hidden then shown = shown + 1 end
      end
      return shown
    end
    function advance(seconds)
      local stop = NOW + seconds
      while NOW < stop - 1e-9 do
        NOW = NOW + 0.5
        local due, keep = {}, {}
        for _, t in ipairs(TIMERS) do if t.at <= NOW + 1e-9 then due[#due + 1] = t else keep[#keep + 1] = t end end
        TIMERS = keep
        for _, t in ipairs(due) do t.fn() end
      end
    end
    function whispersTo(name) local n = 0; for _, m in ipairs(SENT) do if m.channel == "WHISPER" and m.target == name then n = n + 1 end end return n end
  `);
  s.load("Util.lua");
  // The game's system lines reach the shared frame too (guild offline / online lines).
  s.run(String.raw`
    function presence(text) fire_event("CHAT_MSG_SYSTEM", text) end
  `);
  s.run(`NS.logDiagnostic = function(kind, detail) DIAG[#DIAG + 1] = kind .. "|" .. detail end
    NS.comm.onNotFound(function(who) HEARD[#HEARD + 1] = who end)`);
  return s;
}

const line = (name: string) => `No player named '${name}' is currently playing.`;

describe("whispers to a player who logged off", () => {
  it("hides the game's line in every window for a name Guilded whispered, once per line for listeners", () => {
    const s = boot();
    s.run(`NS.comm.send("GuildedLedger", "SUM|1|3|42", "WHISPER", "Nyankhat Faele")`);
    expect(s.run(`return whispersTo("Nyankhat Faele")`)).toBe("1");
    expect(s.run(`return systemLine("${line("Nyankhat Faele")}")`)).toBe("0");
    expect(s.run("return #HEARD")).toBe("1");
    expect(s.run("return DIAG[1]")).toContain("Nyankhat Faele is not online");
    expect(s.run("return DIAG[1]")).toContain("GuildedLedger");
    // One filter only, even when a second Guilded addon loads the same Util.lua.
    s.load("Util.lua");
    expect(s.run("return #FILTERS")).toBe("1");
  });

  it("matches a realm-suffixed target and any letter case", () => {
    const s = boot();
    s.run(`NS.comm.send("GuildedDgn", "SUMZ|x", "WHISPER", "Nyankhat Faele-Forever")`);
    expect(s.run(`return systemLine("${line("nyankhat faele")}")`)).toBe("0");
  });

  it("leaves the line alone for a name Guilded did not whisper, or whispered long ago", () => {
    const s = boot();
    expect(s.run(`return systemLine("${line("Zed")}")`)).toBe("2");
    s.run(`NS.comm.send("GuildedLedger", "SUM|1|3|42", "WHISPER", "Aye")`);
    s.run("advance(30)");
    expect(s.run(`return systemLine("${line("Aye")}")`)).toBe("2");
    expect(s.run("return #HEARD")).toBe("0");
    // Other system lines pass.
    expect(s.run(`return systemLine("Aye has come online.")`)).toBe("2");
  });

  it("does not whisper a name the game called offline for five minutes, or until it is heard again", () => {
    const s = boot();
    s.run(`NS.comm.send("GuildedLedger", "SUM|1|3|42", "WHISPER", "Bee")`);
    s.run(`systemLine("${line("Bee")}")`);
    expect(s.run(`return tostring(NS.comm.send("GuildedLedger", "SUM|1|3|43", "WHISPER", "Bee"))`)).toBe("false");
    expect(s.run(`return whispersTo("Bee")`)).toBe("1");
    // Guild channel messages are not affected.
    expect(s.run(`return tostring(NS.comm.send("GuildedLedger", "SUM|1|3|43", "GUILD"))`)).toBe("true");
    // Heard again: online, whispers go out.
    s.run(`NS.util.rememberAddress("Bee")`);
    expect(s.run(`return tostring(NS.comm.send("GuildedLedger", "SUM|1|3|44", "WHISPER", "Bee"))`)).toBe("true");
    s.run("advance(5)");
    expect(s.run(`return whispersTo("Bee")`)).toBe("2");
    // Offline again; after five minutes one more try is allowed.
    s.run(`systemLine("${line("Bee")}")`);
    expect(s.run(`return tostring(NS.comm.send("GuildedLedger", "x", "WHISPER", "Bee"))`)).toBe("false");
    s.run("advance(301)");
    expect(s.run(`return tostring(NS.comm.send("GuildedLedger", "x", "WHISPER", "Bee"))`)).toBe("true");
  });

  // Owner's in-game test, 13 December 2026: four "No player named 'Akyza Lilou'" lines right after she logged off, while the
  // diagnostics showed Guilded's own whispers being hidden. Whispers that addon code sends outside comm.send count too.
  it("hides the answer to another addon's whisper (addon message or chat line), once per line", () => {
    const s = boot();
    s.run(`C_ChatInfo.SendAddonMessage("OtherAddon", "hello", "WHISPER", "Akyza Lilou")`);
    expect(s.run(`return systemLine("${line("Akyza Lilou")}")`)).toBe("0");
    expect(s.run("return DIAG[1]")).toContain("Akyza Lilou is not online");
    expect(s.run("return DIAG[1]")).toContain("another addon");
    // Three more whispers and three more answers: all hidden.
    for (let i = 0; i < 3; i++) {
      s.run(`C_ChatInfo.SendAddonMessage("OtherAddon", "hello", "WHISPER", "Akyza Lilou-Forever")`);
      expect(s.run(`return systemLine("${line("Akyza Lilou")}")`)).toBe("0");
    }
    // A chat whisper sent by addon code (no edit box has the keyboard).
    s.run(`C_ChatInfo.SendChatMessage("inv", "WHISPER", nil, "Raider Two")`);
    expect(s.run(`return systemLine("${line("Raider Two")}")`)).toBe("0");
    // Guild and party messages are not whispers.
    s.run(`C_ChatInfo.SendAddonMessage("OtherAddon", "hello", "GUILD")`);
    expect(s.run(`return systemLine("${line("Nobody Here")}")`)).toBe("2");
  });

  it("keeps the line when the player typed the whisper", () => {
    const s = boot();
    s.run(`FOCUS = {}; C_ChatInfo.SendChatMessage("hi", "WHISPER", nil, "Akyza Lilou"); FOCUS = nil`);
    expect(s.run(`return systemLine("${line("Akyza Lilou")}")`)).toBe("2");
    expect(s.run("return #HEARD")).toBe("0");
  });

  it("hooks once when a second Guilded addon loads the same Util.lua, and Guilded's own whispers keep their prefix", () => {
    const s = boot();
    s.load("Util.lua");
    s.run(`NS.comm.send("GuildedLedger", "SUM|1|3|42", "WHISPER", "Nyankhat Faele")`);
    expect(s.run(`return systemLine("${line("Nyankhat Faele")}")`)).toBe("0");
    expect(s.run("return DIAG[1]")).toContain("GuildedLedger");
  });

  // Owner's screenshots, 15 December 2026: "Shawir Forever went offline", then four "No player named 'Shawir Forever'" lines
  // and nothing about them in /guilded diag.
  it("drops queued and new whispers to a guildmate the game says went offline", () => {
    const s = boot();
    // A back-off is running: the whisper waits in the queue.
    s.run(`GuildedCommBudget.backoffUntil = NOW + 3`);
    expect(s.run(`return tostring(NS.comm.send("GuildedCry", "R|x", "WHISPER", "Shawir Forever"))`)).toBe("true");
    expect(s.run(`return whispersTo("Shawir Forever")`)).toBe("0");
    s.run(`presence("Shawir Forever has gone offline.")`);
    s.run("advance(10)");
    expect(s.run(`return whispersTo("Shawir Forever")`)).toBe("0");
    expect(s.run(`return NS.comm.status("GuildedCry").dropped`)).toBe("1");
    expect(s.run(`return NS.comm.pending("GuildedCry")`)).toBe("0");
    expect(s.run("return DIAG[#DIAG]")).toContain("Shawir Forever is offline");
    // New whispers and whisper lines are refused too.
    expect(s.run(`return tostring(NS.comm.send("GuildedRcp", "x", "WHISPER", "Shawir Forever"))`)).toBe("false");
    expect(s.run(`return tostring(NS.comm.chat("hi", "WHISPER", "Shawir Forever"))`)).toBe("false");
    // Other players are not touched.
    expect(s.run(`return tostring(NS.comm.send("GuildedRcp", "x", "WHISPER", "Shawir Qc"))`)).toBe("true");
    // Back online: whispers go out again.
    s.run(`presence("|Hplayer:Shawir Forever|h[Shawir Forever]|h has come online.")`);
    expect(s.run(`return tostring(NS.comm.send("GuildedRcp", "x", "WHISPER", "Shawir Forever"))`)).toBe("true");
  });

  it("calls onAbandon when a waiting whisper is dropped because its player logged off", () => {
    const s = boot();
    s.run(`GuildedCommBudget.backoffUntil = NOW + 3; ABANDONED = 0
      NS.comm.send("GuildedCry", "R|x", "WHISPER", "Shawir Forever", nil, "interactive", function() ABANDONED = ABANDONED + 1 end)`);
    s.run(`presence("Shawir Forever has gone offline.")`);
    s.run("advance(10)");
    expect(s.run("return ABANDONED")).toBe("1");
  });

  it("hides a 'No player named' line about a guildmate who just went offline, even when the whisper was not seen", () => {
    const s = boot();
    s.run(`presence("Shawir Forever has gone offline.")`);
    for (let i = 0; i < 4; i++) expect(s.run(`return systemLine("${line("Shawir Forever")}")`)).toBe("0");
    expect(s.run("return #DIAG")).toBe("1");
    expect(s.run("return DIAG[1]")).toContain("Shawir Forever is not online");
    // Five minutes later the game's line shows again.
    s.run("advance(301)");
    expect(s.run(`return systemLine("${line("Shawir Forever")}")`)).toBe("2");
  });

  it("still shows the line when the player typed a whisper to someone who went offline", () => {
    const s = boot();
    s.run(`presence("Shawir Forever has gone offline.")`);
    s.run(`FOCUS = {}; C_ChatInfo.SendChatMessage("tu es la?", "WHISPER", nil, "Shawir Forever"); FOCUS = nil`);
    expect(s.run(`return systemLine("${line("Shawir Forever")}")`)).toBe("2");
  });

  it("matches a whisper sent to the game's First-Last form", () => {
    const s = boot();
    s.run(`C_ChatInfo.SendAddonMessage("OtherAddon", "hello", "WHISPER", "Shawir-Forever")`);
    expect(s.run(`return systemLine("${line("Shawir Forever")}")`)).toBe("0");
    expect(s.run(`return tostring(NS.comm.knownOffline("Shawir-Forever"))`)).toBe("true");
  });

  it("never whispers a first name shared by several characters, and uses the one full name when there is one", () => {
    const s = boot();
    s.run(`DB = { roster = { ["Shawir Qc"] = {}, ["Shawir Forever"] = {}, ["Nyankhat Faele"] = {} } }
      NS.getDb = function() return DB end
      NS.util.resetFullNames()`);
    expect(s.run(`return tostring(NS.comm.send("GuildedCry", "x", "WHISPER", "Shawir"))`)).toBe("false");
    expect(s.run(`return whispersTo("Shawir")`)).toBe("0");
    expect(s.run("return DIAG[#DIAG]")).toContain("shared by 2 characters");
    expect(s.run(`return tostring(NS.comm.send("GuildedCry", "x", "WHISPER", "Nyankhat"))`)).toBe("true");
    s.run("advance(5)");
    expect(s.run(`return whispersTo("Nyankhat Faele")`)).toBe("1");
    expect(s.run(`return whispersTo("Nyankhat")`)).toBe("0");
  });
});
