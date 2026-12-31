import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

// Loads Modules/Council.lua with a small fake of what it needs from the addon.
// `channel` is the group the officer is in: "TEST" (a test raid), "RAID" or none.
function withCouncil(channel: "TEST" | "RAID" | "NONE", officer = true): LuaSession {
  session = newLuaSession();
  session.run(String.raw`
    SENT = {}
    -- The raid: Ann, Bob, Cy and Dee (whispers and answers only count from the group).
    MOCK_UNITS = { raid1 = { name = "Ann" }, raid2 = { name = "Bob" }, raid3 = { name = "Cy" }, raid4 = { name = "Dee" } }
    MOCK_GROUP_SIZE = 4
    function IsInRaid() return ${channel === "RAID" ? "true" : "false"} end
    function IsInGroup() return ${channel === "RAID" ? "true" : "false"} end
    C_ChatInfo = {
      SendChatMessage = function(text, ch, _, target) SENT[#SENT + 1] = "CHAT:" .. tostring(ch) .. ":" .. tostring(target) .. ":" .. text end,
      SendAddonMessage = function(_, text, ch, target) SENT[#SENT + 1] = "ADDON:" .. tostring(ch) .. ":" .. tostring(target) .. ":" .. text end,
      RegisterAddonMessagePrefix = function() return true end
    }
    RAN = {}
    PR = { Ann = 5, Bob = 9, Cy = 1 }
    NS = {
      L = function(t) return t end,
      isOfficer = function() return ${officer} end,
      isOfficerName = function(n) return n == "Boss" end,
      isSecret = function() return false end,
      normalizeName = function(n) return (string.gsub(n or "", "%-.*", "")) end,
      playerName = function() return "Me" end,
      message = function(text) CHAT_LOG = CHAT_LOG or {}; CHAT_LOG[#CHAT_LOG + 1] = text end,
      getActiveRaid = function() return ${channel === "TEST" ? "{ test = true }" : "nil"} end,
      getStanding = function(n) return PR[n] and { pr = PR[n], ep = 0, gp = 0 } or nil end,
      runCommand = function(line) RAN[#RAN + 1] = line end,
      SIM_NAMES = { "Testalpha", "Testbravo", "Testcharlie", "Testdelta", "Testecho" },
      commandHandlers = {}, commandHelp = {}
    }
  `);
  session.load("Modules/Council.lua");
  return session;
}

const council = (s: LuaSession, line: string) =>
  s.run(`local a = {}; for w in string.gmatch(${JSON.stringify(line)}, "%S+") do a[#a + 1] = w end; NS.commandHandlers["council"](a)`);
const addon = (s: LuaSession, from: string, text: string) =>
  s.run(`fire_event("CHAT_MSG_ADDON", "GuildedLC", ${JSON.stringify(text)}, "RAID", ${JSON.stringify(from)})`);
const whisper = (s: LuaSession, from: string, text: string) =>
  s.run(`fire_event("CHAT_MSG_WHISPER", ${JSON.stringify(text)}, ${JSON.stringify(from)})`);
const order = (s: LuaSession) => s.run(`local t = {}; for _, r in ipairs(NS.council.ranked()) do t[#t + 1] = r.name .. ":" .. r.tier end; return table.concat(t, ",")`);
const count = (s: LuaSession, pattern: string) =>
  s.run(`local n = 0; for _, m in ipairs(SENT) do if m:find(${JSON.stringify(pattern)}) then n = n + 1 end end; return n`);

