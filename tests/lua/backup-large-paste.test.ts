import { afterEach, describe, expect, it } from "vitest";
import { addonSource, newLuaSession, type LuaSession } from "./harness.js";

// 6 Dec 2026, seen in game: a 1.6 MB /guilded backup code pasted into /guilded restore froze WoW Forever until the client
// was killed. The restore box now holds only a few bytes (the paste is collected from OnChar), and the code is read in a
// coroutine that gives each frame back to the game after a few milliseconds.
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

function withBackup(): LuaSession {
  session = newLuaSession();
  session.run(String.raw`
    DB = { version = 4, guildKey = "Alpha-Realm", settings = { officers = { Kev = true } }, roster = {}, raids = {} }
    -- A few hundred KB of saved data (the officer's file on 6 December gave 1.6 MB; the test harness is much slower than the game).
    for i = 1, 1500 do DB.roster["Member" .. i] = { firstSeen = "2026-11-0" .. (i % 9 + 1), note = string.rep("x", 120), rank = i % 7 } end
    NS = {
      now = function() return "2026-12-06T12:00:00Z" end, playerName = function() return "Kev" end,
      getDb = function() return DB end, ensureDb = function() end,
      message = function(text) CHAT_LOG = CHAT_LOG or {}; CHAT_LOG[#CHAT_LOG + 1] = text end,
      commandHandlers = {}, commandHelp = {}
    }
    TIMERS = {}
    C_Timer = { After = function(_, fn) TIMERS[#TIMERS + 1] = fn end }
    function RUN_TIMERS() local n = 0; while TIMERS[1] do local list = TIMERS; TIMERS = {}; for _, fn in ipairs(list) do n = n + 1; fn() end end; return n end
    -- Each read of the clock moves 5 ms on, so every slice of work is "over budget" quickly.
    PROFILE = 0
    function debugprofilestop() PROFILE = PROFILE + 5; return PROFILE end
  `);
  session.load("Modules/Backup.lua");
  return session;
}

describe("restore of a large backup code", () => {
  it("reads the code over many frames and gives the same answer as a straight read", () => {
    const s = withBackup();
    expect(Number(s.run(`CODE = NS.backup.build(); return #CODE`))).toBeGreaterThan(200000);
    s.run(`RESULT = nil; STARTED = NS.backup.runAsync(function() return NS.backup.inspect(CODE) end, function(info, err) RESULT = { info = info, err = err } end)`);
    // Nothing is decided inside the click: the work waits for the next frames.
    expect(s.run(`return tostring(STARTED) .. ":" .. tostring(RESULT) .. ":" .. tostring(NS.backup.busy)`)).toBe("true:nil:true");
    // A second Restore click while it reads starts nothing.
    expect(s.run(`return tostring(NS.backup.runAsync(function() end, function() end))`)).toBe("false");
    const frames = Number(s.run(`return RUN_TIMERS()`));
    expect(frames).toBeGreaterThan(10);
    expect(s.run(`return tostring(RESULT.err) .. ":" .. RESULT.info.members .. ":" .. tostring(NS.backup.busy)`)).toBe("nil:1500:false");
    // Restore uses what was already read, and the data is the backup's.
    s.run(`DB.roster = {}; NS.backup.restore(CODE, RESULT.info)`);
    expect(s.run(`return DB.roster.Member42.note == string.rep("x", 120) and "ok" or "missing"`)).toBe("ok");
  }, 60000);

  it("a damaged code ends the read with a message instead of an error", () => {
    const s = withBackup();
    s.run(`CODE = NS.backup.build()
      local sum, body = CODE:match("^QGBKP1:(%x+):(.+)$")
      local payload = NS.backup.b64decode(body):sub(1, -3)
      local h = 5381; for i = 1, #payload do h = (h * 33 + payload:byte(i)) % 4294967296 end
      local hex = ""; for _ = 1, 8 do local d = h % 16; hex = ("0123456789abcdef"):sub(d + 1, d + 1) .. hex; h = math.floor(h / 16) end
      BAD = "QGBKP1:" .. hex .. ":" .. NS.backup.b64encode(payload)`);
    s.run(`NS.backup.runAsync(function() return NS.backup.inspect(BAD) end, function(info, err) RESULT = { info = info, err = err } end); RUN_TIMERS()`);
    expect(s.run(`return tostring(RESULT.info) .. "|" .. RESULT.err`)).toMatch(/^nil\|The backup could not be read: /);
    expect(s.run(`return tostring(NS.backup.busy)`)).toBe("false");
  }, 60000);

  it("the restore box keeps only a few bytes and collects the paste from OnChar", () => {
    const s = withBackup();
    s.run(`CODE = NS.backup.build(); DB.roster = {}; NS.commandHandlers["restore"]({})`);
    // The harness frame does not keep text or byte limits: give the box (the frame with OnChar) real ones.
    s.run(`for _, f in ipairs(FRAMES) do if f.scripts.OnChar then BOX = f end end
      BOX.SetMaxBytes = function(self, n) self.maxBytes = n end
      BOX.SetText = function(self, t) self.text = t end
      BOX.GetText = function(self) return self.text end
      NS.commandHandlers["restore"]({})`);
    expect(s.run(`return tostring(BOX.maxBytes)`)).toBe("64");
    // A paste: every character arrives in the same frame (same GetTime()).
    s.run(`for i = 1, #CODE, 4096 do local part = CODE:sub(i, i + 4095); for j = 1, #part do BOX.scripts.OnChar(BOX, part:sub(j, j)) end end
      BOX.scripts.OnUpdate(BOX)`);
    expect(s.run(`return tostring(BOX.text) .. ":" .. tostring(BOX.scripts.OnUpdate)`)).toBe(":nil");
    // The Restore click reads what was collected, not the (nearly empty) box.
    expect(addonSource("Modules/Backup.lua")).toContain("frame.pasted or frame.box:GetText()");
  }, 60000);
});
