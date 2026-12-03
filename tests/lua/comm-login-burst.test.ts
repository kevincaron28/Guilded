import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// Owner report, 28 November 2026: ten or more "The number of messages that can be sent is limited" lines in
// one burst, although every send goes through the shared budget in Util.lua. Here a pretend server refuses
// what it cannot take and answers a moment later, one chat line per refused message, as the game does.
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

const PREFIXES = ["Guilded", "GuildedSync", "GuildedLedger", "GuildedRly", "GuildedCatch", "GuildedOrd", "GuildedDgn",
  "GuildedSeason", "GuildedBridge", "GuildedRcp", "GuildedMile", "GuildedMap", "GuildedLayer", "GuildedHist", "GuildedRes"];

// `server` messages at once, then `perSecond`: what the pretend server accepts from this player.
function boot(server: number, perSecond: number): LuaSession {
  const s = newLuaSession();
  session = s;
  s.run(String.raw`
    GuildedCommBudget = nil
    NS = {}; NOW = 100; TIMERS = {}; SENT = {}; REFUSED = 0; SHOWN = {}; FILTERS = {}; DIAG = {}
    function GetTime() return NOW end
    C_Timer = { After = function(delay, fn) TIMERS[#TIMERS + 1] = { at = NOW + delay, fn = fn } end }
    ERR_CHAT_THROTTLED = "The number of messages that can be sent is limited, please wait to send another message."
    function ChatFrame_AddMessageEventFilter(event, fn) if event == "CHAT_MSG_SYSTEM" then FILTERS[#FILTERS + 1] = fn end end
    function hooksecurefunc(owner, name, hook)
      local original = owner[name]
      owner[name] = function(...) local result = original(...); hook(...); return result end
    end
    local room, at = ${server}, NOW
    local LINE = 0
    -- Two chat windows show system messages; each asks every filter, as the game does.
    local function systemLine(text)
      LINE = LINE + 1
      fire_event("CHAT_MSG_SYSTEM", text)
      for _, window in ipairs({ "ChatFrame1", "ChatFrame3" }) do
        local hidden = false
        for _, fn in ipairs(FILTERS) do
          if fn(window, "CHAT_MSG_SYSTEM", text, "", "", "", "", "", 0, 0, "", 0, LINE, "") then hidden = true break end
        end
        if not hidden then SHOWN[#SHOWN + 1] = { window = window, line = LINE, at = NOW } end
      end
    end
    C_ChatInfo = {
      RegisterAddonMessagePrefix = function() return true end,
      SendAddonMessage = function(prefix, text)
        room = math.min(${server}, room + (NOW - at) * ${perSecond}); at = NOW
        if room >= 1 then room = room - 1; SENT[#SENT + 1] = { prefix = prefix, at = NOW }
        else
          REFUSED = REFUSED + 1
          TIMERS[#TIMERS + 1] = { at = NOW + 0.5, fn = function() systemLine(ERR_CHAT_THROTTLED) end }
        end
        return 0 -- the call itself reports success: only the later chat line says it was refused
      end
    }
    function advance(seconds)
      local stop = NOW + seconds
      while NOW < stop - 1e-9 do
        NOW = NOW + 0.1
        local due, keep = {}, {}
        for _, t in ipairs(TIMERS) do if t.at <= NOW + 1e-9 then due[#due + 1] = t else keep[#keep + 1] = t end end
        TIMERS = keep
        for _, t in ipairs(due) do t.fn() end
      end
    end
    function sentIn(from, to) local n = 0; for _, m in ipairs(SENT) do if m.at >= from - 1e-9 and m.at < to - 1e-9 then n = n + 1 end end return n end
    function shownIn(window) local n = 0; for _, l in ipairs(SHOWN) do if l.window == window then n = n + 1 end end return n end
  `);
  s.load("Util.lua");
  s.run(`NS.logDiagnostic = function(kind, detail) DIAG[#DIAG + 1] = kind .. "|" .. detail end`);
  return s;
}

// Every module wanting to send at once, as when the player logs in or a wave of guildmates comes online.
const burst = (s: LuaSession, each: number) => s.run(`
  for _, p in ipairs({ ${PREFIXES.map((p) => `"${p}"`).join(",")} }) do
    for i = 1, ${each} do NS.comm.send(p, "m" .. i .. string.rep("x", 200), "GUILD") end
  end`);