describe("preset priority awards", () => {
  function preset() {
    const s=withCouncil("RAID");
    s.run(`DB={}; NS.getDb=function() return DB end; NS.loot={quoteFor=function() return {preset="december-flat-v1",revision=3,baseGp=75,finalGp=75} end};
      NS.runCommand=function(line) RAN[#RAN+1]=line; if NS.lootAwardQuote then QUOTE=NS.lootAwardQuote end end`);
    s.load("Modules/LootRoll.lua");return s;
  }
  it("waits for a visible tie roll, resumes it after reload, and accepts only its winner", () => {
    const s=preset();
    s.run('PR.Ann=9; NS.council.startPriority("Sword",75,30); NS.council.addResponse("Ann","want"); NS.council.addResponse("Bob","want")');
    council(s,"close");council(s,"award Ann");
    expect(s.run("return #RAN")).toBe("0");
    s.load("Modules/LootRoll.lua");s.load("Modules/Council.lua");s.run("NS.council.restore()");
    s.run('NS.lootRoll.receive("Outsider",100,1,100); NS.lootRoll.receive("Ann",50,1,100); NS.lootRoll.receive("Bob",50,1,100)');
    expect(s.run('return tostring(NS.council.current.eligibleWinner)')).toBe("nil");
    s.run('NS.lootRoll.receive("Ann",60,1,100); NS.lootRoll.receive("Bob",80,1,100)');
    council(s,"award Ann");expect(s.run("return #RAN")).toBe("0");
    council(s,"award");expect(s.run("return RAN[1]")).toBe("loot Bob Sword 75");
    expect(s.run("return QUOTE.revision")).toBe("3");
    council(s,"award");expect(s.run("return #RAN")).toBe("2");
  });
  it("keeps main spec above off-spec, discounts once, and retains the awarded quote", () => {
    const s=preset();
    s.run('NS.council.startPriority("Gloves",75,30); NS.council.addResponse("Ann","want"); NS.council.addResponse("Bob","os")');
    council(s,"close");expect(s.run("return #RAN")).toBe("0");
    council(s,"award");expect(s.run("return RAN[1]")).toBe("loot Ann Gloves 75");
    s.run('NS.council.startPriority("Gloves",75,30); NS.council.addResponse("Bob","os")');
    council(s,"award");expect(s.run("return RAN[3]")).toBe("loot Bob Gloves 38");
    expect(s.run("return QUOTE.finalGp")).toBe("38");expect(s.run("return QUOTE.response")).toBe("offspec");
  });
});

describe("plain priority loot with exactly the same PR", () => {
  function plain(channel: "RAID" | "TEST" = "RAID") {
    const s = withCouncil(channel);
    s.run(`DB = {}; NS.getDb = function() return DB end; TIMERS = {}; C_Timer = { After = function(_, fn) TIMERS[#TIMERS + 1] = fn end }`);
    s.load("Modules/LootRoll.lua");
    s.run(`PR.Ann = 9; NS.council.startPriority("Sword", 75, 30); NS.council.addResponse("Bob", "want"); NS.council.addResponse("Ann", "want"); NS.council.addResponse("Cy", "want")`);
    return s;
  }
  it("rolls between the tied players instead of paying the fastest click, then awards the winner by itself", () => {
    const s = plain();
    council(s, "close");
    expect(s.run("return #RAN")).toBe("0");
    expect(s.run(`return table.concat(NS.council.current.tiePlayers, ",") .. "|" .. NS.council.headText()`)).toMatch(/^(Ann,Bob|Bob,Ann)\|.*rolling, 30s left/);
    council(s, "award"); // the roll is on: nothing is handed out early
    expect(s.run("return #RAN")).toBe("0");
    s.run(`NS.lootRoll.receive("Cy", 99, 1, 100); NS.lootRoll.receive("Bob", 20, 1, 100); NS.lootRoll.receive("Ann", 80, 1, 100)`);
    expect(s.run(`return RAN[1] .. "|" .. RAN[2] .. "|" .. tostring(NS.council.current)`)).toBe("loot Ann Sword 75|gp Ann 75 Priority: Sword|nil");
  });
  it("rolls again after nobody rolled, and an officer can still name somebody", () => {
    const s = plain();
    council(s, "close");
    s.run(`local t = TIMERS; TIMERS = {}; for _, fn in ipairs(t) do fn() end`);
    expect(s.run("return tostring(NS.lootRoll.session) .. #RAN")).toBe("nil0");
    council(s, "award");
    expect(s.run("return tostring(NS.lootRoll.session ~= nil) .. #RAN")).toBe("true0");
    council(s, "award Cy 10");
    expect(s.run("return RAN[1] .. tostring(NS.lootRoll.session)")).toBe("loot Cy Sword 10nil");
  });
  it("still awards at once when one player is ahead, and in a test raid", () => {
    const s = plain();
    s.run(`PR.Ann = 12`);
    council(s, "close");
    expect(s.run("return RAN[1]")).toBe("loot Ann Sword 75");
    s.close();
    const test = plain("TEST");
    council(test, "close");
    expect(test.run("return #RAN")).toBe("2");
  });
});

