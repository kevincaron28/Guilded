import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// The guild master's officer ranks reach every member's addon (Modules/OfficerRanks.lua). Each client here is the real Core.lua with
// the module, in the same guild of five ranks; messages one client sends are handed to another as the game would deliver them.
const open: LuaSession[] = [];
afterEach(() => { while (open.length) open.pop()!.close(); });

const ROSTER = [["Gilda", 0], ["Otto", 1], ["Vera", 2], ["Mia", 3], ["Ini", 4]] as const;
function client(name: (typeof ROSTER)[number][0], saved = "nil"): LuaSession {
  const s = newLuaSession();
  open.push(s);
  s.run(String.raw`
    GuildedDB = ${saved}; NS = {}
    CLOCK, TIMERS = 100, {}
    function GetTime() return CLOCK end
    C_Timer = { After = function(delay, fn) TIMERS[#TIMERS + 1] = { at = CLOCK + delay, fn = fn } end }
    -- Runs what is due within the next seconds, in order.
    function pass(seconds)
      local stop = CLOCK + seconds
      while true do
        local best
        for i, t in ipairs(TIMERS) do if t.at <= stop and (not best or t.at < TIMERS[best].at) then best = i end end
        if not best then break end
        local t = table.remove(TIMERS, best); CLOCK = math.max(CLOCK, t.at); t.fn()
      end
      CLOCK = stop
    end
    MOCK_UNITS = { player = { name = "${name}", buffs = {} } }
    ROSTER = { ${ROSTER.map(([who, rank]) => `{ "${who}", ${rank} }`).join(", ")} }
    RANKS = { "Guild Master", "Officer", "Veteran", "Member", "Initiate" }
    local mine = ${ROSTER.find(([who]) => who === name)![1]}
    function GetInventoryItemLink() return nil end
    function GetInventoryItemDurability() return nil end
    function GetGuildInfo() return "Test Guild", RANKS[mine + 1], mine end
    function GetNumGuildMembers() return #ROSTER end
    function GetGuildRosterInfo(i) local r = ROSTER[i]; return r[1] .. "-TestRealm", RANKS[r[2] + 1], r[2], 60 end
    function GuildControlGetNumRanks() return #RANKS end
    function GuildControlGetRankName(i) return RANKS[i] end
    OUT = {}
    C_ChatInfo.SendAddonMessage = function(prefix, text, channel) if text:find("^OFF") then OUT[#OUT + 1] = channel .. "~" .. text end end
    C_ChatInfo.SendAddonMessageLogged = C_ChatInfo.SendAddonMessage
  `);
  for (const file of ["Core.lua", "Compat.lua", "Modules/Sync.lua", "Modules/OfficerRanks.lua"]) s.load(file);
  s.run(`fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD"); pass(40)`);
  return s;
}
const sent = (s: LuaSession) => { const out = s.run(`local t = table.concat(OUT, "\\n"); OUT = {}; return t`); return out ? out.split("\n") : []; };
function hear(s: LuaSession, from: string, lines: string[]): void {
  for (const line of lines) s.run(`fire_event("CHAT_MSG_ADDON", "GuildedSync", ${JSON.stringify(line.replace(/^[A-Z]+~/, ""))}, "GUILD", "${from}")`);
}
const officer = (s: LuaSession) => s.run(`return tostring(NS.isOfficer())`);
const PICK = (at: number, ranks: string, by = "Gilda", names = "") => `GUILD~OFFR|${at}|1|1|${ranks}|${by}|${names}`;

