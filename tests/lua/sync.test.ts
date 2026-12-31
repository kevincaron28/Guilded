import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

function withSync(): LuaSession {
  session = newLuaSession();
  session.run(`
    GetAddOnMetadata = function() return "2.0.0" end
    DB = {}
    NS = {
      isSecret = function() return false end,
      normalizeName = function(n) return (string.gsub(string.match(n, "^([^%-]+)") or n, "^%l", string.upper)) end,
      playerName = function() return "Kev" end,
      isOfficer = function() return false end, isOfficerName = function() return false end,
      getDb = function() return DB end,
      message = function(text) CHAT_LOG = CHAT_LOG or {}; CHAT_LOG[#CHAT_LOG + 1] = text end,
      commandHandlers = {}, commandHelp = {}
    }
  `);
  session.load("Modules/Sync.lua");
  return session;
}

describe("Sync.lua", () => {
  it("/guilded peers lists who runs which version and who is older", () => {
    const s = withSync();
    s.run(`
      fire_event("PLAYER_ENTERING_WORLD")
      fire_event("CHAT_MSG_ADDON", "GuildedSync", "VERSION|1.5.0", "GUILD", "Amy-Realm")
      fire_event("CHAT_MSG_ADDON", "GuildedSync", "VERSION|2.0.0", "GUILD", "Bob-Realm")
      NS.commandHandlers["peers"]({})
    `);
    const text = s.chat().join("\n");
    expect(text).toContain("2 addon user(s) seen");
    expect(text).toContain("Amy 1.5.0 (older)");
    expect(text).toContain("Bob 2.0.0");
    expect(text).toContain("you run 2.0.0, 1 older");
  });

  it("ignores message kinds it does not know", () => {
    const s = withSync();
    s.run(`fire_event("PLAYER_ENTERING_WORLD"); fire_event("CHAT_MSG_ADDON", "GuildedSync", "FUTURE|whatever|1|2", "GUILD", "Amy-Realm"); NS.commandHandlers["peers"]({})`);
    expect(s.chat().join("\n")).toContain("No guildmate with the addon has announced a version");
  });
});

describe("why there is no standing", () => {
  it("names the real reason instead of always blaming the link", () => {
    const s = withSync();
    s.run(`fire_event("PLAYER_ENTERING_WORLD")`);
    // Nothing arrived yet.
    expect(s.run(`return NS.standingProblem("Ray")`)).toBe("none");
    expect(s.run(`return NS.standingProblemText("Ray")`)).toContain("have not arrived yet");
    // Arrived, but the bot had nobody linked when it wrote them.
    s.run(`DB.standings = { updatedAt = "2026-09-26T00:00:00Z", baseGp = 0, players = {} }`);
    expect(s.run(`return NS.standingProblem("Ray")`)).toBe("empty");
    expect(s.run(`return NS.standingProblemText("Ray")`)).toContain("no linked characters yet");
    // Arrived with others, but not this character.
    s.run(`DB.standings.players = { Amy = { ep = 10, gp = 0, pr = 1 } }`);
    expect(s.run(`return NS.standingProblem("Ray")`)).toBe("missing");
    expect(s.run(`return NS.standingProblemText("Ray")`)).toContain("Ray is not linked to a Discord member yet");
    expect(s.run(`return tostring(NS.standingProblem("Amy"))`)).toBe("nil");
  });
});

describe("module requests are rate limited", () => {
  it("answers one requester once, then waits for the cooldown", () => {
    const s = withSync();
    s.run(`
      NS.isOfficer = function() return true end
      NS.getSettings = function() return { guildModules = { updatedAt = 50, by = "Kev", off = {} } } end
      SENT = 0; TARGETS = {}
      C_ChatInfo = { RegisterAddonMessagePrefix = function() end, SendAddonMessage = function(_, text, _, target) if string.find(text, "^MODS|") then SENT = SENT + 1; TARGETS[#TARGETS + 1] = tostring(target) end end }
      fire_event("PLAYER_ENTERING_WORLD")
      for _ = 1, 4 do fire_event("CHAT_MSG_ADDON", "GuildedSync", "MODSREQ|0", "GUILD", "Amy-Realm") end
      fire_event("CHAT_MSG_ADDON", "GuildedSync", "MODSREQ|0", "GUILD", "Bob-Realm")
    `);
    expect(s.run(`return SENT`)).toBe("2");
    // The whisper goes to the sender as the game gave it (WoW Forever: never the bare first name).
    expect(s.run(`return table.concat(TARGETS, ",")`)).toBe("Amy-Realm,Bob-Realm");
  });
});

