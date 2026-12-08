import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
import { rosterPrelude } from "./roster-tools.test.js";

// Owner, 8 Dec 2026: the ladder Initiate (bottom, where WoW puts new members) -> Member -> Veteran -> Raider, with Alt and Mute
// ranks between Member and Initiate that the panel never stops at, and the bot's later steps offered with their named rank.
let s: LuaSession;
afterEach(() => s?.close());

// Ranks 0-8: Guild Master, Co-GM, Officer, Raider, Veteran, Member, Alt, Mute, Initiate.
const RANKS = '{ "Guild Master", "Co-GM", "Officer", "Raider", "Veteran", "Member", "Alt", "Mute", "Initiate" }';
const FEED = `GuildedPromotion = { updatedAt = "2026-12-08T12:00:00Z", fromRank = "Initiate", minDays = 7, minLevel = 0,
  ready = { "Ivy-Realm" }, waiting = {},
  steps = {
    { fromRank = "Member", toRank = "Veteran", minDays = 30, minLevel = 60, minRaids = 0, ready = { "Mel-Realm" }, waiting = { { name = "Max-Realm", daysLeft = 0, reason = "level:52:60" } } },
    { fromRank = "Veteran", toRank = "Raider", minDays = 0, minLevel = 60, minRaids = 0, requireCore = true, ready = { "Vic-Realm", "Mo-Realm" }, waiting = { { name = "Val-Realm", daysLeft = 0, reason = "core" } } },
  } }`;

function setup(ranks = RANKS, feed = FEED) {
  s?.close();
  s = newLuaSession();
  s.run(rosterPrelude);
  s.run(String.raw`
    RANKNAMES = ${ranks}
    DB = {}
    NS.getDb = function() return DB end
    NS.displayName = function(n) return n end
    NS.message = function() end
    NS.L = function(x) return x end
    function GuildControlGetNumRanks() return #RANKNAMES end
    function GuildControlGetRankName(i) return RANKNAMES[i] end
    ROWS = { { name = "Boss-Realm", rank = 0, guid = "boss" }, { name = "Ivy-Realm", rank = 8, guid = "ivy" }, { name = "Mel-Realm", rank = 5, guid = "mel" },
      { name = "Max-Realm", rank = 5, guid = "max" }, { name = "Vic-Realm", rank = 4, guid = "vic" }, { name = "Val-Realm", rank = 4, guid = "val" }, { name = "Mo-Realm", rank = 7, guid = "mo" } }
    function GetGuildRosterInfo(i) READS = READS + 1; local r = ROWS[i]; return r.name, RANKNAMES[r.rank + 1], r.rank, 60, "Mage", "Zone", "", "", true, nil, "MAGE", 0, 0, false, false, 0, r.guid end
  `);
  s.load("Modules/RosterTools.lua");
  s.load("Modules/Promotion.lua");
  s.run(feed);
  s.run('CLOCK=100; fire_event("GUILD_ROSTER_UPDATE")');
  return s;
}
const ready = () => s.run("local r=NS.promotion.ready(); local out={} for i,x in ipairs(r) do out[#out+1]=x.name..'>'..tostring(x.toRank)..'>'..x.target..'>'..x.steps end table.sort(out) return table.concat(out,'|')");

describe("the ladder in the panel", () => {
  it("offers each step with its named rank, and Initiates step through Mute and Alt to Member", () => {
    setup();
    // Ivy: Initiate (8) -> Member (5), 3 pastes. Mel: Member -> Veteran (4). Vic: Veteran -> Raider (3). Mo is in Mute: never.
    expect(ready()).toBe("Ivy-Realm>nil>5>3|Mel-Realm>Veteran>4>1|Vic-Realm>Raider>3>1");
  });
  it("lists the steps' waiting members with the rank they lead to and why", () => {
    setup();
    expect(s.run("local out={} for _,w in ipairs(NS.promotion.waiting()) do out[#out+1]=w.display..':'..tostring(w.toRank)..':'..tostring(w.reason) end table.sort(out) return table.concat(out,'|')"))
      .toBe("Max-Realm:Veteran:level:52:60|Val-Realm:Raider:core");
    expect(s.run("return NS.promotion.text()")).toContain("Val-Realm -> Raider - waiting (not in a raid core)");
    expect(s.run("return NS.promotion.text()")).toContain("Mel-Realm -> Veteran 60 - 0 days");
  });
  it("skips a step whose rank the guild does not have", () => {
    setup('{ "Guild Master", "Officer", "Member", "Initiate" }');
    s.run("ROWS = { { name = 'Boss-Realm', rank = 0, guid = 'boss' }, { name = 'Ivy-Realm', rank = 3, guid = 'ivy' }, { name = 'Mel-Realm', rank = 2, guid = 'mel' } }; CLOCK=200; fire_event('GUILD_ROSTER_UPDATE')");
    expect(ready()).toBe("Ivy-Realm>nil>2>1");
  });
  it("never steps into or stops at the Mute rank", () => {
    setup();
    expect(s.run("return tostring(NS.rosterTools.isMuteRank('Mute'))..tostring(NS.rosterTools.isMuteRank('Muet'))..tostring(NS.rosterTools.isMuteRank('Mutineer'))")).toBe("truetruefalse");
    expect(s.run("local snap = NS.rosterTools.snapshot(); return NS.rosterTools.promoteTarget(snap, snap.rows['Ivy-Realm'])")).toBe("5");
  });
});