describe("the guild master's officer ranks reach everybody", () => {
  it("opens the officer tools for a rank the guild master ticks, and closes them again", () => {
    const gm = client("Gilda"), vera = client("Vera");
    expect(officer(vera)).toBe("false");
    sent(gm);
    gm.run(`NS.runCommand("officer rank 2 on"); pass(5)`);
    const lines = sent(gm);
    expect(lines).toHaveLength(1);
    hear(vera, "Gilda-TestRealm", lines);
    expect(officer(vera)).toBe("true");
    expect(vera.chat().join("\n")).toContain("Gilda made you an officer in Guilded: the officer tools are open now.");
    // Others see that rank as officers too (who to trust), and it survives a login.
    expect(vera.run(`return tostring(NS.isOfficerName("Otto")) .. tostring(NS.isOfficerName("Mia"))`)).toBe("truefalse");
    expect(vera.run(`return GuildedDB.settings.officerShare.by .. " " .. NS.officerRanks.rankText()`)).toBe("Gilda Guild Master, Officer, Veteran");

    gm.run(`NS.runCommand("officer rank 2 off"); pass(5)`);
    hear(vera, "Gilda-TestRealm", sent(gm));
    expect(officer(vera)).toBe("false");
    expect(vera.chat().join("\n")).toContain("the officer tools are closed for your rank");
  });

  it("carries extra officers by name, over several messages when there are many", () => {
    const gm = client("Gilda"), mia = client("Mia");
    sent(gm);
    gm.run(`NS.runCommand("officer add Mia"); for i = 1, 40 do NS.officerRanks.setName("Longcharname" .. string.char(64 + math.floor(i / 26) + 1) .. string.char(97 + i % 26), true) end pass(60)`);
    const lines = sent(gm);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((line) => line.replace("GUILD~", "").length <= 255)).toBe(true);
    // Out of order, as a queue may deliver them; nothing changes before the last part.
    hear(mia, "Gilda-TestRealm", lines.slice(1));
    expect(officer(mia)).toBe("false");
    hear(mia, "Gilda-TestRealm", lines.slice(0, 1));
    expect(officer(mia)).toBe("true");
    expect(mia.run(`return tostring(#NS.officerRanks.names())`)).toBe("41");
  });

  it("sends several ticks in a row as one message", () => {
    const gm = client("Gilda");
    sent(gm);
    gm.run(`NS.officerRanks.setRank(2, true); NS.officerRanks.setRank(3, true); NS.officerRanks.setRank(3, false); pass(5)`);
    const lines = sent(gm);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("|1|1|0,1,2|Gilda|");
  });
});

describe("who is believed", () => {
  it("ignores a member who hands themselves the officer tools", () => {
    const vera = client("Vera");
    hear(vera, "Mia-TestRealm", [PICK(1_800_000_001, "0,1,2,3")]);
    hear(vera, "Stranger-TestRealm", [PICK(1_800_000_001, "0,1,2,3")]);
    // Same first name as the guild master, another realm: not the guild master.
    hear(vera, "Gilda-OtherRealm", [PICK(1_800_000_001, "0,1,2,3")]);
    expect(officer(vera)).toBe("false");
    expect(vera.run(`return tostring(NS.officerRanks.isShared())`)).toBe("false");
  });

  it("lets an officer pass the guild master's pick on, and keeps the newest one", () => {
    const vera = client("Vera");
    hear(vera, "Otto-TestRealm", [PICK(1_800_000_010, "0,1,2")]);
    expect(officer(vera)).toBe("true");
    hear(vera, "Gilda-TestRealm", [PICK(1_800_000_005, "0,1")]);
    expect(officer(vera)).toBe("true");
    hear(vera, "Gilda-TestRealm", [PICK(1_800_000_011, "0,1")]);
    expect(officer(vera)).toBe("false");
  });

  it("refuses a pick dated far ahead, broken ones and whispers", () => {
    const vera = client("Vera");
    hear(vera, "Gilda-TestRealm", [PICK(1_900_000_000, "0,1,2"), "GUILD~OFFR|1800000001|2|1|0,2|Gilda|", "GUILD~OFFR|1800000001|1|99|0,2|Gilda|", "GUILD~OFFR|x"]);
    vera.run(`fire_event("CHAT_MSG_ADDON", "GuildedSync", "OFFR|1800000001|1|1|0,1,2|Gilda|", "WHISPER", "Gilda-TestRealm")`);
    expect(officer(vera)).toBe("false");
    expect(vera.chat().join("\n")).not.toMatch(/attempt to|error/i);
  });

  it("only the guild master can change it", () => {
    const otto = client("Otto");
    otto.run(`CHAT_LOG = {}; NS.runCommand("officer rank 2 on")`);
    expect(otto.chat().join("\n")).toContain("Only the guild master can change officer settings.");
    expect(otto.run(`return tostring(NS.officerRanks.setRank(2, true)) .. tostring(NS.getSettings().officerRanks[2])`)).toBe("falsenil");
  });

  it("never takes the guild master's own tools away", () => {
    const gm = client("Gilda");
    gm.run(`CHAT_LOG = {}; NS.runCommand("officer rank 0 off")`);
    expect(gm.chat().join("\n")).toContain("The guild master is always an officer.");
    hear(gm, "Otto-TestRealm", [PICK(1_800_000_001, "1,2")]);
    expect(officer(gm)).toBe("true");
  });
});

