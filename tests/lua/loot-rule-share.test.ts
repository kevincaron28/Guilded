import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// The loot rule of a guild without the bot reaches every member's addon (Modules/LootRuleShare.lua). Each client is the real Core.lua with
// the modules; what one sends is handed to another as the game would deliver it.
const open: LuaSession[] = [];
afterEach(() => { while (open.length) open.pop()!.close(); });

const ROSTER = [["Gilda", 0], ["Otto", 1], ["Mia", 3]] as const;
function client(name: (typeof ROSTER)[number][0], local = true, saved = "nil"): LuaSession {
  const s = newLuaSession();
  open.push(s);
  s.run(String.raw`
    GuildedDB = ${saved}; NS = {}
    CLOCK, TIMERS = 100, {}
    function GetTime() return CLOCK end
    C_Timer = { After = function(delay, fn) TIMERS[#TIMERS + 1] = { at = CLOCK + delay, fn = fn } end }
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
    RANKS = { "Guild Master", "Officer", "Veteran", "Member" }
    local mine = ${ROSTER.find(([who]) => who === name)![1]}
    function GetInventoryItemLink() return nil end
    function GetInventoryItemDurability() return nil end
    function GetGuildInfo() return "Test Guild", RANKS[mine + 1], mine end
    function GetNumGuildMembers() return #ROSTER end
    function GetGuildRosterInfo(i) local r = ROSTER[i]; return r[1] .. "-TestRealm", RANKS[r[2] + 1], r[2], 60 end
    function GuildControlGetNumRanks() return #RANKS end
    function GuildControlGetRankName(i) return RANKS[i] end
    OUT = {}
    C_ChatInfo.SendAddonMessage = function(prefix, text, channel) if text:find("^LRUL") then OUT[#OUT + 1] = channel .. "~" .. text end end
    C_ChatInfo.SendAddonMessageLogged = C_ChatInfo.SendAddonMessage
  `);
  for (const file of ["Core.lua", "Compat.lua", "Modules/Sync.lua", "Modules/OfficerRanks.lua", "Modules/LootRuleShare.lua", "Modules/LocalGuild.lua", "Modules/Loot.lua"]) s.load(file);
  s.run(`fire_event("PLAYER_LOGIN"); NS.getSettings().setupMode = ${local ? `"local"` : `"connected"`}; fire_event("PLAYER_ENTERING_WORLD"); pass(60)`);
  return s;
}
const sent = (s: LuaSession) => { const out = s.run(`local t = table.concat(OUT, "\\n"); OUT = {}; return t`); return out ? out.split("\n").filter(line => !line.includes("LRULREQ")) : []; };
const hear = (s: LuaSession, from: string, lines: string[]) => { for (const line of lines) s.run(`fire_event("CHAT_MSG_ADDON", "GuildedSync", ${JSON.stringify(line.replace(/^[A-Z]+~/, ""))}, "GUILD", "${from}-TestRealm")`); };
const mode = (s: LuaSession) => s.run(`return (NS.loot.mode())`);
const make = (s: LuaSession, rule: string, reserves = 1) => s.run(`if not NS.localGuild.find("Core One") then NS.localGuild.create("Core One") end; NS.localGuild.configure(NS.localGuild.find("Core One").id, "${rule}", ${reserves}); pass(5)`);

