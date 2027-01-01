import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { parseSavedFiles } from "../../companion/addon-files.mjs";
import { newLuaSession, type LuaSession } from "./harness.js";

// The practice raid (Modules/Practice.lua) with the whole addon on every player: an officer, two players in the group and a guildmate
// who is online but not in it. What is proven here: pretend data reaches neither the saved file, nor the companion's upload, nor anybody
// outside the group, whichever way the practice ends. The small copy of the game comes from core-raid-privacy.test.ts.
const here = dirname(fileURLToPath(import.meta.url));
const FILES = readFileSync(join(here, "..", "..", "addon", "Guilded", "Guilded.toc"), "utf8").split(/\r?\n/).map((line) => line.trim()).filter((line) => line.endsWith(".lua")).map((line) => line.replace(/\\/g, "/"));
const GAME = /const GAME = String\.raw`([\s\S]*?)\n`;/.exec(readFileSync(join(here, "core-raid-privacy.test.ts"), "utf8"))![1]!
  .replace('if k == "GetText"', 'if k == "TitleText" then return nil end\n      if k == "GetText"');

const BOSS = { name: "Boss Oakheart", rank: 1, cls: "WARRIOR" }, CORA = { name: "Cora Ironvale", rank: 4, cls: "PRIEST" }, VERA = { name: "Vera Oldroot", rank: 1, cls: "MAGE" }, OLAF = { name: "Olaf Outsider", rank: 1, cls: "ROGUE" };
const GUILD = [BOSS, CORA, VERA, OLAF];
type Person = (typeof GUILD)[number];
const SWORD = "|cffffffff|Hitem:2000:0:1|h[Plain Broadsword]|h|r";
/** Words that stand only in pretend data, and the one real item that is used in it. */
const PRETEND = ["Testalpha", "Testgolf", "Testhotel", "Testindia", "Testred", " Practice", "[TEST]", "Practice raid", "Practice boss", "Practice sword", "Plain Broadsword"];

interface Line { from: string; kind: string; channel: string; to: string; text: string }
interface Player extends Person { s: LuaSession }
let now = 0, players: Player[] = [], wire: Line[] = [];
afterEach(() => { for (const p of players) p.s.close(); players = []; wire = []; });
const q = (text: string) => JSON.stringify(text);

