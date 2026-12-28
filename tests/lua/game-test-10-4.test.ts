import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// The in-game test of the 10.4.0 build (27 December 2026): what it found, one block per fault.
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

// An officer in a guild whose raid core keeps its own points, with a test raid running.
function officer(pool = true): LuaSession {
  session = newLuaSession();
  session.run(`NS = {}; GuildedDB = nil
    MOCK_UNITS = { player = { name = "Kev", buffs = {} } }
    function GetBuildInfo() return "test", "1", "date", 16001 end
    function GetGuildInfo() return "Alpha", "Rank", 0 end`);
  for (const file of ["Core.lua", "Modules/Loot.lua", "Modules/Sim.lua"]) session.load(file);
  session.run(`fire_event("PLAYER_LOGIN")
    NS.loot.core = function() return ${pool ? `{ id = "c1", name = "Night Shift", pool = true }` : "nil"} end
    NS.runCommand("award Kev 7 Real award before the test")
    NS.commandHandlers["sim"]({ "start" })
    function TOTAL(name) local a = NS.getDb().epgp[name]; return a and (a.ep .. ":" .. a.gp .. ":" .. #a.ledger) or "none" end
    function HERE(name, core) local ep, gp = NS.recordedHere(name, core); return tostring(ep) .. ":" .. tostring(gp) end
    function KINDS() local n = {}; for _, e in ipairs(NS.getDb().events) do n[#n + 1] = e.kind end return table.concat(n, ",") end`);
  return session;
}

describe("/guilded sim clear", () => {
  it("leaves the guild totals alone when the awards went to a raid core's own points", () => {
    const s = officer();
    s.run(`NS.runCommand("award Kev 50 Boss kill"); NS.runCommand("gp Kev 20 Sword"); NS.commandHandlers["sim"]({ "clear" })`);
    expect(s.run(`return TOTAL("Kev")`)).toBe("0:0:1"); // the award made before the test raid stays
    expect(s.run(`return HERE("Kev", "c1")`)).toBe("7:0");
  });

  it("takes guild pool awards back once, a voided one not a second time", () => {
    const s = officer(false);
    s.run(`NS.runCommand("award Kev 50 Boss kill"); NS.runCommand("award Kev 30 Bonus"); NS.runCommand("void Kev")`);
    expect(s.run(`return TOTAL("Kev")`)).toBe("57:0:3");
    s.run(`NS.commandHandlers["sim"]({ "clear" })`);
    expect(s.run(`return TOTAL("Kev")`)).toBe("7:0:1");
  });

  it("removes the test raid's lines from the event log and keeps every other line", () => {
    const s = officer();
    s.run(`NS.runCommand("award Kev 50 Boss kill"); NS.runCommand("boss Test Boss One"); NS.runCommand("loot Kev Sword 5"); NS.runCommand("void Kev"); NS.commandHandlers["sim"]({ "clear" })`);
    expect(s.run("return KINDS()")).toBe("EP_AWARD");
  });

  it("also removes the lines an earlier test raid left behind, never those of a real raid", () => {
    const s = officer();
    s.run(`local e = NS.getDb().events
      e[#e + 1] = { kind = "RAID_START", data = { id = "old-1", title = "[TEST] Simulated raid" } }
      e[#e + 1] = { kind = "BOSS_KILL", data = { raid = "old-1", boss = "Test Boss One" } }
      e[#e + 1] = { kind = "RAID_START", data = { id = "real-1", title = "Onyxia" } }
      e[#e + 1] = { kind = "BOSS_KILL", data = { raid = "real-1", boss = "Onyxia" } }
      NS.commandHandlers["sim"]({ "clear" })`);
    expect(s.run("return KINDS()")).toBe("EP_AWARD,RAID_START,BOSS_KILL");
  });
});

// 28 Dec 2026, the second check: two long waiting groups open, "+75 more" under a heading that said 73 and not one of its rows.
describe("the waiting groups of Ready to promote", () => {
  it("shares the 60 rows between the open groups, and a short group leaves its rest to the others", () => {
    session = newLuaSession();
    session.run("NS = { commandHandlers = {}, commandHelp = {} }");
    session.load("Modules/Promotion.lua");
    const shares = (...sizes: number[]) => session!.run(`return table.concat(NS.promotion.waitingShares({ ${sizes.join(", ")} }), ",")`);
    expect(shares(62, 73)).toBe("30,30");
    expect(shares(5, 0, 73)).toBe("5,0,55");
    expect(shares(12, 9)).toBe("12,9");
    expect(shares(200)).toBe("60");
    expect(shares(0, 0)).toBe("0,0");
    expect(shares(90, 90, 90, 90, 90, 90, 90).split(",").reduce((a, b) => a + Number(b), 0)).toBe(60);
  });
});

describe("points recorded on this PC", () => {
  it("counts the pool asked for: a raid core's own points, or the guild's", () => {
    const s = officer();
    s.run(`NS.runCommand("award Kev 50 Boss kill"); NS.runCommand("gp Kev 20 Sword")`);
    expect(s.run(`return HERE("Kev", "c1") .. " " .. HERE("Kev") .. " " .. HERE("Kev", "other") .. " " .. HERE("Nobody", "c1")`)).toBe("57:20 0:0 0:0 nil:nil");
    s.run(`NS.runCommand("void Kev")`);
    expect(s.run(`return HERE("Kev", "c1")`)).toBe("57:0");
  });
});
