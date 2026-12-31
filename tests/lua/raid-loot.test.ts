import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

// The raid's loot list and the +1 count that officers share (Modules/RaidLoot.lua), on the real Core.lua, Loot.lua and Council.lua.
// Kev and Oona are officers, Ann and Bob raid. `carry` hands what one client sent to another.
const open: LuaSession[] = [];
afterEach(() => { while (open.length) open.pop()!.close(); });

function client(name: string): LuaSession {
  const s = newLuaSession();
  open.push(s);
  s.run(String.raw`
    GuildedDB, NS, CLOCK, TIMERS, SENT, CHAT, NOW = nil, {}, 100, {}, {}, {}, 1800000000
    function GetBuildInfo() return "1.60.1", "1", "date", 16001 end
    function GetTime() return CLOCK end
    function GetServerTime() return NOW end
    C_Timer = { After = function(delay, fn) TIMERS[#TIMERS + 1] = fn end }
    function run_timers() local t = TIMERS; TIMERS = {}; for _, fn in ipairs(t) do fn() end end
    -- Messages leave a few at a time (Util.lua keeps the game's pace): let the queue run empty.
    function pump() for _ = 1, 40 do CLOCK = CLOCK + 2; run_timers() end end
    MOCK_RAID, MOCK_GROUP_SIZE = true, 4
    MOCK_UNITS = { player = { name = "${name}" }, raid1 = { name = "Kev" }, raid2 = { name = "Oona" }, raid3 = { name = "Ann" }, raid4 = { name = "Bob" } }
    local NAMES, RANKS = { "Kev", "Oona", "Ann", "Bob" }, { Kev = 1, Oona = 1, Ann = 4, Bob = 4 }
    function GetGuildInfo() return "Alpha", "Rank", RANKS["${name}"] end
    function GetNumGuildMembers() return 4 end
    function GetGuildRosterInfo(i) local n = NAMES[i]; return n .. "-TestRealm", "Rank", RANKS[n], 60 end
    C_ChatInfo.SendAddonMessage = function(prefix, text, channel, target) if prefix == "GuildedLoot" then SENT[#SENT + 1] = channel .. "~" .. tostring(target) .. "~" .. text end end
    C_ChatInfo.SendChatMessage = function(text, channel) CHAT[#CHAT + 1] = channel .. ":" .. text end
    function InCombatLockdown() return false end
    function said(prefix) local out = {}; for _, m in ipairs(SENT) do if m:match("~([^~]*)$"):sub(1, #prefix) == prefix then out[#out + 1] = m:match("~([^~]*)$") end end return table.concat(out, "\n") end
    function list() local out = {}; for _, r in ipairs(NS.raidLoot.list()) do out[#out + 1] = r.item .. ">" .. r.player .. ":" .. NS.raidLoot.rollText(r) .. ":" .. tostring(r.plus) end return table.concat(out, ",") end
    function roll(who, value, high) fire_event("CHAT_MSG_SYSTEM", who .. " rolls " .. value .. " (1-" .. (high or 100) .. ")") end
  `);
  for (const file of ["Core.lua", "Compat.lua", "Modules/LootRoll.lua", "Modules/Council.lua", "Modules/Loot.lua", "Modules/RaidLoot.lua"]) s.load(file);
  s.run(`fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD"); TIMERS = {}; SENT = {}; CHAT_LOG = {}; NS.getSettings().lootMode = "MS_OS_PLUS1"`);
  return s;
}
const hear = (s: LuaSession, from: string, text: string, channel = "RAID") => s.run(`fire_event("CHAT_MSG_ADDON", "GuildedLoot", ${JSON.stringify(text)}, "${channel}", "${from}-TestRealm")`);
/** Everything `from` said since the last time, heard by the others. */
function carry(name: string, from: LuaSession, ...to: LuaSession[]): string[] {
  const lines = String(from.run(`pump(); local out = table.concat(SENT, "\\n"); SENT = {}; return out`)).split("\n").filter(Boolean);
  for (const line of lines) { const [channel, , text] = line.split("~"); for (const s of to) hear(s, name, text!, channel); }
  return lines;
}
const plus = (s: LuaSession, name: string) => Number(s.run(`return NS.loot.plusOnes("${name}")`));
function award(s: LuaSession, item: string, rolls: [string, number, number?][], who = "") {
  s.run(`CLOCK = CLOCK + 60; NS.runCommand("rolls ${item}")`);
  for (const [name, value, high] of rolls) s.run(`roll("${name}", ${value}, ${high ?? 100})`);
  s.run(`NS.runCommand("council award ${who}"); NOW = NOW + 60`);
}