function login(person: Person, options: { old?: boolean; saved?: string } = {}): Player {
  const s = newLuaSession();
  s.run(`NOW = ${now}; ME = ${q(person.name)}; ONLINE = {}; GROUP_KIND, GROUP = nil, {}
    ROSTER = { ${GUILD.map((one) => `{ name = ${q(one.name)}, rank = ${one.rank}, class = "${one.cls}" }`).join(", ")} }`);
  s.run(GAME);
  s.run(String.raw`
    local seed = ${person.name.length * 7919}
    math.random = function(a, b) seed = (seed * 1103 + 12345) % 1048576; if not a then return seed / 1048576 end if not b then a, b = 1, a end return a + seed % (b - a + 1) end
    function others() local out = {}; for _, name in ipairs(GROUP) do if name ~= ME then out[#out + 1] = name end end return out end
    function who(unit)
      if unit == nil or unit == "player" then return ME end
      if unit == "NPC" then return TRADING end
      local kind, i = string.match(unit, "^(%a+)(%d+)$")
      if kind == "raid" and GROUP_KIND == "RAID" then return GROUP[tonumber(i)] end
      if kind == "party" and GROUP_KIND then return others()[tonumber(i)] end
    end
    function UnitName(unit) local name = who(unit); if name then return string.match(name, "^(%S+) (%S+)$") end return nil end
    function UnitExists(unit) return who(unit) ~= nil end
    function UnitClass() return "Class", "${person.cls}" end
    function IsInRaid() return GROUP_KIND == "RAID" end
    function IsInGroup() return GROUP_KIND ~= nil end
    function GetNumGroupMembers() return GROUP_KIND and #GROUP or 0 end
    function GetRaidRosterInfo(i) return GROUP[i] end
    function UnitIsGroupLeader() return GROUP[1] == ME end
    function GetGuildInfo() return "Alpha", "Rank${person.rank}", ${person.rank} end
    INSIDE = false
    function IsInInstance() return INSIDE, INSIDE and "raid" or "none" end
    BAG, CURSOR, GIVE, TAKE = { ${person === BOSS ? q(SWORD) : ""} }, nil, {}, {}
    C_Container = { GetContainerNumSlots = function(bag) return bag == 0 and 16 or 0 end, GetContainerItemLink = function(_, slot) return BAG[slot] end,
      GetContainerItemInfo = function(bag, slot) return bag == 0 and BAG[slot] and { hyperlink = BAG[slot], isBound = false } or nil end, PickupContainerItem = function(_, slot) CURSOR = slot end }
    function ClearCursor() CURSOR = nil end
    function ClickTradeButton(slot) GIVE[slot] = BAG[CURSOR]; CURSOR = nil; fire_event("TRADE_PLAYER_ITEM_CHANGED", slot) end
    function GetTradePlayerItemLink(slot) return GIVE[slot] end
    function GetTradeTargetItemLink(slot) return TAKE[slot] end
    function CheckInteractDistance() return true end
    function InitiateTrade(unit) TRADING = who(unit); GIVE = {}; fire_event("TRADE_SHOW") end
    ERR_TRADE_COMPLETE = "Trade complete."
    function RandomRoll(low, high) SENT[#SENT + 1] = { "roll", tostring(math.random(low, high)), tostring(high), "" } end
    function finish() fire_event("TRADE_CLOSED"); TRADING = nil; fire_event("UI_INFO_MESSAGE", 1, ERR_TRADE_COMPLETE) end
    RANDOM_ROLL_RESULT = "%s rolls %d (%d-%d)"
    GuildedDB = ${options.saved ?? "nil"}; NS = {}
    GuildedStandings = { updatedAt = "${new Date((now - 600) * 1000).toISOString()}", baseGp = 0, players = {} }
    GuildedCompanionFeatures = { bt = ${now - 60}, at = ${now - 60} }`);
  for (const file of FILES) if (file !== "Standings.lua" && !(options.old && file === "Modules/Practice.lua")) s.load(file);
  const made = { ...person, s };
  players.push(made);
  for (const one of players) for (const other of players) one.s.run(`ONLINE[${q(other.name)}] = true`);
  s.run(`fire_event("ADDON_LOADED", "Guilded"); fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD"); fire_event("GUILD_ROSTER_UPDATE")`);
  settle();
  return made;
}
function settle(): void {
  for (let round = 0; round < 500; round++) {
    let moved = false;
    for (const from of [...players]) {
      const count = Number(from.s.run("return #SENT"));
      for (let i = 0; i < count; i++) {
        moved = true;
        const [kind, text, channel, to] = [1, 2, 3, 4].map((part) => from.s.run(`return tostring(SENT[1][${part}])`)) as [string, string, string, string];
        from.s.run("table.remove(SENT, 1)");
        wire.push({ from: from.name, kind, channel, to, text });
        if (kind === "roll") { roll(from, Number(text), Number(channel), ...players.filter((one) => one === from || one.s.run(`local a = "no"; for _, n in ipairs(GROUP) do if n == ${q(from.name)} then a = "yes" end end return a`) === "yes")); continue; }
        if (!kind.startsWith("addon:")) continue;
        const group = channel === "RAID" || channel === "PARTY";
        for (const other of players) {
          if (other === from) continue;
          if (channel === "WHISPER" ? to.replace(/-.*$/, "").toLowerCase() !== other.name.toLowerCase() : group ? other.s.run(`local a = "no"; for _, n in ipairs(GROUP) do if n == ${q(from.name)} then a = "yes" end end return a`) !== "yes" : channel !== "GUILD") continue;
          other.s.run(`fire_event("CHAT_MSG_ADDON", ${q(kind.slice(6))}, ${q(text)}, "${channel}", ${q(from.name)})`);
        }
      }
    }
    if (!moved) return;
  }
  throw new Error("never quiet");
}
function pass(seconds: number): void { for (let i = 0; i < seconds; i++) { now += 1; for (const one of players) one.s.run(`advance(${now})`); settle(); } }
function group(kind: "PARTY" | "RAID" | null, ...members: Player[]): void {
  for (const one of players) {
    const inside = kind && members.includes(one);
    one.s.run(`GROUP_KIND, GROUP = ${inside ? q(kind) : "nil"}, { ${inside ? members.map((m) => q(m.name)).join(", ") : ""} }; fire_event("GROUP_ROSTER_UPDATE")`);
  }
  settle();
}
const ask = (one: Player) => one.s.run("return tostring(NS.practice.active())");
const roll = (who: Player, value: number, high: number, ...hear: Player[]) => { for (const one of hear) one.s.run(`fire_event("CHAT_MSG_SYSTEM", "${who.name} rolls ${value} (1-${high})")`); settle(); };
/** What the game writes at a /reload or logout. */
const save = (one: Player): string => { one.s.run(`fire_event("PLAYER_LOGOUT")`); settle(); return one.s.run("return DUMP(GuildedDB) .. DUMP(GuildedPresenceDB) .. DUMP(GuildedRosterToolsDB)"); };
const found = (text: string): string[] => PRETEND.filter((word) => text.includes(word));
/** What the companion would send of a saved file, without the two clocks in it. */
const upload = (saved: string) => { const parsed = parseSavedFiles({ guilded: `GuildedDB = ${saved}\n` }, "Forever") as Record<string, unknown>; return JSON.parse(JSON.stringify(parsed, (key, value: unknown) => (/^(exportedAt|savedAt|lastSeen|at)$/.test(key) ? undefined : value))) as Record<string, unknown>; };
const outside = () => wire.filter((line) => found(line.text).length > 0 && !["PARTY", "RAID", "RAID_WARNING"].includes(line.channel) && !(line.channel === "WHISPER" && (line.to.startsWith(CORA.name) || line.to.startsWith(BOSS.name))));
const loot = (one: Player) => one.s.run(`local out = {}; for _, r in ipairs(NS.raidLoot.list()) do out[#out + 1] = r.item .. ">" .. r.player .. ":+" .. tostring(r.plus) end return table.concat(out, ", ")`);

