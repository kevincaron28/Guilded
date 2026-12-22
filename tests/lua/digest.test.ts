import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

function withDigest(): LuaSession {
  session = newLuaSession();
  session.run(`
    DB = {
      roster = { Amy = { firstSeen = "2026-09-25T10:00:00Z" }, Old = { firstSeen = "2026-09-01T10:00:00Z" } },
      epgp = { Bob = { ledger = { { at = "2026-09-25T12:00:00Z" }, { at = "2026-09-20T12:00:00Z" } } } },
      raids = { r1 = { endedAt = "2026-09-25T22:00:00Z" }, r2 = { endedAt = "2026-09-10T22:00:00Z" } },
      loot = { { at = "2026-09-25T21:00:00Z" }, { at = "2026-09-25T21:30:00Z" } }
    }
    NS = {
      now = function() return "2026-09-26T09:00:00Z" end,
      message = function(text) CHAT_LOG = CHAT_LOG or {}; CHAT_LOG[#CHAT_LOG + 1] = text end,
      getDb = function() return DB end,
      commandHandlers = {}, commandHelp = {}
    }
  `);
  session.load("Modules/Digest.lua");
  return session;
}

describe("Digest.lua", () => {
  it("summarises only what is newer than the last login", () => {
    const s = withDigest();
    s.run(`DB.digest = { lastSeen = "2026-09-24T00:00:00Z", enabled = true }; NS.commandHandlers["digest"]({})`);
    const text = s.chat().join(String.fromCharCode(10));
    expect(text).toContain("1 new guild member(s) seen");
    expect(text).toContain("1 EPGP change(s)");
    expect(text).toContain("1 raid(s) finished");
    expect(text).toContain("2 item(s) looted");
  });

  it("says nothing changed, and starts the clock silently on the first login", () => {
    const s = withDigest();
    s.run(`DB.digest = { lastSeen = "2026-09-26T08:00:00Z", enabled = true }; NS.commandHandlers["digest"]({})`);
    // The time is the player's own, not raw UTC (the hour depends on this PC's zone).
    expect(s.chat().join("\n")).toMatch(/Nothing new since \d\d\/\d\d \d\d:\d\d\./);
    s.run(`DB.digest = nil; fire_event("PLAYER_LOGIN")`);
    expect(s.run(`return DB.digest.lastSeen`)).toBe("2026-09-26T09:00:00Z");
    expect(s.chat().join("\n")).not.toContain("Since your last login");
  });

  // Fresh-install test (22 December 2026): the first roster scan comes after the clock starts, so a clean install
  // used to report the whole guild ("497 new guild member(s) seen") in its very first session.
  it("prints no digest in the first session, even when the roster fills in after login", () => {
    const s = withDigest();
    s.run(`
      DB.digest = nil; DB.roster = {}; NS.infoMessage = NS.message
      C_Timer = { After = function(_, fn) PENDING = PENDING or {}; PENDING[#PENDING + 1] = fn end }
      fire_event("PLAYER_LOGIN")
      for i = 1, 3 do DB.roster["New" .. i] = { firstSeen = "2026-09-26T09:00:05Z" } end
      for _, fn in ipairs(PENDING or {}) do fn() end
    `);
    expect(s.chat().join("\n")).not.toContain("new guild member");
    // The next login still reports members who really joined after this session.
    s.run(`
      NS.now = function() return "2026-09-26T11:00:00Z" end
      fire_event("PLAYER_LOGOUT"); DB.roster.Later = { firstSeen = "2026-09-27T10:00:00Z" }
      PENDING = {}; fire_event("PLAYER_LOGIN"); for _, fn in ipairs(PENDING) do fn() end
    `);
    expect(s.chat().join("\n")).toContain("1 new guild member(s) seen");
  });

  it("records the logout time so the next login covers the gap", () => {
    const s = withDigest();
    s.run(`DB.digest = { lastSeen = "2026-09-24T00:00:00Z", enabled = true }; fire_event("PLAYER_LOGOUT")`);
    expect(s.run(`return DB.digest.lastSeen`)).toBe("2026-09-26T09:00:00Z");
  });

  it("speaks the player's language and shows their own time, not raw UTC", () => {
    const s = withDigest();
    s.run(`
      local fr = { ["%d new guild member(s) seen"] = "%d nouveau(x) membre(s) vu(s)", ["Since your last login (%s): %s."] = "Depuis ta derniere connexion (%s) : %s." }
      NS.L = function(text) return fr[text] or text end
      NS.util = { whenText = function() return "hier 18:03" end }
      DB.digest = { lastSeen = "2026-09-24T00:00:00Z", enabled = true }
      NS.commandHandlers["digest"]({})
    `);
    const text = s.chat().join(String.fromCharCode(10));
    expect(text).toContain("Depuis ta derniere connexion (hier 18:03) : 1 nouveau(x) membre(s) vu(s)");
    expect(text).not.toContain("2026-09-24T00:00:00Z");
  });
});
