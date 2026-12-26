import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// WoW Forever characters have a first and a last name. Buttons put the chosen player in a /guilded command, and the command used to
// read the last name as the next argument: "Give EP" answered with its usage line and an award charged no GP.
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

function officer(build = 16001): LuaSession {
  session = newLuaSession();
  session.run(`NS = {}; GuildedDB = nil
    MOCK_UNITS = { player = { name = "Kev", buffs = {} } }
    function GetBuildInfo() return "test", "1", "date", ${build} end
    function GetGuildInfo() return "Alpha", "Rank", 0 end`);
  for (const file of ["Core.lua", "Modules/Bidding.lua", "Modules/Council.lua", "Modules/Sim.lua"]) session.load(file);
  session.run(`fire_event("PLAYER_LOGIN")
    GetNumGuildMembers = function() return 3 end
    GetGuildRosterInfo = function(i) return ({ "Nora Lightwell", "Nora Ashwood", "Kev" })[i], "Rank", i == 3 and 0 or 2 end
    fire_event("GUILD_ROSTER_UPDATE")
    NS.commandHandlers["sim"]({ "start" })
    function LAST() local l = NS.getDb().loot; local r = l[#l]; return r and (r.player .. "/" .. r.item .. "/" .. r.cost) or "none" end
    function POINTS(name) local a = NS.getDb().epgp[name]; return a and (a.ep .. ":" .. a.gp) or "none" end`);
  return session;
}

describe("two-word names in /guilded commands", () => {
  it("gives EP, GP and attendance to the player named, also when two players share the first name", () => {
    const s = officer();
    s.run(`NS.runCommand("award Nora Lightwell 50 Boss kill"); NS.runCommand("gp nora ashwood 20 Sword"); NS.runCommand("attendance Nora Lightwell LATE")`);
    expect(s.run(`return POINTS("Nora Lightwell")`)).toBe("50:0");
    expect(s.run(`return POINTS("Nora Ashwood")`)).toBe("0:20");
    expect(s.run(`return NS.getDb().attendance[NS.getActiveRaid().id]["Nora Lightwell"].status`)).toBe("LATE");
  });

  it("records an awarded bid with the right item and charges its GP", () => {
    const s = officer();
    s.run(`NS.runCommand("bid start 10 Lionheart Helm"); NS.bidding.addBid("Nora Lightwell", 25); NS.runCommand("bid award")`);
    expect(s.run("return LAST()")).toBe("Nora Lightwell/Lionheart Helm/25");
    expect(s.run(`return POINTS("Nora Lightwell")`)).toBe("0:25");
  });

  it("awards a council item to the named player, a guest from outside the guild too", () => {
    const s = officer();
    s.run(`NS.runCommand("council start Lionheart Helm"); NS.council.addResponse("Nora Ashwood", "up"); NS.runCommand("council award Nora Ashwood 15")`);
    expect(s.run("return LAST()")).toBe("Nora Ashwood/Lionheart Helm/15");
    expect(s.run(`return POINTS("Nora Ashwood")`)).toBe("0:15");
    s.run(`NS.runCommand("council start Lionheart Helm"); NS.council.addResponse("Guest Fromafar", "bis"); NS.runCommand("council award")`);
    expect(s.run("return LAST()")).toBe("Guest Fromafar/Lionheart Helm/0");
  });

  it("leaves an item that follows a first name alone, and other game versions as they were", () => {
    const s = officer();
    s.run(`NS.runCommand("loot Kev Ashwood Bow 5")`);
    expect(s.run("return LAST()")).toBe("Kev/Ashwood Bow/5");
    session?.close();
    const classic = officer(11508);
    classic.run(`NS.runCommand("award Kev 50 Boss kill")`);
    expect(classic.run(`local n = 0; for _, a in pairs(NS.getDb().epgp) do n = n + a.ep end return n`)).toBe("50");
  });
});