describe("the loot rule of a guild without the bot", () => {
  it("reaches the other officers and the members when the leader saves it, and again when it changes", () => {
    const gm = client("Gilda"), otto = client("Otto"), mia = client("Mia", false);
    sent(gm);
    make(gm, "RESERVE", 2);
    gm.run(`NS.localGuild.member("Core One", "Mia", "HEALER", "main")`);
    const lines = sent(gm);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^GUILD~LRUL\|\d+\|1\|1\|RESERVE\|2\|Gilda\|Core One$/);
    for (const other of [otto, mia]) { hear(other, "Gilda", lines); expect(mode(other)).toBe("RESERVE"); }
    expect(otto.run(`return tostring(NS.loot.reserveLimit()) .. " " .. #NS.localGuild.find("Core One").roster`)).toBe("2 0");
    expect(mia.chat().join("\n")).toContain("Loot rule for Core One, set by Gilda: ");
    make(gm, "MS_OS_PLUS1");
    const next = sent(gm);
    for (const other of [otto, mia]) { hear(other, "Gilda", next); expect(mode(other)).toBe("MS_OS_PLUS1"); }
    // An older set heard late changes nothing.
    hear(otto, "Gilda", lines);
    expect(mode(otto)).toBe("MS_OS_PLUS1");
  });

  it("never believes a member, a broken message or a date in the future", () => {
    const otto = client("Otto");
    const at = Number(otto.run(`return tostring(NS.util.serverTime())`));
    const line = (stamp: number, rule = "COUNCIL", rest = "1|Mia|Core One") => [`GUILD~LRUL|${stamp}|1|1|${rule}|${rest}`];
    hear(otto, "Mia", line(at));
    hear(otto, "Gilda", line(at + 30 * 86400));
    hear(otto, "Gilda", line(at, "FREE"));
    hear(otto, "Gilda", line(at, "COUNCIL", "99|Gilda|Core One"));
    expect(otto.run(`return tostring(NS.lootRuleShare.stamp()) .. " " .. #NS.localGuild.rules().cores`)).toBe("0 0");
    hear(otto, "Gilda", line(at));
    expect(mode(otto)).toBe("COUNCIL");
  });

  it("gives it to somebody who was offline, from one officer", () => {
    const gm = client("Gilda"), mia = client("Mia", false);
    make(gm, "COUNCIL"); sent(gm);
    hear(gm, "Mia", ["GUILD~LRULREQ|0"]);
    gm.run(`pass(10)`);
    const answer = sent(gm);
    expect(answer).toHaveLength(1);
    hear(mia, "Gilda", answer);
    expect(mode(mia)).toBe("COUNCIL");
    // A member passes nothing on.
    hear(mia, "Otto", ["GUILD~LRULREQ|0"]); mia.run(`pass(10)`);
    expect(sent(mia)).toEqual([]);
  });

  it("waits for the end of a raid, and leaves a guild with the bot to Discord's rules", () => {
    const otto = client("Otto"), mia = client("Mia", false);
    const at = Number(otto.run(`return tostring(NS.util.serverTime())`));
    const line = [`GUILD~LRUL|${at}|1|1|COUNCIL|1|Gilda|Core One`];
    otto.run(`RAID = { id = "r1" }; KEPT = NS.getActiveRaid; NS.getActiveRaid = function() return RAID end`);
    hear(otto, "Gilda", line);
    expect(otto.run(`return tostring(NS.lootRuleShare.stamp())`)).toBe("0");
    otto.run(`RAID = nil; pass(130)`);
    expect(mode(otto)).toBe("COUNCIL");
    mia.run(`NS.getDb().lootRules = { default = "EPGP", cores = {}, values = {}, minimumBid = 0 }`);
    hear(mia, "Gilda", line);
    expect(mode(mia)).toBe("EPGP");
  });

  it("tells an officer once that rules made before this version are on their PC only", () => {
    const gm = client("Gilda", true, `{ settings = { setupMode = "local" }, localGuild = { cores = { { id = "local:1", name = "Core One", mode = "COUNCIL", reserves = 1, values = {}, players = {}, roster = {} } }, nextId = 1, audit = {} } }`);
    expect(gm.chat().join("\n")).toContain("/guilded localcore share gives it to the whole guild.");
    expect(sent(gm)).toEqual([]);
    gm.run(`NS.commandHandlers.localcore({ "share" }); pass(5)`);
    expect(sent(gm)).toHaveLength(1);
  });
});
