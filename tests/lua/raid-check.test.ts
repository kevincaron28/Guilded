import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
import { raidCheckToLua } from "../../companion/standings-format.mjs";

// The raid night check on the officers' Raid page (Modules/RaidCheck.lua), fed with what the companion writes
// (companion/standings-format.mjs raidCheckToLua) and this PC's own /guilded consumes scan.
let session: LuaSession | undefined;
afterEach(() => { session?.close(); session = undefined; });

const NOW = Math.floor(Date.UTC(2026, 11, 26, 19, 42) / 1000);
const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
const SCAN = NOW - 1800;
const player = (name: string, over: Record<string, unknown> = {}) => ({ name, role: "D", class: "WARRIOR", flask: 13510, food: 20452, scan: SCAN, noFlask: false, noFood: false, ...over });
const CHECK = {
  id: "r1", title: "Molten Core", at: iso(NOW + 1080), pricesAt: NOW - 2220, house: "US · PvP · Horde",
  players: [
    player("Amy Holy", { role: "H", class: "PRIEST", flask: 13511, food: 13931, noFlask: true }),
    player("Bob Steel", { noFlask: true, noFood: true }),
    player("Cy Shield", { role: "T", food: 21023, noFlask: true }),
    player("Dee Frost", { class: "MAGE", flask: 13512, food: 18254 }),
    player("Eli Late", { scan: 0 })
  ],
  items: [
    { id: 13510, kind: "flask", name: "Flask of the Titans", price: 1_850_000, last: 1_900_000, crafters: ["Moss", "Alda"] },
    { id: 13511, kind: "flask", name: "Flask of Distilled Wisdom", price: 0, last: 1_240_050, crafters: [] },
    { id: 13512, kind: "flask", name: "Flask of Supreme Power", price: 1_625_000, last: 0, crafters: ["Moss"] },
    { id: 20452, kind: "food", name: "Smoked Desert Dumplings", price: 235, last: 0, crafters: ["Pip"] },
    { id: 21023, kind: "food", name: "Dirge's Kickin' Chimaerok Chops", price: 0, last: 0, crafters: [] }
  ]
};

function withCheck(check: unknown = CHECK, extra = ""): LuaSession {
  session = newLuaSession();
  session.run(String.raw`
    NOW = ${NOW}
    function GetServerTime() return NOW end
    DB = {}
    CHAT = {}
    OFFICER = true
    NS = {
      L = function(t) return t end,
      moduleActive = function() return MODULE_OFF ~= true end,
      normalizeName = function(n) return n end,
      isOfficer = function() return OFFICER end,
      getDb = function() return DB end,
      message = function(t) CHAT[#CHAT + 1] = t end,
      commandHandlers = {}, commandHelp = {}
    }
    ${raidCheckToLua(check).join("\n")}
    ${extra}
  `);
  session.load("Modules/RaidCheck.lua");
  return session;
}
const list = (s: LuaSession) => s.run(`local out = {}; for _, i in ipairs(NS.raidCheck.view().items) do out[#out + 1] = i.name .. "=" .. table.concat(i.raiders, "+") end; return table.concat(out, "; ")`);
const lines = (s: LuaSession) => s.run(`return table.concat(NS.raidCheck.lines(), "\\n")`);