/** A raid night of the officer's own, so that real data stands beside the pretend data. */
const REAL = `{ raids = { { id = "1790000000-Boss Oakheart", title = "Real Tuesday", startedAt = "2026-12-29T01:00:00Z", endedAt = "2026-12-29T04:00:00Z", startedBy = "Boss Oakheart" } },
  bosses = { ["1790000000-Boss Oakheart"] = { { name = "Real Boss", at = "2026-12-29T02:00:00Z", by = "Boss Oakheart" } } },
  loot = { { id = "Boss Oakheart-1790000000-1", player = "Cora Ironvale", item = "Real Helm", cost = 0, at = "2026-12-29T02:01:00Z", by = "Boss Oakheart", raid = "1790000000-Boss Oakheart" } } }`;

/** The whole practice: start, boss, two items, a trade. Leaves it running. */
function playPractice(boss: Player, cora: Player): void {
  boss.s.run(`NS.runCommand("practice")`); settle(); pass(7);
  expect([ask(boss), ask(cora)]).toEqual(["true", "true"]);
  boss.s.run("NS.practice.boss()"); settle();
  // The first item is really in the officer's bags. Cora rolls best, and the pretend raiders roll by themselves.
  boss.s.run("NS.practice.drop()"); settle();
  expect(cora.s.run("return tostring(NS.council.incoming and NS.council.incoming.kind)")).toBe("roll");
  roll(cora, 100, 100, boss, cora); roll(boss, 99, 99, boss, cora);
  pass(33);
  expect(Number(boss.s.run("return #NS.council.ranked()"))).toBeGreaterThanOrEqual(8);
  boss.s.run(`NS.runCommand("council award Cora Ironvale")`); settle(); pass(3);
  expect(loot(boss)).toBe("Plain Broadsword>Cora Ironvale:+1");
  expect(loot(cora)).toBe("Plain Broadsword>Cora Ironvale:+1");
  expect(cora.s.run(`return table.concat(NS.raidLoot.rollLines(NS.raidLoot.list()[1]), " / ")`)).toContain("Practice");
  // Trade: one press, the sword is in the window.
  expect(boss.s.run(`local r = NS.trades.list()[1]; return r.trade.winner .. tostring(r.mine)`)).toBe("Cora Ironvaletrue");
  boss.s.run("NS.trades.start(NS.trades.list()[1].trade)"); pass(1);
  expect(boss.s.run("return tostring(GIVE[1] == BAG[1])")).toBe("true");
  boss.s.run("finish()"); settle();
  expect(boss.s.run("return #NS.trades.list()")).toBe("0");
  // The second item is pretend, and Cora now stands behind everybody with fewer +1.
  boss.s.run("NS.practice.drop()"); settle();
  roll(cora, 100, 100, boss, cora);
  pass(33);
  expect(boss.s.run(`local r = NS.council.ranked(); for _, one in ipairs(r) do if one.name == "Cora Ironvale" then return tostring(one.plus) end end`)).toBe("1");
  expect(boss.s.run("return NS.council.ranked()[1].name")).not.toBe("Cora Ironvale");
  boss.s.run(`NS.runCommand("council award " .. NS.util.nameArg(NS.council.ranked()[1].name))`); settle(); pass(2);
  expect(loot(cora).split(", ")).toHaveLength(2);
  expect(boss.s.run("return #NS.trades.list()")).toBe("0"); // nobody walks up to a pretend raider
}