describe("item tooltip data", () => {
  it("an officer shares it in chunks and another player adopts it", () => {
    const officer = withSync();
    officer.run(`
      NS.isOfficer = function() return true end
      C_Timer = { After = function(_, fn) fn() end }
      SENT_ITEMS = {}
      C_ChatInfo = { RegisterAddonMessagePrefix = function() end, SendAddonMessage = function(_, text) if string.find(text, "^ITEM|") then SENT_ITEMS[#SENT_ITEMS + 1] = text end end }
      DB.standings = { updatedAt = "2026-09-26T00:00:00Z", baseGp = 0, players = { Amy = { ep = 10, gp = 5, pr = 2 } } }
      DB.items = { updatedAt = "2026-09-26T00:00:00Z", list = {
        ["thunderfury blessed blade of the windseeker"] = { gp = 120, n = 3, wn = 5, wish = { { "Amy", 1 }, { "Bob", 2 } } },
        ["some ring"] = { gp = nil, n = 0, wn = 1, wish = { { "Cy", 3 } } }
      } }
      fire_event("PLAYER_ENTERING_WORLD")
      fire_event("CHAT_MSG_ADDON", "GuildedSync", "STANDREQ|0", "GUILD", "Amy-Realm")
    `);
    const count = Number(officer.run(`return #SENT_ITEMS`));
    expect(count).toBeGreaterThan(0);
    const messages = JSON.parse(officer.run(`local out = {}; for i, m in ipairs(SENT_ITEMS) do out[i] = string.format("%q", m) end; return "[" .. table.concat(out, ",") .. "]"`)) as string[];
    officer.close();

    const member = withSync();
    member.run(`NS.isOfficerName = function() return true end; fire_event("PLAYER_ENTERING_WORLD")`);
    for (const message of messages) member.run(`fire_event("CHAT_MSG_ADDON", "GuildedSync", ${JSON.stringify(message)}, "GUILD", "Kevin-Realm")`);
    expect(member.run(`return DB.items.list["some ring"].wish[1][1] .. DB.items.list["some ring"].wish[1][2]`)).toBe("Cy3");
    expect(member.run(`local i = DB.items.list["thunderfury blessed blade of the windseeker"]; return i.gp .. "/" .. i.n .. "/" .. i.wn .. "/" .. #i.wish`)).toBe("120/3/5/2");
  });

  it("ignores item data from someone outside the guild", () => {
    const s = withSync();
    s.run(`fire_event("PLAYER_ENTERING_WORLD"); fire_event("CHAT_MSG_ADDON", "GuildedSync", "ITEM|2026-09-26T00:00:00Z|1|1|some ring~~0~1~Cy:3", "GUILD", "Pug-Realm")`);
    expect(s.run(`return tostring(DB.items)`)).toBe("nil");
  });

  it("reads the companion-written items file together with the standings", () => {
    const s = withSync();
    s.run(`
      GuildedStandings = { updatedAt = "2026-09-27T00:00:00Z", baseGp = 0, players = { { name = "Amy", ep = 10, gp = 5 } } }
      GuildedItems = { ["some ring"] = { gp = 40, n = 2, wn = 1, wish = { { "Cy", 3 } } } }
      fire_event("PLAYER_ENTERING_WORLD")
    `);
    expect(s.run(`return NS.getItemInsight("some ring").gp`)).toBe("40");
    expect(s.run(`return tostring(NS.getItemInsight("nope"))`)).toBe("nil");
  });

  it("keeps each raid core's loot system, prices and own-pool standings from the companion file", () => {
    const s = withSync();
    s.run(`
      GuildedStandings = { updatedAt = "2026-09-27T00:00:00Z", baseGp = 0, players = {} }
      GuildedLoot = {
        default = "EPGP", minimumBid = 15, values = { ["ring"] = 20 },
        cores = {
          { id = "c1", name = "Tuesday MC", mode = "PRIORITY", pool = true, reserves = 2, baseGp = 10,
            values = { ["sulfuras hand of ragnaros"] = 250, ["#19019"] = 250, ["bad"] = "x" },
            players = { { name = "amy-Realm", ep = 300, gp = 90 } },
            roster = { { name = "jaina-Realm", member = "Kev", role = "TANK", spot = "bench", backup = true }, { name = 5 }, { name = "Bob", spot = "odd" } } },
        }
      }
      fire_event("PLAYER_ENTERING_WORLD")
    `);
    expect(s.run(`return NS.getLootRules().default`)).toBe("EPGP");
    expect(s.run(`return NS.getLootRules().minimumBid`)).toBe("15");
    expect(s.run(`return NS.getLootRules().values.ring`)).toBe("20");
    const core = `NS.getLootRules().cores[1]`;
    expect(s.run(`return ${core}.name .. ":" .. ${core}.mode .. ":" .. tostring(${core}.pool) .. ":" .. ${core}.reserves`)).toBe("Tuesday MC:PRIORITY:true:2");
    expect(s.run(`return ${core}.values["sulfuras hand of ragnaros"]`)).toBe("250");
    expect(s.run(`return tostring(${core}.values.bad)`)).toBe("nil");
    expect(s.run(`return string.format("%.2f", ${core}.players.Amy.pr)`)).toBe("3.00"); // 300 / (90 + 10)
    // 4.6: no off-spec share or minimum EP in the file: 50% and none.
    expect(s.run(`return ${core}.offspec .. ":" .. ${core}.minEp`)).toBe("50:0");
    // The core's roster by character; bad rows are dropped, an unknown spot counts as main.
    expect(s.run(`local r = ${core}.roster; return #r .. "|" .. r[1].name .. ":" .. r[1].member .. ":" .. r[1].spot .. ":" .. tostring(r[1].backup) .. "|" .. r[2].name .. ":" .. r[2].spot .. ":" .. r[2].role`))
      .toBe("2|Jaina:Kev:bench:true|Bob:main:DPS");
  });

  it("keeps a core's off-spec share and minimum EP (4.6), kept in range", () => {
    const s = withSync();
    s.run(`
      GuildedStandings = { updatedAt = "2026-09-27T00:00:00Z", baseGp = 0, players = {} }
      GuildedLoot = { default = "EPGP", cores = {
        { id = "c1", name = "A", mode = "PRIORITY", offspec = 25, minEp = 100, players = {} },
        { id = "c2", name = "B", mode = "PRIORITY", offspec = 250, minEp = -5, players = {} }
      } }
      fire_event("PLAYER_ENTERING_WORLD")
    `);
    expect(s.run(`local c = NS.getLootRules().cores; return c[1].offspec .. ":" .. c[1].minEp .. "|" .. c[2].offspec .. ":" .. c[2].minEp`)).toBe("25:100|100:0");
  });

  it("uses the method the file names over the mode kept for older addons", () => {
    const s = withSync();
    s.run(`
      GuildedStandings = { updatedAt = "2026-09-27T00:00:00Z", baseGp = 0, players = {} }
      GuildedLoot = { default = "COUNCIL", defaultMethod = "MS_OS_PLUS1", cores = {
        { id = "c1", name = "A", mode = "COUNCIL", method = "MS_OS_PLUS1", players = {} }, { id = "c2", name = "B", mode = "COUNCIL", method = "ODD", players = {} } } }
      fire_event("PLAYER_ENTERING_WORLD")
    `);
    expect(s.run(`local r = NS.getLootRules(); return r.default .. "|" .. r.cores[1].mode .. "|" .. r.cores[2].mode`)).toBe("MS_OS_PLUS1|MS_OS_PLUS1|COUNCIL");
  });

  it("has no loot rules when the file carries none", () => {
    const s = withSync();
    s.run(`GuildedStandings = { updatedAt = "2026-09-27T00:00:00Z", baseGp = 0, players = {} }; fire_event("PLAYER_ENTERING_WORLD")`);
    expect(s.run(`return tostring(NS.getLootRules())`)).toBe("nil");
  });
});