describe("Council.lua officer side", () => {
  it("refuses outside a group and for non-officers", () => {
    let s = withCouncil("NONE");
    council(s, "start Sword");
    expect(s.run("return tostring(NS.council.current)")).toBe("nil");
    s.close();
    s = withCouncil("RAID", false);
    council(s, "start Sword");
    expect(s.run("return tostring(NS.council.current)")).toBe("nil");
  });

  it("opens with one raid message and one raid chat line", () => {
    const s = withCouncil("RAID");
    council(s, "start Big Sword 45");
    expect(s.run("return NS.council.current.item")).toBe("Big Sword");
    expect(s.run("return NS.council.current.seconds")).toBe("45");
    expect(s.run("return #SENT")).toBe("2");
    expect(s.run("return tostring(SENT[1]:match('^ADDON:RAID:nil:OPEN|%d+|45|Big Sword$') ~= nil)")).toBe("true");
  });

  it("ranks BiS above upgrade above off-spec, then by PR, and leaves passes out", () => {
    const s = withCouncil("RAID");
    council(s, "start Sword");
    s.run(`NS.council.addResponse("Ann", "os")`);
    s.run(`NS.council.addResponse("Bob", "up")`);
    s.run(`NS.council.addResponse("Cy", "bis")`);
    s.run(`NS.council.addResponse("Dee", "up")`); // no standing: PR 0, after Bob
    s.run(`NS.council.addResponse("Eve", "pass")`);
    expect(order(s)).toBe("Cy:bis,Bob:up,Dee:up,Ann:os");
    expect(s.run("return tostring(NS.council.statusText():match('1 passed') ~= nil)")).toBe("true");
  });

  it("puts a player who soft-reserved the item first and says so", () => {
    const s = withCouncil("RAID");
    s.run(`NS.reserve = { isReserved = function(name) return name == "Cy" end }`);
    council(s, "start Sword");
    s.run(`NS.council.addResponse("Bob", "bis")`);
    s.run(`NS.council.addResponse("Cy", "os")`);
    expect(order(s)).toBe("Cy:os,Bob:bis");
    expect(s.run("return tostring(NS.council.statusText():match('reserved') ~= nil)")).toBe("true");
  });

  it("takes a changed answer instead of a second one", () => {
    const s = withCouncil("RAID");
    council(s, "start Sword");
    s.run(`NS.council.addResponse("Ann", "os")`);
    s.run(`NS.council.addResponse("Ann", "bis")`);
    expect(order(s)).toBe("Ann:bis");
  });

  it("takes answers from addon messages and whispers, and confirms them", () => {
    const s = withCouncil("RAID");
    council(s, "start Sword");
    const id = s.run("return NS.council.current.id");
    addon(s, "Ann-Realm", `RESP|${id}|bis|Old Blade (60)`);
    whisper(s, "Bob-Realm", "Upgrade");
    whisper(s, "Cy", "OS");
    whisper(s, "Cy", "give it to me please");
    addon(s, "Dee", "RESP|999|bis|"); // another session
    expect(order(s)).toBe("Ann:bis,Bob:up,Cy:os");
    expect(s.run("return NS.council.ranked()[1].gear")).toBe("Old Blade (60)");
    expect(count(s, "^ADDON:WHISPER:Ann%-Realm:ACK|")).toBe("1");
    expect(count(s, "^CHAT:WHISPER:Bob%-Realm:")).toBe("1");
  });

  it("closes with nobody, then clears the session", () => {
    const s = withCouncil("RAID");
    council(s, "start Sword");
    council(s, "close");
    expect(s.run("return tostring(NS.council.current)")).toBe("nil");
  });

  it("awards the top pick with the normal loot command, for 0 GP", () => {
    const s = withCouncil("RAID");
    council(s, "start |cffa335ee|Hitem:1234|h[Big Sword]|h|r");
    s.run(`NS.council.addResponse("Ann", "up")`);
    s.run(`NS.council.addResponse("Bob", "bis")`);
    council(s, "award");
    expect(s.run("return #RAN")).toBe("1");
    expect(s.run("return RAN[1]")).toBe("loot Bob Big Sword 0");
    expect(s.run("return tostring(NS.council.current)")).toBe("nil");
    expect(s.run("return tostring(SENT[#SENT - 1]:match('AWARD|%d+|Bob$') ~= nil)")).toBe("true");
  });

  it("awards a named player and charges GP when a price is given", () => {
    const s = withCouncil("RAID");
    council(s, "start Sword");
    s.run(`NS.council.addResponse("Ann", "up")`);
    council(s, "award Cy 15");
    expect(s.run("return RAN[1]")).toBe("loot Cy Sword 15");
    expect(s.run("return RAN[2]")).toBe("gp Cy 15 Council: Sword");
  });

  it("does not guess a winner when nobody answered", () => {
    const s = withCouncil("RAID");
    council(s, "start Sword");
    council(s, "award");
    expect(s.run("return #RAN")).toBe("0");
  });

  it("cancels without awarding", () => {
    const s = withCouncil("RAID");
    council(s, "start Sword");
    s.run(`NS.council.addResponse("Ann", "bis")`);
    council(s, "cancel");
    expect(s.run("return tostring(NS.council.current)")).toBe("nil");
    expect(s.run("return #RAN")).toBe("0");
  });

  it("runs alone in a test raid: fake answers, award, nothing sent", () => {
    const s = withCouncil("TEST");
    council(s, "start Sword");
    s.run("NS.simulateCouncil()");
    council(s, "award");
    expect(s.run("return #RAN")).toBe("1");
    expect(s.run("return RAN[1]:sub(1, 5)")).toBe("loot ");
    expect(s.run("return #SENT")).toBe("0");
  });
});