describe.each(["PARTY", "RAID"] as const)("a practice raid in a %s of two, with the whole addon", (kind) => {
  it("plays a raid on the real pages and leaves nothing behind, however it ends", () => {
    now = Math.floor(Date.UTC(2027, 0, 1, 18) / 1000);
    const boss = login(BOSS, { saved: REAL }), cora = login(CORA), olaf = login(OLAF);
    pass(40);
    const before = boss.s.run("return DUMP(GuildedDB)");
    group(kind, boss, cora);
    wire = [];
    playPractice(boss, cora);

    // The sign-up page has the pretend raid with its 26 names; the calendar's own lists do not.
    const page = boss.s.run(`for _, e in ipairs(NS.raidSignup.events()) do if e.practice then local b = NS.raidSignup.board(e); return #e.rows .. ":" .. tostring(b ~= nil) end end return "none"`);
    expect(page).toBe("26:true");
    expect(boss.s.run(`local n = 0; for _, r in ipairs(NS.calendar.discordRaids()) do if r.title:find("TEST") then n = n + 1 end end return n`)).toBe("0");
    boss.s.run(`for _, e in ipairs(NS.raidSignup.events()) do if e.practice then NS.raidSignup.answer(e, "ACCEPTED", "TANK") end end`); settle();
    expect(boss.s.run(`for _, e in ipairs(NS.raidSignup.events()) do if e.practice then return e.mine.role end end`)).toBe("TANK");

    // A /reload in the middle: what the game saves, and what the companion would send of it.
    const middle = save(boss);
    expect(found(middle)).toEqual([]);
    expect(middle).toContain("Real Helm");
    expect(found(save(cora))).toEqual([]);
    const sent = upload(boss.s.run("return DUMP(GuildedDB)")), was = upload(before);
    expect(found(JSON.stringify(sent))).toEqual([]);
    for (const key of ["raids", "loot", "bosses", "attendance", "epgp", "ledger"]) expect(sent[key], key).toEqual(was[key]);
    // Nobody outside the group heard of it, in any message or chat line.
    expect(outside()).toEqual([]);
    expect(found(olaf.s.run("return DUMP(GuildedDB)") + olaf.s.chat().join("\n"))).toEqual([]);
    expect(wire.filter((line) => line.from === BOSS.name && line.channel === "GUILD")).toEqual([]);
  }, 240_000);

  it("ends with one press: both PCs are as they were, and guild messages flow again", () => {
    now = Math.floor(Date.UTC(2027, 0, 1, 18) / 1000);
    const boss = login(BOSS, { saved: REAL }), cora = login(CORA);
    pass(40);
    group(kind, boss, cora);
    playPractice(boss, cora);
    boss.s.run("NS.practice.stop(true)"); settle(); pass(3);
    expect([ask(boss), ask(cora)]).toEqual(["false", "false"]);
    for (const one of [boss, cora]) {
      expect(loot(one)).toBe("");
      expect(one.s.run("return tostring(NS.getActiveRaid()) .. tostring(NS.council.current)")).toBe("nilnil");
      expect(found(one.s.run("return DUMP(GuildedDB)"))).toEqual([]);
    }
    expect(boss.s.run("return GuildedDB.loot[1].item")).toBe("Real Helm");
    pass(20);
    expect(boss.s.run("return tostring(NS.comm.gate)")).toBe("nil");
    boss.s.run(`NS.comm.send("GuildedTest", "hello", "GUILD")`); pass(5);
    expect(wire.some((line) => line.channel === "GUILD" && line.text === "hello")).toBe(true);
    // A real raid afterwards is an ordinary one.
    boss.s.run(`NS.runCommand("start Real Friday")`); settle();
    expect(save(boss)).toContain("Real Friday");
  }, 240_000);
});