describe("standings chunk reassembly", () => {
  it("rejects an out-of-range chunk index instead of completing an incomplete snapshot", () => {
    const s = withSync();
    s.run(`NS.isOfficerName = function() return true end; fire_event("PLAYER_ENTERING_WORLD")`);
    // total says 2; an out-of-range index 3 arrives first. Without the bound, this
    // would still count toward "2 received" once index 1 arrives, and the snapshot
    // would complete with index 2 (never sent) missing.
    s.run(`fire_event("CHAT_MSG_ADDON", "GuildedSync", "STAND|2026-09-26T00:00:00Z|0|3|2|Bad:1:1", "GUILD", "Amy-Realm")`);
    s.run(`fire_event("CHAT_MSG_ADDON", "GuildedSync", "STAND|2026-09-26T00:00:00Z|0|1|2|Amy:10:5", "GUILD", "Amy-Realm")`);
    expect(s.run(`return tostring(DB.standings)`)).toBe("nil");
    // The real chunk 2 now arrives and the snapshot completes correctly.
    s.run(`fire_event("CHAT_MSG_ADDON", "GuildedSync", "STAND|2026-09-26T00:00:00Z|0|2|2|Bob:4:2", "GUILD", "Amy-Realm")`);
    expect(s.run(`return DB.standings.players.Amy.ep`)).toBe("10");
    expect(s.run(`return DB.standings.players.Bob.ep`)).toBe("4");
  });

  it("ignores a chunk that disagrees with the in-progress snapshot's total or sender", () => {
    const s = withSync();
    s.run(`NS.isOfficerName = function() return true end; fire_event("PLAYER_ENTERING_WORLD")`);
    s.run(`fire_event("CHAT_MSG_ADDON", "GuildedSync", "STAND|2026-09-26T00:00:00Z|0|1|2|Amy:10:5", "GUILD", "Amy-Realm")`);
    // Same updatedAt, but a different claimed total and a different sender: ignored
    // rather than mixed into the in-progress assembly.
    s.run(`fire_event("CHAT_MSG_ADDON", "GuildedSync", "STAND|2026-09-26T00:00:00Z|0|2|3|Bob:4:2", "GUILD", "Evil-Realm")`);
    expect(s.run(`return tostring(DB.standings)`)).toBe("nil");
    // The real second chunk from the original sender completes it correctly.
    s.run(`fire_event("CHAT_MSG_ADDON", "GuildedSync", "STAND|2026-09-26T00:00:00Z|0|2|2|Bob:4:2", "GUILD", "Amy-Realm")`);
    expect(s.run(`return DB.standings.players.Bob.ep`)).toBe("4");
  });

  it("rejects an out-of-range item chunk index the same way", () => {
    const s = withSync();
    s.run(`NS.isOfficerName = function() return true end; fire_event("PLAYER_ENTERING_WORLD")`);
    s.run(`fire_event("CHAT_MSG_ADDON", "GuildedSync", "ITEM|2026-09-26T00:00:00Z|3|2|bad~~0~0~", "GUILD", "Amy-Realm")`);
    s.run(`fire_event("CHAT_MSG_ADDON", "GuildedSync", "ITEM|2026-09-26T00:00:00Z|1|2|some ring~10~0~0~", "GUILD", "Amy-Realm")`);
    expect(s.run(`return tostring(DB.items)`)).toBe("nil");
    s.run(`fire_event("CHAT_MSG_ADDON", "GuildedSync", "ITEM|2026-09-26T00:00:00Z|2|2|other ring~20~0~0~", "GUILD", "Amy-Realm")`);
    expect(s.run(`return DB.items.list["some ring"].gp`)).toBe("10");
    expect(s.run(`return DB.items.list["other ring"].gp`)).toBe("20");
  });
});