describe("Council.lua raider side", () => {
  it("shows pending priority answers until the host confirms, and ignores stale or foreign ACKs", () => {
    const s = withCouncil("RAID", false);
    addon(s, "Boss", "OPENP|55|60|20|Sword");
    council(s, "want");
    expect(s.run("return NS.council.incoming.pending")).toBe("want");
    expect(s.run("return tostring(NS.council.incoming.mine)")).toBe("nil");
    addon(s, "Rando", "ACK|55|want");
    expect(s.run("return tostring(NS.council.incoming.mine)")).toBe("nil");
    council(s, "os");
    addon(s, "Boss", "ACK|55|want");
    expect(s.run("return NS.council.incoming.pending")).toBe("os");
    addon(s, "Boss", "ACK|55|os");
    expect(s.run("return tostring(NS.council.incoming.pending)")).toBe("nil");
    expect(s.chat()).toContain("Answer confirmed: Off-spec for Sword.");
    addon(s, "Boss", "ACK|55|os");
    expect(s.chat().filter(x => x.includes("Answer confirmed:"))).toHaveLength(1);
  });

  it("reports a failed queue attempt without claiming the answer was accepted", () => {
    const s = withCouncil("RAID", false);
    addon(s, "Boss", "OPENP|55|60|20|Sword");
    s.run("NS.comm.send = function() return false end");
    council(s, "want");
    expect(s.chat()).toContain("Could not send your answer. Please try again.");
    expect(s.run("return tostring(NS.council.incoming.pending)")).toBe("nil");
  });

  it("shows the popup for an officer's session and ignores anyone else", () => {
    const s = withCouncil("RAID", false);
    addon(s, "Rando", "OPEN|55|60|Sword");
    expect(s.run("return tostring(NS.council.incoming)")).toBe("nil");
    addon(s, "Boss", "OPEN|55|60|Sword");
    expect(s.run("return NS.council.incoming.item")).toBe("Sword");
  });

  it("sends the chosen answer to the officer and keeps the confirmation", () => {
    const s = withCouncil("RAID", false);
    addon(s, "Boss", "OPEN|55|60|Sword");
    s.run(`NS.commandHandlers["council"]({ "up" })`);
    expect(s.run("return SENT[1]")).toBe("ADDON:WHISPER:Boss:RESP|55|up|");
    addon(s, "Boss", "ACK|55|up");
    expect(s.run("return NS.council.incoming.mine")).toBe("up");
  });

  it("closes and clears the popup on award", () => {
    const s = withCouncil("RAID", false);
    addon(s, "Boss", "OPEN|55|60|Sword");
    addon(s, "Boss", "AWARD|55|Me");
    expect(s.run("return tostring(NS.council.incoming)")).toBe("nil");
    expect(s.run("return CHAT_LOG[#CHAT_LOG]")).toBe("You got Sword.");
  });

  it("does nothing while the module is off", () => {
    const s = withCouncil("RAID", false);
    s.run(`NS.moduleActive = function() return false end`);
    addon(s, "Boss", "OPEN|55|60|Sword");
    expect(s.run("return tostring(NS.council.incoming)")).toBe("nil");
  });
});