describe("when a practice raid does not start, or ends by itself", () => {
  it("refuses while somebody in the group has a Guilded without it", () => {
    now = Math.floor(Date.UTC(2027, 0, 1, 18) / 1000);
    const boss = login(BOSS), cora = login(CORA), vera = login(VERA, { old: true });
    group("RAID", boss, cora, vera);
    boss.s.run(`NS.runCommand("practice")`); settle(); pass(8);
    expect(ask(boss)).toBe("false");
    expect(boss.s.chat().join("\n")).toContain("Vera Oldroot has no Guilded with the practice raid");
  }, 120_000);

  it("ends when somebody joins, when the officer is gone, and at the door of a raid", () => {
    now = Math.floor(Date.UTC(2027, 0, 1, 18) / 1000);
    const boss = login(BOSS), cora = login(CORA), vera = login(VERA, { old: true });
    const begin = () => { group("PARTY", boss, cora); pass(20); boss.s.run(`NS.runCommand("practice")`); settle(); pass(7); expect([ask(boss), ask(cora)]).toEqual(["true", "true"]); };
    begin(); group("PARTY", boss, cora, vera); pass(2);
    expect([ask(boss), ask(cora)]).toEqual(["false", "false"]);
    begin(); boss.s.run(`INSIDE = true; fire_event("PLAYER_ENTERING_WORLD")`); settle(); pass(2);
    expect([ask(boss), ask(cora)]).toEqual(["false", "false"]);
    boss.s.run("INSIDE = false");
    begin(); save(boss); players = players.filter((one) => one !== boss); boss.s.close(); pass(80);
    expect(ask(cora)).toBe("false");
    expect(found(cora.s.run("return DUMP(GuildedDB)"))).toEqual([]);
  }, 240_000);

  it("is for officers, and not while a raid runs", () => {
    now = Math.floor(Date.UTC(2027, 0, 1, 18) / 1000);
    const boss = login(BOSS), cora = login(CORA);
    cora.s.run(`NS.runCommand("practice")`); pass(3);
    expect(ask(cora)).toBe("false");
    boss.s.run(`NS.runCommand("start Real"); NS.runCommand("practice")`); pass(3);
    expect(ask(boss)).toBe("false");
    // Alone it works too.
    boss.s.run(`NS.runCommand("end"); NS.runCommand("practice")`); pass(3);
    expect(ask(boss)).toBe("true");
    // The evening of one player: a boss, an item for a pretend raider, one for yourself, your +1 on the next, the loot list, the end.
    boss.s.run("NS.practice.boss()"); settle();
    boss.s.run("NS.practice.drop()"); roll(boss, 1, 99, boss); pass(33);
    expect(Number(boss.s.run("return #NS.council.ranked()"))).toBeGreaterThan(4);
    boss.s.run(`NS.runCommand("council award " .. NS.util.nameArg(NS.council.ranked()[1].name))`); settle(); pass(2);
    boss.s.run("NS.practice.drop()"); roll(boss, 100, 100, boss); pass(33);
    boss.s.run(`NS.runCommand("council award " .. NS.util.nameArg("${BOSS.name}"))`); settle(); pass(2);
    boss.s.run("NS.practice.drop()"); roll(boss, 100, 100, boss); pass(33);
    expect(boss.s.run(`for _, one in ipairs(NS.council.ranked()) do if one.name == "${BOSS.name}" then return tostring(one.plus) end end`)).toBe("1");
    expect(loot(boss).split(", ")).toHaveLength(2);
    expect(loot(boss)).toContain("Practice:+1"); expect(loot(boss)).toContain(`${BOSS.name}:+1`);
    expect(boss.s.run("return #NS.trades.list()")).toBe("0");
    expect(outside()).toEqual([]);
    expect(found(save(boss))).toEqual([]);
  }, 120_000);
});

// The check that plays a practice raid by itself (Modules/SelfCheck.lua, test build only).
const lines = (one: Player) => JSON.parse(one.s.run(`local r = GuildedDB.selfCheck and GuildedDB.selfCheck.runs or {}; r = r[#r]; local out = {}; for _, l in ipairs(r and r.lines or {}) do out[#out + 1] = string.format("%q", l) end return "[" .. table.concat(out, ",") .. "]"`).replace(/\\\n/g, " ")) as string[];
const rows = (one: Player) => one.s.run(`local r = GuildedDB.selfCheck.runs; return table.concat(r[#r].rows or {}, ", ")`);
const running = (one: Player) => one.s.run("return tostring(NS.selfCheck.running())") === "true";