describe("a login burst against a server that limits sending", () => {
  it("starts calm after a login and stays under the budget, so the server refuses nothing", () => {
    // Takes ten at once, then two and a half a second: the old budget (8, then 4 a second) overran it.
    const s = boot(10, 2.5);
    s.run(`fire_event("PLAYER_ENTERING_WORLD", true, false)`);
    burst(s, 20);
    s.run("advance(120)");
    expect(s.run("return REFUSED")).toBe("0");
    expect(s.run("return #SHOWN")).toBe("0");
    // Calm: three at once, then one a second for 30 seconds.
    expect(Number(s.run("return sentIn(100, 101)"))).toBeLessThanOrEqual(4);
    expect(Number(s.run("return sentIn(100, 130)"))).toBeLessThanOrEqual(3 + 30);
    // Afterwards never more than 8 at once plus 2 a second, in any window.
    for (let from = 130; from < 215; from += 5) {
      expect(Number(s.run(`return sentIn(${from}, ${from + 10})`))).toBeLessThanOrEqual(8 + 2 * 10);
    }
    expect(Number(s.run("return #SENT"))).toBeGreaterThan(150); // the queues keep moving
  });

  it("the calm start is for a login or reload, not for walking through a portal", () => {
    const s = boot(100, 100);
    s.run(`fire_event("PLAYER_ENTERING_WORLD", false, false)`);
    burst(s, 20);
    expect(s.run("return #SENT")).toBe("6"); // the normal budget: eight at once, the last two only for urgent messages and receipts
    s.run("advance(10)");
    expect(Number(s.run("return #SENT"))).toBeGreaterThan(18);
    s.run(`fire_event("PLAYER_ENTERING_WORLD", false, true)`); // a reload
    const before = Number(s.run("return #SENT"));
    s.run("advance(10)");
    expect(Number(s.run("return #SENT")) - before).toBeLessThanOrEqual(3 + 10);
  });

  it("shows one line per back-off window in each chat window, however many sends were refused", () => {
    const s = boot(0, 0); // a server that takes nothing: everything on its way is refused
    burst(s, 5);
    s.run("advance(1.5)");
    expect(Number(s.run("return REFUSED"))).toBeGreaterThan(1);
    expect(s.run("return shownIn('ChatFrame1')")).toBe("1");
    expect(s.run("return shownIn('ChatFrame3')")).toBe("1");
    // Ten minutes of refusals: one line per back-off, and the back-offs grow, so very few lines.
    s.run("advance(600)");
    const lines = Number(s.run("return shownIn('ChatFrame1')"));
    expect(lines).toBeLessThanOrEqual(Number(s.run("return NS.comm.budget().throttles")));
    expect(lines).toBeLessThan(Number(s.run("return REFUSED")));
    expect(s.run("return shownIn('ChatFrame3')")).toBe(String(lines));
  });

  it("never hides the player's own refused message while Guilded is quiet, nor any other system line", () => {
    const s = boot(100, 100);
    s.run(`NS.comm.send("GuildedSync", "x", "GUILD"); advance(10)`);
    const ask = (text: string, line: number) => s.run(`return tostring(FILTERS[1]("ChatFrame1", "CHAT_MSG_SYSTEM", ${text}, "", "", "", "", "", 0, 0, "", 0, ${line}, ""))`);
    expect(ask("ERR_CHAT_THROTTLED", 1)).toBe("false");
    expect(ask("ERR_CHAT_THROTTLED", 2)).toBe("false");
    s.run(`NS.comm.send("GuildedSync", "y", "GUILD")`);
    expect(ask(`"Walter has come online."`, 3)).toBe("false");
  });

  it("without line numbers, still one line per chat window per back-off", () => {
    const s = boot(100, 100);
    s.run(`NS.comm.send("GuildedSync", "x", "GUILD")`);
    const ask = (window: string) => s.run(`return tostring(NS.comm.hideThrottleLine("${window}", ERR_CHAT_THROTTLED, nil))`);
    expect([ask("A"), ask("B"), ask("A"), ask("B")]).toEqual(["false", "false", "true", "true"]);
  });

  it("registers one filter when Guilded and Guilded Dungeons are both loaded", () => {
    const s = boot(100, 100);
    s.run("NS2 = {}");
    s.load("Util.lua", "NS2");
    expect(s.run("return #FILTERS")).toBe("1");
  });

  it("records in the diagnostics what was sent just before the refusal, ours and other addons'", () => {
    const s = boot(100, 100);
    s.run(`for i = 1, 2 do NS.comm.send("GuildedSync", "x" .. i, "GUILD") end; NS.comm.send("GuildedDgn", "y", "GUILD")`);
    s.run(`for i = 1, 7 do C_ChatInfo.SendAddonMessage("OtherAddon", "z", "GUILD") end`);
    s.run(`fire_event("CHAT_MSG_SYSTEM", ERR_CHAT_THROTTLED)`);
    expect(s.run("return DIAG[#DIAG]")).toContain("(last 10 s: Guilded 3 (GuildedSync 2, GuildedDgn 1); other addons 7)");
  });
});