describe("Council.lua EPGP priority", () => {
  it("opens at a set price, with its own message and chat line", () => {
    const s = withCouncil("RAID");
    council(s, "priority 250 Big Sword 45");
    expect(s.run("return NS.council.current.kind")).toBe("priority");
    expect(s.run("return NS.council.current.price")).toBe("250");
    expect(s.run("return tostring(SENT[1]:match('^ADDON:RAID:nil:OPENP|%d+|45|250|Big Sword$') ~= nil)")).toBe("true");
    expect(s.run("return SENT[2]")).toContain("costs 250 GP");
  });

  it("wants it or passes only, and ranks by PR alone", () => {
    const s = withCouncil("RAID");
    council(s, "priority 250 Sword");
    s.run(`NS.council.addResponse("Ann", "want")`);
    s.run(`NS.council.addResponse("Cy", "want")`);
    s.run(`NS.council.addResponse("Bob", "want")`);
    s.run(`NS.council.addResponse("Dee", "bis")`); // a council answer: not taken
    s.run(`NS.council.addResponse("Eve", "pass")`);
    expect(order(s)).toBe("Bob:want,Ann:want,Cy:want");
  });

  it("uses the core's own pool for PR when the loot module says so", () => {
    const s = withCouncil("RAID");
    s.run(`NS.loot = { prFor = function(name) return ({ Ann = 9, Bob = 2 })[name] or 0 end }`);
    council(s, "priority 100 Sword");
    s.run(`NS.council.addResponse("Ann", "want")`);
    s.run(`NS.council.addResponse("Bob", "want")`);
    expect(order(s)).toBe("Ann:want,Bob:want");
  });

  it("awards the highest PR by itself when time is up, and charges the set price", () => {
    const s = withCouncil("RAID");
    council(s, "priority 250 Sword");
    s.run(`NS.council.addResponse("Ann", "want")`);
    s.run(`NS.council.addResponse("Bob", "want")`);
    council(s, "close");
    expect(s.run("return RAN[1]")).toBe("loot Bob Sword 250");
    expect(s.run("return RAN[2]")).toBe("gp Bob 250 Priority: Sword");
    expect(s.run("return tostring(NS.council.current)")).toBe("nil");
    expect(s.run("return tostring(SENT[#SENT - 1]:match('AWARD|%d+|Bob$') ~= nil)")).toBe("true");
    expect(s.run("return SENT[#SENT]")).toContain("Sword goes to Bob for 250 GP.");
  });

  it("does nothing when nobody wants it", () => {
    const s = withCouncil("RAID");
    council(s, "priority 250 Sword");
    s.run(`NS.council.addResponse("Eve", "pass")`);
    council(s, "close");
    expect(s.run("return #RAN")).toBe("0");
    expect(s.run("return tostring(NS.council.current)")).toBe("nil");
  });

  it("takes whispers from players without the addon", () => {
    const s = withCouncil("RAID");
    council(s, "priority 250 Sword");
    whisper(s, "Ann-Realm", "want");
    whisper(s, "Cy", "bis");
    expect(order(s)).toBe("Ann:want");
  });

  it("needs a price, and officers only", () => {
    const s = withCouncil("RAID");
    council(s, "priority Sword");
    expect(s.run("return tostring(NS.council.current)")).toBe("nil");
    const m = withCouncil("RAID", false);
    council(m, "priority 250 Sword");
    expect(m.run("return tostring(NS.council.current)")).toBe("nil");
  });

  it("a priority popup opens for an officer's OPENP and the answer goes back", () => {
    const s = withCouncil("RAID", false);
    s.run(`NS.isOfficerName = function(n) return n == "Boss" end`);
    s.run(`fire_event("CHAT_MSG_ADDON", "GuildedLC", "OPENP|55|45|250|Sword", "RAID", "Rando")`);
    expect(s.run("return tostring(NS.council.incoming)")).toBe("nil");
    s.run(`fire_event("CHAT_MSG_ADDON", "GuildedLC", "OPENP|55|45|250|Sword", "RAID", "Boss")`);
    expect(s.run("return NS.council.incoming.kind .. ':' .. NS.council.incoming.price")).toBe("priority:250");
    s.run(`NS.commandHandlers["council"]({ "want" })`);
    expect(s.run("return SENT[1]")).toBe("ADDON:WHISPER:Boss:RESP|55|want|");
  });
});