describe("everybody in the raid sees who won what", () => {
  it("lists the item, the winner, the roll and the +1, and every roll of the item", () => {
    const kev = client("Kev"), ann = client("Ann");
    kev.run(`NS.runCommand("start Tuesday")`);
    award(kev, "Helm", [["Ann", 87], ["Bob", 60], ["Oona", 98, 99]]);
    expect(kev.run("return CHAT[#CHAT]")).toBe("RAID:[Guilded] Helm goes to Ann: 87 main spec, now at +1");
    award(kev, "Ring", [["Ann", 99], ["Bob", 5]]); // Ann has a +1: behind Bob
    carry("Kev", kev, ann);
    expect(ann.run("return list()")).toBe("Ring>Bob:5 main spec:1,Helm>Ann:87 main spec:1");
    expect(ann.run(`return table.concat(NS.raidLoot.rollLines(NS.raidLoot.list()[2]), " / ")`)).toBe("Helm: Ann won (87 main spec) / Main spec: Ann 87, Bob 60 / Off-spec: Oona 98");
    expect(ann.run(`return NS.raidLoot.rollLines(NS.raidLoot.list()[1])[2]`)).toBe("Main spec: Bob 5, Ann 99 (+1)");
    expect(ann.run("return NS.raidLoot.plusText()")).toBe("+1 so far: Ann +1, Bob +1");
  });

  it("believes only officers in the group, about their own awards", () => {
    const ann = client("Ann");
    const win = (id: string) => `WIN|${id}|n1|1800000000|Bob|m|87|1|Helm`;
    hear(ann, "Bob", win("Bob-1800000000-1"));       // no officer
    hear(ann, "Stranger", win("Stranger-1800000000-1"));
    hear(ann, "Kev", win("Oona-1800000000-1"));      // somebody else's award
    hear(ann, "Kev", win("Kev-1800000000-1"), "GUILD");
    hear(ann, "Kev", win("Kev-1800000000-1").replace("1800000000|", "1700000000|"));
    expect(ann.run("return list()")).toBe("");
    hear(ann, "Kev", win("Kev-1800000000-1")); hear(ann, "Kev", win("Kev-1800000000-1")); // twice: one row
    expect(ann.run("return list()")).toBe("Helm>Bob:87 main spec:1");
  });

  it("asks for the rolls of an item only when it is opened", () => {
    const kev = client("Kev"), ann = client("Ann");
    award(kev, "Helm", [["Ann", 87], ["Bob", 60]]);
    for (const line of carry("Kev", kev)) { const text = line.split("~")[2]!; if (!text.startsWith("ROLLS")) hear(ann, "Kev", text); }
    expect(ann.run("return tostring(NS.raidLoot.askRolls(NS.raidLoot.list()[1])) .. tostring(NS.raidLoot.askRolls(NS.raidLoot.list()[1]))")).toBe("truefalse");
    carry("Ann", ann, kev); carry("Kev", kev, ann);
    expect(ann.run("return #NS.raidLoot.list()[1].rolls")).toBe("2");
  });
});