describe("standings sharing between officers", () => {
  const officer = () => {
    const s = withSync();
    s.run(`
      NS.isOfficer = function() return true end
      NS.isOfficerName = function() return true end
      TIMERS = {}
      C_Timer = { After = function(delay, fn) TIMERS[#TIMERS + 1] = { delay = delay, fn = fn } end }
      function run_timers(max) local due = TIMERS; TIMERS = {}; for _, t in ipairs(due) do if t.delay <= max then t.fn() else TIMERS[#TIMERS + 1] = t end end end
      SENT_STAND = 0
      C_ChatInfo = { RegisterAddonMessagePrefix = function() end, SendAddonMessage = function(_, text) if string.find(text, "^STAND|") then SENT_STAND = SENT_STAND + 1 end end }
      DB.standings = { updatedAt = "2026-09-26T00:00:00Z", baseGp = 0, players = { Amy = { ep = 10, gp = 5, pr = 2 } } }
      fire_event("PLAYER_ENTERING_WORLD")
    `);
    return s;
  };

  it("answers a request a few seconds later, once, however many ask", () => {
    const s = officer();
    s.run(`
      fire_event("CHAT_MSG_ADDON", "GuildedSync", "STANDREQ|0", "GUILD", "Amy-Realm")
      fire_event("CHAT_MSG_ADDON", "GuildedSync", "STANDREQ|0", "GUILD", "Bob-Realm")
    `);
    expect(s.run("return SENT_STAND")).toBe("0");
    s.run("run_timers(6)");
    expect(s.run("return SENT_STAND")).toBe("1");
  });

  it("stays quiet when another officer is already sending the same standings", () => {
    const s = officer();
    s.run(`
      fire_event("CHAT_MSG_ADDON", "GuildedSync", "STANDREQ|0", "GUILD", "Amy-Realm")
      fire_event("CHAT_MSG_ADDON", "GuildedSync", "STAND|2026-09-26T00:00:00Z|0|1|2|Amy:10:5", "GUILD", "Other-Realm")
      run_timers(6)
    `);
    expect(s.run("return SENT_STAND")).toBe("0");
  });

  it("clears entries Discord accepted even when the standings stamp did not move", () => {
    const s = withSync();
    s.run(`
      DB.standings = { updatedAt = "2026-09-26T00:00:00Z", baseGp = 0, players = {}, from = "companion" }
      DB.epgp = { Amy = { ep = 0, gp = 0, ledger = { { id = "Kev-1800000000-1", pending = true, epAmount = 10, gpAmount = 0 } } } }
      GuildedStandings = { updatedAt = "2026-09-26T00:00:00Z", baseGp = 0, players = {} }
      GuildedLedgerAccepted = { ["addon:qg:Kev-1800000000-1"] = true }
      fire_event("PLAYER_ENTERING_WORLD")
    `);
    expect(s.run("return tostring(DB.epgp.Amy.ledger[1].pending)")).toBe("nil");
    expect(s.run('return tostring(DB.acceptedLedgerRefs["addon:qg:Kev-1800000000-1"])')).toBe("true");
  });
});

