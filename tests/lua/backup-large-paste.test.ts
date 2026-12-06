import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// 6 Dec 2026, seen in game: a 1.6 MB /guilded backup code pasted into /guilded restore froze WoW Forever until the client
// was killed, and a second test showed the game hangs while it takes in the paste, before addon code runs. So no code
// longer than a safe paste is handed out (the companion's Backups take bigger guilds), and a code is read in a coroutine
// that gives each frame back to the game after a few milliseconds.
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
    expect(Number(s.run(`NS.backup.pasteLimit = 4000000; CODE = NS.backup.build(); return #CODE`))).toBeGreaterThan(200000);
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
    s.run(`NS.backup.pasteLimit = 4000000; CODE = NS.backup.build()
      local sum, body = CODE:match("^QGBKP1:(%x+):(.+)$")
      local payload = NS.backup.b64decode(body):sub(1, -3)
      local h = 5381; for i = 1, #payload do h = (h * 33 + payload:byte(i)) % 4294967296 end
      local hex = ""; for _ = 1, 8 do local d = h % 16; hex = ("0123456789abcdef"):sub(d + 1, d + 1) .. hex; h = math.floor(h / 16) end
      BAD = "QGBKP1:" .. hex .. ":" .. NS.backup.b64encode(payload)`);
    s.run(`NS.backup.runAsync(function() return NS.backup.inspect(BAD) end, function(info, err) RESULT = { info = info, err = err } end); RUN_TIMERS()`);
    expect(s.run(`return tostring(RESULT.info) .. "|" .. RESULT.err`)).toMatch(/^nil\|The backup could not be read: /);
    expect(s.run(`return tostring(NS.backup.busy)`)).toBe("false");
  }, 60000);

  it("never hands out a code too long to paste back, and points to the companion instead", () => {
    const s = withBackup();
    s.run(`NS.backup.pasteLimit = 4000000; CODE = NS.backup.build(); NS.backup.pasteLimit = 100000`);
    expect(s.run(`local code, err = NS.backup.build(); return tostring(code) .. "|" .. err`))
      .toMatch(/^nil\|This guild's backup code would be \d+ characters, too long to paste back into the game .*Backups of your addon data/);
    // A long code that reached the box anyway is refused before it is read.
    expect(s.run(`local info, err = NS.backup.inspect(CODE); return tostring(info) .. "|" .. err`)).toContain("use the companion's Backups");
    // The restore box holds 1 byte; the paste is collected from OnChar in one frame and joined on the next.
    s.run(`NS.commandHandlers["restore"]({})
      for _, f in ipairs(FRAMES) do if f.scripts.OnChar then BOX = f end end
      BOX.SetMaxBytes = function(self, n) self.maxBytes = n end
      BOX.SetText = function(self, t) self.text = t end
      BOX.GetText = function(self) return self.text end
      NS.commandHandlers["restore"]({})`);
    expect(s.run(`return tostring(BOX.maxBytes)`)).toBe("1");
    s.run(`NS.backup.pasteLimit = 4000000; SMALL = CODE:sub(1, 3000)
      for i = 1, #SMALL do BOX.scripts.OnChar(BOX, SMALL:sub(i, i)) end
      BOX.scripts.OnUpdate(BOX)`);
    expect(s.run(`return tostring(BOX.scripts.OnUpdate) .. ":" .. tostring(BOX.text)`)).toBe("nil:");
    // An over-long paste keeps only limit + 1 characters, and that code is refused before it is read.
    s.run(`NS.backup.pasteLimit = 100; for i = 1, 500 do BOX.scripts.OnChar(BOX, "A") end; BOX.scripts.OnUpdate(BOX)`);
    expect(s.run(`return tostring(BOX.scripts.OnUpdate)`)).toBe("nil");
  }, 60000);
});