describe("the check that plays the practice raid by itself", () => {
  it.each([0, 1, 2, 3, 4])("alone, with other rolls each time (%d): everything passes, and nothing but its own list is saved", (turn) => {
    now = Math.floor(Date.UTC(2027, 0, 1, 18) / 1000) + turn;
    const boss = login(BOSS, { saved: REAL }), olaf = login(OLAF);
    boss.s.run(`for _ = 1, ${turn * 13} do math.random() end`);
    pass(40);
    const was = upload(boss.s.run("return DUMP(GuildedDB)"));
    wire = [];
    boss.s.run(`NS.runCommand("practice check")`);
    for (let i = 0; i < 240 && running(boss); i++) pass(1);
    expect(running(boss)).toBe(false);
    expect(lines(boss).filter((line) => !line.startsWith("PASS"))).toEqual([]);
    expect(lines(boss).length).toBeGreaterThan(30);
    expect(rows(boss).match(/pretend/g)).toHaveLength(2);
    expect(rows(boss)).toContain(`> ${BOSS.name} > +1`);
    expect(outside()).toEqual([]);
    const after = save(boss);
    expect(after).toContain("Real Helm");
    expect(after).not.toMatch(/Test[a-z]+ Practice/);
    // The companion sends the same as before the check, and not one word of its list.
    const sent = upload(boss.s.run("return DUMP(GuildedDB)"));
    for (const key of ["raids", "loot", "bosses", "attendance", "epgp", "ledger"]) expect(sent[key], key).toEqual(was[key]);
    expect(JSON.stringify(sent)).not.toMatch(/selfCheck|PASS|loot list|Practice/);
    expect(found(olaf.s.chat().join("\n"))).toEqual([]);
  }, 240_000);

  it("with a second account of its own: it rolls by itself, both write the same list, and only the trade is a click", () => {
    now = Math.floor(Date.UTC(2027, 0, 1, 18) / 1000);
    const boss = login(BOSS, { saved: REAL }), cora = login(CORA);
    cora.s.run(`NS.runCommand("check")`);
    pass(40);
    group("PARTY", boss, cora); pass(10);
    wire = [];
    boss.s.run("NS.selfCheck.start()");
    let traded = false;
    for (let i = 0; i < 400 && running(boss); i++) {
      pass(1);
      if (!traded && boss.s.run("return tostring(NS.selfCheck.todo ~= nil)") === "true") {
        expect(boss.s.run("return NS.selfCheck.todo")).toContain("press Trade");
        traded = true; boss.s.run("NS.trades.start(NS.trades.list()[1].trade)"); pass(1); boss.s.run("finish()"); settle();
      }
    }
    pass(12);
    expect(traded).toBe(true);
    expect(lines(boss).filter((line) => !line.startsWith("PASS"))).toEqual([]);
    expect(lines(cora).filter((line) => !line.startsWith("PASS"))).toEqual([]);
    expect(lines(cora).length).toBeGreaterThan(4);
    expect(rows(cora)).toBe(rows(boss));
    expect(rows(boss)).toContain(`Plain Broadsword > ${CORA.name} > +1`);
    expect(outside()).toEqual([]);
    for (const one of [boss, cora]) expect(save(one)).not.toMatch(/Test[a-z]+ Practice/);
  }, 240_000);

  it("finds a fault: a roll that is not read, an award without its +1 and a refused action all fail", () => {
    now = Math.floor(Date.UTC(2027, 0, 1, 18) / 1000);
    const boss = login(BOSS);
    pass(40);
    boss.s.run(`RandomRoll = function() end; NS.runCommand("practice check")`); pass(10);
    boss.s.run(`fire_event("ADDON_ACTION_BLOCKED", "Guilded", "SomethingProtected()")`);
    for (let i = 0; i < 240 && running(boss); i++) pass(1);
    const bad = lines(boss).filter((line) => line.startsWith("FAIL")).join("\n");
    expect(bad).toContain("your own roll is read");
    expect(bad).toContain("SomethingProtected");
    // A player who did not ask for it never rolls by itself, and a /reload in the middle keeps the lines.
    const cora = login(CORA);
    group("PARTY", boss, cora); pass(10);
    boss.s.run("NS.selfCheck.start()"); pass(14);
    expect(cora.s.run("return tostring(NS.council.incoming and NS.council.incoming.rolledAs)")).toBe("nil");
    expect(save(boss)).toContain("The practice raid starts");
  }, 240_000);
});