describe("store and forward of standings and item data (6.3)", () => {
  const stand = (stamp: string, ep: number) => `STAND|${stamp}|0|1|1|Amy:${ep}:5`;
  function member() {
    const s = withSync();
    s.run(`NS.isGuildMember = function(n) return n == "Bob" or n == "Cid" end
      NS.isOfficerName = function(n) return n == "Boss" end
      NS.util = { tooFarAhead = function() return false end, isoEpoch = function() return nil end }
      fire_event("PLAYER_ENTERING_WORLD")`);
    return s;
  }
  const hear = (s: LuaSession, from: string, text: string) => s.run(`fire_event("CHAT_MSG_ADDON", "GuildedSync", ${JSON.stringify(text)}, "GUILD", "${from}-Realm")`);

  it("repairs missing item data from another member without re-sending current standings", () => {
    const holder = member(), reader = member(), stamp = "2026-10-01T00:00:00Z";
    for (const s of [reader, holder]) hear(s, "Bob", stand(stamp, 10));
    hear(holder, "Bob", `ITEM|${stamp}|1|1|some ring~40~0~1~Cy:3`);
    holder.run("time = function() return 1900000000 end; C_Timer.After = function(_, fn) fn() end; SENT={}");
    reader.run("SENT={}; NS.requestGuildSnapshots()");
    expect(reader.run("return SENT[2].text")).toBe(`ITEMREQ|${stamp}`);
    hear(holder, "Cid", reader.run("return SENT[2].text"));
    expect(holder.run("return #SENT")).toBe("1");
    hear(reader, "Bob", holder.run("return SENT[1].text"));
    expect(reader.run('return NS.getItemInsight("some ring").gp')).toBe("40");
    reader.run("SENT={}; NS.requestGuildSnapshots()");
    expect(reader.run("return #SENT")).toBe("1");
  });

  it("takes newer standings and item data from any guild member, not from outsiders", () => {
    const s = member();
    hear(s, "Pug", stand("2026-10-01T00:00:00Z", 10));
    expect(s.run("return tostring(DB.standings)")).toBe("nil");
    hear(s, "Bob", stand("2026-10-01T00:00:00Z", 10));
    expect(s.run("return DB.standings.players.Amy.ep .. ':' .. tostring(DB.standings.fromOfficer)")).toBe("10:false");
    hear(s, "Cid", "ITEM|2026-10-01T00:00:00Z|1|1|some ring~40~0~1~Cy:3");
    expect(s.run(`return NS.getItemInsight("some ring").gp`)).toBe("40");
  });

  it("lets an officer correct a member's relay of the same snapshot, never the reverse", () => {
    const s = member();
    hear(s, "Bob", stand("2026-10-01T00:00:00Z", 999));
    hear(s, "Boss", stand("2026-10-01T00:00:00Z", 10));
    expect(s.run("return DB.standings.players.Amy.ep .. ':' .. tostring(DB.standings.fromOfficer)")).toBe("10:true");
    hear(s, "Cid", stand("2026-10-01T00:00:00Z", 999));
    expect(s.run("return DB.standings.players.Amy.ep")).toBe("10");
  });
});