describe("Council.lua rolls in chat", () => {
  // Bob already won a main-spec item in this raid. The real roll reader is Core.lua's (loot-roll.test.ts covers it).
  function rolls(channel: "RAID" | "TEST" = "RAID") {
    const s = withCouncil(channel);
    s.run(`PLUS = { Bob = 1 }; NS.loot = { plusOnes = function(name) return PLUS[name] or 0 end }; NS.getDb = function() return nil end
      NS.isSecret = function(text) return text == "SECRET" end
      NS.parseRoll = function(text) local who, v, lo, hi = string.match(text, "^(%S+) rolls (%d+) %((%d+)%-(%d+)%)$"); return who, tonumber(v), tonumber(lo), tonumber(hi) end
      STARTED = {}; NS.lootRoll = { start = function(players, _, onWinner) STARTED[#STARTED + 1] = table.concat(players, ","); DONE = onWinner; return true end }
      NS.runCommand = function(line) RAN[#RAN + 1] = line .. "|" .. tostring(NS.lootAwardResponse) end
      NS.commandHandlers["rolls"]({ "Big", "Sword" })`);
    return s;
  }
  const roll = (s: LuaSession, name: string, value: number, high = 100) => s.run(`fire_event("CHAT_MSG_SYSTEM", "${name} rolls ${value} (1-${high})")`);

  it("asks once, for 30 seconds unless told otherwise, and tells the raiders' addons", () => {
    const s = rolls();
    expect(s.run("return SENT[1]")).toMatch(/^ADDON:RAID:nil:ROLL\|\d+\|30\|Big Sword$/);
    expect(s.run("return #SENT .. SENT[2]")).toBe("2CHAT:RAID:nil:[Guilded] Big Sword: /roll 100 main spec, /roll 99 off-spec (30s).");
    council(s, "cancel");
    s.run(`NS.commandHandlers["rolls"]({ "Sword", "45" })`);
    expect(s.run("return NS.council.current.item .. NS.council.current.seconds")).toBe("Sword45");
  });

  it("lists main spec first, then the fewest +1, then the highest roll, and keeps the first roll of each player", () => {
    const s = rolls();
    roll(s, "Dee", 98, 99); roll(s, "Bob", 100); roll(s, "Ann", 12); roll(s, "Cy", 60); roll(s, "Ann", 99);
    roll(s, "Stranger", 100); roll(s, "Ann", 7, 10); // not in the raid; not a loot roll
    expect(order(s)).toBe("Cy:want,Ann:want,Bob:want,Dee:os");
    expect(s.run("return NS.council.statusText()")).toContain("1. Cy  main spec, rolled 60  - +0");
    expect(s.chat().filter((line) => line.includes("Ann rolled again: the first roll counts."))).toHaveLength(1); // once, to the officer
    council(s, "close");
    expect(s.chat().join()).toContain("Big Sword: Cy is first (main spec, +0, rolled 60).");
    expect(s.run("return SENT[#SENT]")).toContain("CLOSE|"); // nothing in chat before the award
    roll(s, "Dee", 100); // too late
    council(s, "award");
    expect(s.run(`return table.concat(RAN, ";")`)).toBe("loot Cy Big Sword 0|main");
    expect(s.run("return SENT[#SENT]")).toBe("CHAT:RAID:nil:[Guilded] Big Sword goes to Cy: 60 main spec, now at +0");
    expect(s.run("return tostring(NS.lootAwardResponse)")).toBe("nil");
  });

  it("tells the officer who typed another roll, and does not count it", () => {
    const s = rolls();
    roll(s, "Ann", 7, 10); roll(s, "Ann", 9, 10);
    expect(s.chat().filter((line) => line.includes("Ann rolled 1-10: not counted. It is /roll 100 or /roll 99."))).toHaveLength(1);
    roll(s, "Ann", 44);
    expect(order(s)).toBe("Ann:want");
  });

  it("any main-spec roll beats every off-spec roll, also with a +1; a +1 is behind, never blocked", () => {
    const s = rolls();
    roll(s, "Dee", 99, 99); roll(s, "Bob", 2);
    expect(order(s)).toBe("Bob:want,Dee:os");
    council(s, "close"); council(s, "award");
    expect(s.run("return RAN[1]")).toBe("loot Bob Big Sword 0|main");
    s.run(`PLUS.Bob = 2; NS.commandHandlers["rolls"]({ "Ring" })`);
    roll(s, "Dee", 40, 99);
    council(s, "award");
    expect(s.run("return RAN[2] .. SENT[#SENT]")).toBe("loot Dee Ring 0|offspecCHAT:RAID:nil:[Guilded] Ring goes to Dee: 40 off-spec");
  });

  it("an item handed to somebody who did not roll, or passed, is not a +1", () => {
    const s = rolls();
    roll(s, "Bob", 50); addon(s, "Bob", `RESP|${s.run("return NS.council.current.id")}|pass|`); roll(s, "Ann", 3);
    expect(order(s)).toBe("Ann:want");
    roll(s, "Bob", 90); // passed after rolling: the first roll was the one
    expect(order(s)).toBe("Ann:want");
    council(s, "award Zed"); // the enchanter
    expect(s.run("return RAN[1]")).toBe("loot Zed Big Sword 0|other");
    expect(s.run("return SENT[#SENT]")).toContain("Big Sword goes to Zed. (no +1)");
  });

  it("counts a pass pressed by mistake as no roll yet, and takes no whispered answer", () => {
    const s = rolls();
    addon(s, "Ann", `RESP|${s.run("return NS.council.current.id")}|pass|`); whisper(s, "Cy", "want"); whisper(s, "Dee", "os");
    expect(order(s)).toBe("");
    roll(s, "Ann", 30);
    expect(order(s)).toBe("Ann:want");
  });

  it("is a raid warning when the officer may give one", () => {
    const s = rolls();
    council(s, "cancel");
    s.run(`function UnitIsGroupAssistant(u) return u == "player" end; NS.commandHandlers["rolls"]({ "Ring" })`);
    expect(s.run("return SENT[#SENT]")).toBe("CHAT:RAID_WARNING:nil:[Guilded] Ring: /roll 100 main spec, /roll 99 off-spec (30s).");
  });

  it("rolls again only between players who are exactly level", () => {
    const s = rolls();
    roll(s, "Ann", 60); roll(s, "Cy", 60); roll(s, "Dee", 59);
    council(s, "close");
    expect(s.run("return STARTED[1]")).toMatch(/^(Ann,Cy|Cy,Ann)$/);
    council(s, "award");
    expect(s.run("return #RAN")).toBe("0");
    s.run(`DONE("Ann")`);
    council(s, "award");
    expect(s.run("return RAN[1]")).toBe("loot Ann Big Sword 0|main");
  });

  it("asks the raiders' addons for the rolls when the game hides the chat, and lists them", () => {
    const s = rolls();
    const id = s.run("return NS.council.current.id");
    roll(s, "Ann", 12);
    addon(s, "Cy", `ROLLED|${id}|want|99`); // chat can be read: only what the raid sees counts
    expect(order(s)).toBe("Ann:want");
    s.run(`fire_event("CHAT_MSG_SYSTEM", "SECRET")`);
    expect(s.run("return SENT[#SENT]")).toBe(`ADDON:RAID:nil:HIDDEN|${id}`);
    expect(order(s)).toBe("Cy:want,Ann:want"); // Cy's was kept aside
    addon(s, "Dee", `ROLLED|${id}|os|0`); addon(s, "Ann", `ROLLED|${id}|want|100`); addon(s, "Stranger", `ROLLED|${id}|want|100`);
    expect(s.run("return NS.council.statusText()")).toContain("1. Cy  main spec, rolled 99  - +0, from their addon");
    expect(s.run("return NS.council.statusText()")).toContain("3. Dee  off-spec, roll hidden  - +0, from their addon");
    council(s, "close"); council(s, "award"); // others may have rolled without the addon: the officer looks
    expect(s.run("return #RAN .. tostring(NS.council.current.eligibleWinner)")).toBe("0nil");
    council(s, "award Cy");
    expect(s.run("return RAN[1]")).toBe("loot Cy Big Sword 0|main");
  });

  it("never leaves the officer with an empty list and no reason", () => {
    const s = rolls();
    expect(s.run("return NS.council.emptyText()")).toBe("No rolls yet.");
    s.run(`fire_event("CHAT_MSG_SYSTEM", "SECRET")`);
    expect(s.run("return NS.council.emptyText()")).toContain("The game hides rolls from addons right now.");
  });

  it("the officer rolls from the same popup, once", () => {
    const s = rolls();
    s.run(`TYPED = {}; function RandomRoll(a, b) TYPED[#TYPED + 1] = a .. "-" .. b end; NS.playerName = function() return "Ann" end
      NS.commandHandlers["council"]({ "os" }); NS.commandHandlers["council"]({ "want" })`);
    expect(s.run(`return table.concat(TYPED, ",")`)).toBe("1-99");
    roll(s, "Ann", 71, 99);
    expect(order(s) + s.run("return NS.council.incoming.rolled")).toBe("Ann:os71");
  });

  it("a raider's popup types the roll, and reports it only when the officer cannot read the chat", () => {
    const s = withCouncil("RAID", false);
    s.run(`TYPED, TIMERS = {}, {}; function RandomRoll(a, b) TYPED[#TYPED + 1] = a .. "-" .. b end; C_Timer = { After = function(_, fn) TIMERS[#TIMERS + 1] = fn end }
      NS.isSecret = function(text) return text == "SECRET" end
      NS.parseRoll = function(text) local who, v, lo, hi = string.match(text, "^(%S+) rolls (%d+) %((%d+)%-(%d+)%)$"); return who, tonumber(v), tonumber(lo), tonumber(hi) end`);
    addon(s, "Ann", "ROLL|77|30|Sword"); // no officer
    expect(s.run("return tostring(NS.council.incoming)")).toBe("nil");
    addon(s, "Boss", "ROLL|77|30|Sword");
    council(s, "want");
    expect(s.run(`return table.concat(TYPED, ",") .. #SENT`)).toBe("1-1000");
    roll(s, "Me", 64);
    addon(s, "Bob", "HIDDEN|77");
    expect(s.run("return #SENT")).toBe("0");
    addon(s, "Boss", "HIDDEN|77"); addon(s, "Boss", "HIDDEN|77");
    expect(s.run("return #SENT .. SENT[1]")).toBe("1ADDON:WHISPER:Boss:ROLLED|77|want|64");
    // The next item, with the chat hidden from this player too: the roll goes over without its number.
    addon(s, "Boss", "ROLL|78|30|Ring");
    council(s, "os");
    s.run(`fire_event("CHAT_MSG_SYSTEM", "SECRET"); for _, fn in ipairs(TIMERS) do fn() end`);
    expect(s.run("return SENT[#SENT]")).toBe("ADDON:WHISPER:Boss:ROLLED|78|os|0");
  });

  it("says once when the game hides the chat, and then waits for a name instead of closing the item", () => {
    const s = rolls();
    s.run(`fire_event("CHAT_MSG_SYSTEM", "SECRET"); fire_event("CHAT_MSG_SYSTEM", "SECRET")`);
    expect(s.chat().filter((line) => line.includes("hides chat from addons"))).toHaveLength(1);
    council(s, "close"); council(s, "award");
    expect(s.run("return #RAN .. tostring(NS.council.current ~= nil)")).toBe("0true");
    council(s, "award Cy");
    expect(s.run("return RAN[1]")).toBe("loot Cy Big Sword 0|other");
  });

  it("does not open while a roll-off runs: one /roll must not count twice", () => {
    const s = withCouncil("RAID");
    s.run(`NS.lootRoll = { session = {} }; NS.commandHandlers["rolls"]({ "Sword" })`);
    expect(s.run("return tostring(NS.council.current)")).toBe("nil");
  });
});

describe("Council.lua, opened by an officer on 10.4.0 or older", () => {
  it("a player's popup says MS > OS instead of a price", () => {
    const s = withCouncil("RAID", false);
    addon(s, "Boss", "OPENP|77|60|0|Sword");
    addon(s, "Someone", "MSOS|77");
    expect(s.run("return NS.council.incoming.kind")).toBe("priority");
    addon(s, "Boss", "MSOS|77");
    expect(s.run("return NS.council.incoming.kind")).toBe("msos");
    expect(s.run("return GuildedCouncilPopup and 'ok' or 'ok'")).toBe("ok");
  });
});
