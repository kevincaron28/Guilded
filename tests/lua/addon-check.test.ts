import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

const NOW = 1_800_000_000;

// The module behind the real Sync.lua, in a guild of five: Amy, Bob and Cy online, Dee offline, and me (Kev).
function withCheck(version = "10.4.0"): LuaSession {
  session = newLuaSession();
  session.run(`
    NOW, CLOCK, LATER, OUT = ${NOW}, 1000, {}, {}
    function GetServerTime() return NOW end
    function GetTime() return CLOCK end
    C_Timer = { After = function(seconds, fn) LATER[#LATER + 1] = fn end }
    function RUN_LATER() local list = LATER; LATER = {}; for _, fn in ipairs(list) do fn() end end
    GetAddOnMetadata = function() return "${version}" end
    GUILD = { { "Kev-Realm", true }, { "Amy-Realm", true }, { "Bob-Realm", true }, { "Cy-Realm", true }, { "Dee-Realm", false } }
    function GetNumGuildMembers() return #GUILD end
    function GetGuildRosterInfo(i) local g = GUILD[i]; return g[1], "Member", 3, 60, "Mage", "", "", "", g[2], 0, "MAGE" end
    DB = {}
    MEMBERS = { Kev = true, Amy = true, Bob = true, Cy = true, Dee = true }
    OFFICER = true
    OFFICERS = { Amy = true }
    NS = {
      isSecret = function() return false end,
      normalizeName = function(n) return (string.gsub(string.match(n, "^([^%-]+)") or n, "^%l", string.upper)) end,
      displayName = function(n) return n end,
      playerName = function() return "Kev" end,
      isOfficer = function() return OFFICER end, isOfficerName = function(n) return OFFICERS[n] == true end,
      isGuildMember = function(n) return MEMBERS[n] == true end,
      getDb = function() return DB end, message = function() end, helloMessage = function() end,
      commandHandlers = {}, commandHelp = {}
    }
  `);
  session.load("Modules/Sync.lua");
  session.load("Modules/AddonCheck.lua");
  session.run(`
    local real = NS.comm.send
    NS.comm.send = function(prefix, text, channel, target) OUT[#OUT + 1] = text .. " > " .. channel .. (target and (" " .. target) or "") end
    fire_event("PLAYER_ENTERING_WORLD")
    function SAY(who, text, channel) fire_event("CHAT_MSG_ADDON", "GuildedSync", text, channel or "GUILD", who .. "-Realm") end
    function LIST() local out = {}; for _, r in ipairs(NS.addonCheck.model().rows) do out[#out + 1] = r.name .. " " .. (r.version or "?") .. " " .. r.state end; return table.concat(out, "; ") end
  `);
  return session;
}

describe("the officer page Versions", () => {
  it("lists old versions first, then the current ones, then online guildmates nobody heard", () => {
    const s = withCheck();
    s.run(`SAY("Amy", "VERSION|10.4.0"); SAY("Bob", "VERSION|10.10.0-beta1"); SAY("Dee", "VERSION|9.9.0")`);
    // Bob alone runs something newer than mine: he is current, and his number does not make the others old.
    expect(s.run(`return LIST()`)).toBe("Dee 9.9.0 old; Amy 10.4.0 current; Kev 10.4.0 current; Bob 10.10.0-beta1 current; Cy ? unheard");
    expect(s.run(`return NS.addonCheck.model().newest`)).toBe("10.4.0");
    expect(s.run(`return NS.addonCheck.oldText()`)).toBe("Dee 9.9.0");
  });

  it("takes a version two members run as the newest, so an officer who is behind sees it", () => {
    const s = withCheck("10.3.0");
    s.run(`SAY("Amy", "VERSION|10.4.0"); SAY("Bob", "VERSION|10.4.0")`);
    expect(s.run(`return NS.addonCheck.model().newest`)).toBe("10.4.0");
    expect(s.run(`return LIST()`)).toBe("Kev 10.3.0 old; Amy 10.4.0 current; Bob 10.4.0 current; Cy ? unheard");
  });

  it("keeps what it heard for 60 days and drops a player who left the guild", () => {
    const s = withCheck();
    s.run(`SAY("Dee", "VERSION|10.3.0"); SAY("Amy", "VERSION|10.3.0"); NOW = NOW + 30 * 86400`);
    expect(s.run(`return LIST()`)).toContain("Dee 10.3.0 old");
    s.run(`MEMBERS.Dee = nil; table.remove(GUILD); CLOCK = CLOCK + 60`);
    expect(s.run(`return LIST()`)).not.toContain("Dee");
    s.run(`NOW = NOW + 31 * 86400; SAY("Bob", "VERSION|10.4.0")`);
    expect(s.run(`return tostring(DB.addonVersions.Amy)`)).toBe("nil");
    expect(s.run(`return LIST()`)).toContain("Amy ? unheard");
  });

  it("keeps nothing that is not a version, and nothing from outside the guild", () => {
    const s = withCheck();
    s.run(`SAY("Amy", "VERSION|hello"); SAY("Amy", "VERSION|10.4.0|cff"); SAY("Amy", "VERSION|1.${"9".repeat(40)}"); SAY("Pug", "VERSION|10.4.0", "WHISPER")`);
    expect(s.run(`return tostring(DB.addonVersions)`)).toBe("nil");
  });
});

describe("Ask now", () => {
  it("asks the guild once in two minutes, officers only", () => {
    const s = withCheck();
    s.run(`OUT = {}; A = NS.addonCheck.ask(); B = NS.addonCheck.ask(); CLOCK = CLOCK + 121; C = NS.addonCheck.ask(); OFFICER = false; CLOCK = CLOCK + 121; D = NS.addonCheck.ask()`);
    expect(s.run(`return tostring(A) .. tostring(B) .. tostring(C) .. tostring(D)`)).toBe("truefalsetruefalse");
    expect(s.run(`return table.concat(OUT, "; ")`)).toBe("VERSIONASK|1 > GUILD; VERSIONASK|1 > GUILD");
  });

  it("answers an officer by whisper, once in five minutes, and nobody else", () => {
    const s = withCheck();
    s.run(`RUN_LATER(); OUT = {}
      SAY("Amy", "VERSIONASK|1"); SAY("Amy", "VERSIONASK|1"); SAY("Bob", "VERSIONASK|1"); SAY("Amy", "VERSIONASK|1", "WHISPER")`);
    expect(s.run(`return #OUT`)).toBe("0"); // not at once: answers are spread over a few seconds
    s.run(`RUN_LATER()`);
    expect(s.run(`return table.concat(OUT, "; ")`)).toBe("VERSION|10.4.0 > WHISPER Amy-Realm");
    s.run(`CLOCK = CLOCK + 301; SAY("Amy", "VERSIONASK|1"); RUN_LATER()`);
    expect(s.run(`return #OUT`)).toBe("2");
  });

  it("the whispered answer lands on the asker's page", () => {
    const s = withCheck();
    s.run(`SAY("Cy", "VERSION|10.2.0", "WHISPER")`);
    expect(s.run(`return LIST()`)).toContain("Cy 10.2.0 old");
  });
});