// 10 November 2026: "GuildedSync: rejected a 259-byte message (limit 255)" x17 on the owner's PC. A STAND chunk
// carried up to 220 bytes of players behind a header of up to ~41 bytes. Every chunk now fits the 255-byte
// limit whatever the names or the stamp, and nothing is dropped.
describe("GuildedSync messages never exceed 255 bytes", () => {
  it("splits long accented standings and item lists into chunks that fit, and loses no player", () => {
    const s = withSync();
    s.run(`
      GetServerTime = function() return 1800000000 end
      NS.isOfficer = function() return true end
      NS.playerName = function() return "Kev" end
      local E = string.char(195, 169)
      local O = string.char(195, 180)
      local names = { "Crashing Shaminem", "H" .. O .. "ly Tabernak", E .. "l Chacal Daron" .. E, "Mister Cleanshot" }
      DB.epgp = {}
      for i = 1, 90 do DB.epgp[names[i % 4 + 1] .. string.rep(E, i % 7) .. i] ={ ep = 100000 + i, gp = 99999 - i, ledger = {} } end
      DB.items = { updatedAt = date("!%Y-%m-%dT%H:%M:%S.000Z", 1800000000), list = {} }
      for i = 1, 40 do DB.items.list["item:" .. (100000 + i)] = { gp = 123, n = 5, wn = 9, wish = { { "H" .. O .. "ly Tabernak", 2 }, { "Crashing Shaminem", 3 }, { "Mister Cleanshot", 1 } } } end
      SENT_TEXTS = {}
      NS.comm.send = function(prefix, text) SENT_TEXTS[#SENT_TEXTS + 1] = text; return true end
    `);
    expect(s.run(`return tostring(NS.publishLocalStandings())`)).toBe("true");
    expect(Number(s.run(`return #SENT_TEXTS`))).toBeGreaterThan(5);
    expect(s.run(`local worst = 0; for _, t in ipairs(SENT_TEXTS) do worst = math.max(worst, #t) end; return worst`)).toSatisfy((v: string) => Number(v) <= 255);
    // Every player travels: count the entries in all STAND chunks.
    expect(s.run(`local n = 0; for _, t in ipairs(SENT_TEXTS) do local body = t:match("^STAND|[^|]*|[^|]*|[^|]*|[^|]*|(.*)$"); if body then for _ in body:gmatch("[^;]+") do n = n + 1 end end end; return n`)).toBe("90");
    expect(s.run(`local n = 0; for _, t in ipairs(SENT_TEXTS) do if t:sub(1, 5) == "ITEM|" then n = n + 1 end end; return n`)).not.toBe("0");
  });
});