describe("one +1 count for all the officers", () => {
  it("is the same for an officer who takes over, survives a reload, and is taken back with the award", () => {
    const kev = client("Kev"), oona = client("Oona");
    kev.run(`NS.runCommand("start Tuesday")`);
    award(kev, "Helm", [["Ann", 87], ["Bob", 60]]);
    carry("Kev", kev, oona);
    expect([plus(kev, "Ann"), plus(oona, "Ann"), plus(oona, "Bob")]).toEqual([1, 1, 0]);
    // Oona takes over: she starts the raid on her side too, and Bob is ahead of Ann for her.
    oona.run(`NS.runCommand("start Tuesday")`);
    award(oona, "Ring", [["Ann", 99], ["Bob", 5]]);
    carry("Oona", oona, kev);
    for (const s of [kev, oona]) expect([plus(s, "Ann"), plus(s, "Bob")]).toEqual([1, 1]);
    oona.run(`NS = {}`);
    for (const file of ["Core.lua", "Compat.lua", "Modules/LootRoll.lua", "Modules/Council.lua", "Modules/Loot.lua", "Modules/RaidLoot.lua"]) oona.load(file);
    oona.run(`fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD")`);
    expect([plus(oona, "Ann"), plus(oona, "Bob")]).toEqual([1, 1]);
    kev.run(`NS.runCommand("void loot Ann")`);
    carry("Kev", kev, oona);
    for (const s of [kev, oona]) expect([plus(s, "Ann"), plus(s, "Bob")]).toEqual([0, 1]);
    expect(oona.run("return list()")).toBe("Ring>Bob:5 main spec:1");
  });

  it("counts an officer's awards also when only the other one started the raid", () => {
    const kev = client("Kev"), oona = client("Oona");
    kev.run(`NS.runCommand("start Tuesday")`);
    award(kev, "Helm", [["Ann", 87]]);
    carry("Kev", kev, oona);
    award(oona, "Ring", [["Bob", 5]]);
    carry("Oona", oona, kev);
    for (const s of [kev, oona]) expect([plus(s, "Ann"), plus(s, "Bob")]).toEqual([1, 1]);
  });

  it("an off-spec win, or an item handed to the enchanter, is no +1", () => {
    const kev = client("Kev"), oona = client("Oona");
    award(kev, "Helm", [["Ann", 87, 99]]); award(kev, "Ring", [["Ann", 3]], "Bob");
    carry("Kev", kev, oona);
    expect([plus(oona, "Ann"), plus(oona, "Bob")]).toEqual([0, 0]);
    expect(oona.run("return list()")).toBe("Ring>Bob::0,Helm>Ann:87 off-spec:0");
  });

  it("starts at 0 with the next raid of the evening, on both PCs, and 8 hours later", () => {
    const kev = client("Kev"), oona = client("Oona");
    kev.run(`NS.runCommand("start One")`); award(kev, "Helm", [["Ann", 87]]); kev.run(`NS.runCommand("end")`);
    carry("Kev", kev, oona);
    expect(plus(oona, "Ann")).toBe(1); // still there after the end: the last item may come late
    oona.run(`NOW = NOW + 600; NS.runCommand("start Two")`);
    carry("Oona", oona, kev);
    expect([plus(kev, "Ann"), plus(oona, "Ann")]).toEqual([0, 0]);
    award(oona, "Ring", [["Bob", 5]]);
    expect(plus(oona, "Bob")).toBe(1);
    oona.run(`NS.runCommand("end"); NOW = NOW + 9 * 3600`);
    expect(plus(oona, "Bob")).toBe(0);
  });

  it("an officer who comes late or reloads asks once, and one officer answers with everything, voided awards too", () => {
    const kev = client("Kev"), oona = client("Oona"), ann = client("Ann");
    kev.run(`NS.runCommand("start Tuesday")`);
    award(kev, "Helm", [["Ann", 87]]); award(kev, "Ring", [["Bob", 5]]); award(kev, "Cape", [["Bob", 9]]);
    carry("Kev", kev, ann); // Oona was not there yet
    kev.run(`NS.runCommand("void loot Bob")`);
    carry("Kev", kev, ann);
    expect(oona.run("return tostring(NS.raidLoot.ask()) .. tostring(NS.raidLoot.ask())")).toBe("truefalse");
    const asked = carry("Oona", oona, kev, ann);
    expect(asked).toEqual(["RAID~nil~REQ|-|0"]);
    expect(carry("Ann", ann)).toEqual([]); // a member never answers
    carry("Kev", kev, oona);
    expect([plus(oona, "Ann"), plus(oona, "Bob")]).toEqual([1, 1]);
    expect(oona.run("return list()")).toBe("Ring>Bob:5 main spec:1,Helm>Ann:87 main spec:1");
    kev.run("SENT = {}"); oona.run("CLOCK = CLOCK + 100; NS.raidLoot.ask()"); carry("Oona", oona, kev);
    expect(carry("Kev", kev)).toEqual([]); // she has it all
  });

  it("forgets the count on leaving the group, and picks it up again when it was the same raid", () => {
    const kev = client("Kev"), oona = client("Oona");
    kev.run(`NS.runCommand("start Tuesday")`); award(kev, "Helm", [["Ann", 87]]);
    carry("Kev", kev, oona);
    oona.run(`fire_event("GROUP_LEFT")`);
    expect(plus(oona, "Ann")).toBe(0);
    award(kev, "Ring", [["Bob", 5]]);
    carry("Kev", kev, oona);
    expect([plus(oona, "Ann"), plus(oona, "Bob")]).toEqual([1, 1]);
    oona.run(`fire_event("GROUP_LEFT"); NS.runCommand("start Other")`);
    expect([plus(oona, "Ann"), plus(oona, "Bob")]).toEqual([0, 0]);
  });
});