describe("RaidCheck.lua: tonight's flasks and food", () => {
  it("groups who is missing what by the item that fits them, flasks first, the most needed on top", () => {
    const s = withCheck();
    expect(list(s)).toBe("Flask of the Titans=Bob Steel+Cy Shield; Flask of Distilled Wisdom=Amy Holy; Smoked Desert Dumplings=Bob Steel");
    expect(s.run(`local v = NS.raidCheck.view(); return v.total .. " " .. v.checked .. " " .. v.ready .. " " .. v.missing .. " " .. table.concat(v.unchecked, ",")`)).toBe("5 4 1 3 Eli Late");
  });

  it("shows the price, the crafters and, when none is listed, what it was last seen at", () => {
    const text = lines(withCheck());
    expect(text).toContain("Molten Core");
    expect(text).toContain("5 signed up, 4 scanned");
    expect(text).toContain("Flask of the Titans x2 · 185g · Crafters: Moss, Alda: Bob Steel, Cy Shield");
    expect(text).toContain("Flask of Distilled Wisdom x1 · none listed, last 124g · No guild crafter recorded: Amy Holy");
    expect(text).toContain("Smoked Desert Dumplings x1 · 2s 35c · Crafters: Pip: Bob Steel");
    expect(text).toContain("Not scanned (1): Eli Late");
    expect(text).toContain("US · PvP · Horde");
  });

  it("lets this PC's newer scan win, for raiders the bot has not heard of too", () => {
    const s = withCheck(CHECK, `DB.consumeScan = { at = "${iso(NOW - 60)}", players = {
      { character = "Bob Steel", flask = "Flask of the Titans", elixirs = {}, food = "Well Fed" }, { character = "Eli Late", elixirs = {}, food = "Well Fed" }, { character = "Dee Frost", elixirs = { "Mageblood" } } },
      missing = { ["Eli Late"] = { flask = true } } }`);
    // Dee's food could not be read (nothing proves it missing), so the bot's older scan still speaks for her.
    expect(list(s)).toBe("Flask of the Titans=Cy Shield+Eli Late; Flask of Distilled Wisdom=Amy Holy");
    expect(s.run(`return #NS.raidCheck.view().unchecked`)).toBe("0");
  });

  it("keeps the bot's scan when it is newer than this PC's, and drops scans older than three hours", () => {
    const older = withCheck(CHECK, `DB.consumeScan = { at = "${iso(NOW - 7200)}", players = { { character = "Bob Steel", flask = "Flask", elixirs = {}, food = "Well Fed" } }, missing = {} }`);
    expect(list(older)).toContain("Bob Steel");
    older.close();
    const s = withCheck({ ...CHECK, players: CHECK.players.map((row) => ({ ...row, scan: row.scan && NOW - 11_000 })) }, `DB.consumeScan = { at = "${iso(NOW - 11_000)}", players = {}, missing = {} }`);
    expect(list(s)).toBe("");
    expect(lines(s)).toContain("5 signed up, nobody scanned in the last 3 hours.");
  });

  it("says so when everyone is set, when no raid is known and when the raid is long over", () => {
    const ready = withCheck({ ...CHECK, players: [player("Amy Holy"), player("Bob Steel")] });
    expect(lines(ready)).toContain("Everyone signed up has a flask and food.");
    ready.close();
    const none = withCheck(null);
    expect(none.run(`return tostring(GuildedRaidCheck)`)).toBe("nil");
    expect(lines(none)).toContain("No raid in the next 7 days");
    none.close();
    expect(lines(withCheck({ ...CHECK, at: iso(NOW - 5 * 3600) }))).toContain("No raid in the next 7 days");
  });

  it("still lists who is missing a flask or food without a pick or a price (the other WoW versions, GoldCandle down)", () => {
    const s = withCheck({ ...CHECK, pricesAt: 0, items: [], players: [player("Amy Holy", { flask: 0, food: 0, noFlask: true, noFood: true }), player("Bob Steel", { noFlask: true })] });
    const text = lines(s);
    expect(text).toContain("Flask or elixir x1: Amy Holy");
    expect(text).toContain("Food x1: Amy Holy");
    expect(text).toContain("No recent auction house prices.");
  });

  it("/guilded raidcheck is for officers and follows the consumable scan's switch", () => {
    const s = withCheck();
    s.run(`NS.commandHandlers.raidcheck({})`);
    expect(Number(s.run(`return #CHAT`))).toBeGreaterThan(4);
    s.run(`CHAT = {}; OFFICER = false; NS.commandHandlers.raidcheck({})`);
    expect(s.run(`return table.concat(CHAT, "|")`)).toBe("Only officers can do that.");
    s.run(`CHAT = {}; OFFICER = true; MODULE_OFF = true; NS.commandHandlers.raidcheck({})`);
    expect(s.run(`return table.concat(CHAT, "|")`)).toContain("turned off");
  });
});