describe("somebody who was offline", () => {
  const SHARED = `{ version = 1, settings = { officerRanks = { [0] = true, [1] = true, [2] = true }, officers = {}, officerShare = { updatedAt = 1799999000, by = "Gilda" } } }`;

  it("asks at login and hears one answer, not one per officer", () => {
    const otto = client("Otto", SHARED), gm = client("Gilda", SHARED), vera = client("Vera");
    expect(sent(vera)).toEqual(["GUILD~OFFREQ|0"]);
    sent(otto); sent(gm);
    hear(otto, "Vera-TestRealm", ["OFFREQ|0"]);
    hear(gm, "Vera-TestRealm", ["OFFREQ|0"]);
    gm.run(`pass(1.5)`);
    const answer = sent(gm);
    expect(answer).toHaveLength(1);
    otto.run(`pass(1.5)`);
    hear(otto, "Gilda-TestRealm", answer);
    otto.run(`pass(20)`);
    expect(sent(otto)).toEqual([]);
    hear(vera, "Gilda-TestRealm", answer);
    expect(officer(vera)).toBe("true");
  });

  it("an officer answers when the guild master is away; a member never does", () => {
    const otto = client("Otto", SHARED), mia = client("Mia", SHARED);
    sent(otto); sent(mia);
    for (const s of [otto, mia]) { hear(s, "Ini-TestRealm", ["OFFREQ|0"]); s.run(`pass(20)`); }
    expect(sent(otto)).toHaveLength(1);
    expect(sent(mia)).toEqual([]);
    // Nobody answers a client that is up to date.
    hear(otto, "Ini-TestRealm", ["OFFREQ|1799999000"]); otto.run(`pass(20)`);
    expect(sent(otto)).toEqual([]);
  });
});

describe("a guild master who picked ranks before this version", () => {
  const OLD = `{ version = 1, settings = { officerRanks = { [0] = true, [1] = true, [3] = true }, officers = {} } }`;
  it("is told once that the pick is only on this PC, and shares it with one command", () => {
    const gm = client("Gilda", OLD), mia = client("Mia");
    expect(gm.chat().join("\n")).toContain("Your officer ranks count on this PC only. /guilded officer share gives them to the whole guild.");
    expect(gm.run(`return tostring(NS.officerRanks.isShared()) .. tostring(NS.getSettings().officerShareTold)`)).toBe("falsetrue");
    sent(gm);
    gm.run(`NS.runCommand("officer share"); pass(5)`);
    expect(gm.chat().join("\n")).toContain("Officer ranks shared with the whole guild: Guild Master, Officer, Member.");
    hear(mia, "Gilda-TestRealm", sent(gm));
    expect(officer(mia)).toBe("true");
  });

  it("says nothing to a guild master with the default ranks", () => {
    expect(client("Gilda").chat().join("\n")).not.toContain("count on this PC only");
  });
});

it("/guilded officer list names the ranks and says who picked them", () => {
  const vera = client("Vera");
  vera.run(`CHAT_LOG = {}; NS.runCommand("officer list")`);
  expect(vera.chat().join("\n")).toContain("The guild master has not picked officer ranks yet");
  hear(vera, "Gilda-TestRealm", [PICK(1_800_000_001, "0,1,2")]);
  vera.run(`CHAT_LOG = {}; NS.runCommand("officer list")`);
  const text = vera.chat().join("\n");
  expect(text).toContain("2  Veteran: officer");
  expect(text).toContain("3  Member: not an officer");
  expect(text).toContain("Picked for the whole guild by Gilda.");
});