describe("an officer posts it in chat", () => {
  it("posts the last rolls or the whole list, in lines the game takes, and only on a press", () => {
    const kev = client("Kev");
    kev.run(`NS.runCommand("start Tuesday")`);
    award(kev, "Helm", [["Ann", 87], ["Bob", 60], ["Oona", 98, 99]]);
    kev.run(`CHAT = {}; NS.runCommand("lootlist rolls"); pump()`);
    expect(kev.run(`return table.concat(CHAT, "\\n")`)).toBe("RAID:[Guilded] Helm: Ann won (87 main spec)\nRAID:[Guilded] Main spec: Ann 87, Bob 60\nRAID:[Guilded] Off-spec: Oona 98");
    for (let i = 0; i < 14; i++) award(kev, `Item With A Rather Long Name ${i}`, [["Bob", 5 + i]]);
    kev.run(`CLOCK = CLOCK + 300; CHAT = {}; NS.runCommand("lootlist all"); pump()`);
    const lines = String(kev.run(`return table.concat(CHAT, "\\n")`)).split("\n");
    expect(lines.length).toBeGreaterThan(1);
    expect(lines[0]).toMatch(/^RAID:\[Guilded\] Loot tonight \(15\): Helm > Ann 87, Item/);
    for (const line of lines) expect(line.replace("RAID:", "").length).toBeLessThanOrEqual(255);
  });

  it("is refused for a member", () => {
    const ann = client("Ann");
    hear(ann, "Kev", "WIN|Kev-1800000000-1|n1|1800000000|Bob|m|87|1|Helm");
    ann.run(`NS.runCommand("lootlist all")`);
    expect(ann.run("return #CHAT")).toBe("0");
  });

  it("a test raid stays on this PC and goes with /guilded sim clear", () => {
    const kev = client("Kev");
    kev.load("Modules/Sim.lua");
    kev.run(`SENT = {}; MOCK_RAID, MOCK_GROUP_SIZE = false, 0; NS.runCommand("sim start"); SENT = {}; NS.runCommand("loot Bob Helm")`);
    expect(kev.run("return list() .. #SENT")).toBe("Helm>Bob::10");
    kev.run(`NS.runCommand("sim clear")`);
    expect(kev.run("return list()")).toBe("");
  });
});
