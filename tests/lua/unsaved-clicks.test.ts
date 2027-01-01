import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
import { raidSuppliesToLua } from "../../companion/standings-format.mjs";

// (28 December 2026) A member's click (raid answer, group join, supply promise) reaches the companion only when the game saves. Until a list
// written after that save loads, the click stays laid over the list, whatever else changed the list meanwhile.
let s: LuaSession | undefined;
afterEach(() => { s?.close(); s = undefined; });
const NOW = Math.floor(Date.UTC(2026, 11, 28, 20, 0) / 1000);
const iso = (t: number) => new Date(t * 1000).toISOString();
const standings = (t: number) => `GuildedStandings = { updatedAt = "${iso(t)}" }
  GuildedRaids = { { id = "r1", title = "Molten Core", signups = { { "Bob Steel", "T", "WARRIOR", "S", ${NOW - 9000} } } } }
  GuildedGroups = { updatedAt = "${iso(t)}", list = { { id = "g1", kind = "DUNGEON", title = "BRD", size = 5, status = "OPEN", leader = "Bob Steel", members = { { "Bob Steel", "T", "WARRIOR", 60, false } } } } }
  ${raidSuppliesToLua({ id: "r1", title: "Molten Core", at: iso(NOW + 86400), raiders: 5, pricesAt: NOW, house: "US", items: [{ id: 13510, kind: "flask", name: "F", need: 5, price: 1, last: 1, bank: 0, mine: 0, offered: 0, others: [], crafters: [] }] }, iso(t)).join("\n")}`;


const SAVE = `local function ser(v) local t = type(v)
  if t == "table" then local out = {}; for k, x in pairs(v) do out[#out + 1] = "[" .. ser(k) .. "]=" .. ser(x) end; return "{" .. table.concat(out, ",") .. "}" end
  return t == "string" and string.format("%q", v) or tostring(v) end
  fire_event("PLAYER_LOGOUT"); return ser(DB)`;
const SHOW = `local e = NS.raidSignup.events()[1]; local v = NS.raidSupplies.view()
  return NS.raidSignup.mineText(e) .. " / T" .. e.counts.T .. " H" .. e.counts.H .. " | " .. NS.groupFinder.mineText(NS.groupFinder.groups()[1]) .. " | mine " .. string.format("%d", v.items[1].mine)`;

/** A login or /reload at `at` with the saved data `db` and the list the companion wrote at `listAt`. */
function load(at: number, listAt: number, db = "{}"): LuaSession {
  s?.close();
  s = newLuaSession();
  s.run(`NOW = ${at}; function GetServerTime() return NOW end
    function UnitClass() return "Shaman", "SHAMAN" end
    DB = ${db}; CHAT = {}
    ${standings(listAt)}
    NS = { L = function(t) return t end, moduleActive = function() return true end, normalizeName = function(n) return n end,
      playerName = function() return "Amy Holy" end, getDb = function() return DB end, message = function(t) CHAT[#CHAT + 1] = t end, commandHandlers = {}, commandHelp = {} }
    NS.calendar = { discordRaids = function() local out = {}; for _, r in ipairs(GuildedRaids or {}) do out[#out+1] = { id = r.id, title = r.title, at = ${NOW + 86400}, signups = r.signups } end return out end }`);
  for (const file of ["Modules/RaidSignup.lua", "Modules/GroupFinder.lua", "Modules/RaidSupplies.lua"]) s.load(file);
  return s;
}
const click = (l: LuaSession) => l.run(`NS.raidSignup.answer(NS.raidSignup.events()[1], "ACCEPTED", "HEALER"); NS.groupFinder.answer(NS.groupFinder.groups()[1], "JOIN", "HEALER"); NS.raidSupplies.offer("r1", 13510, 3)`);
const NONE = "Not signed up. / T1 H0 |  | mine 0";

describe("a click the companion has not seen yet", () => {
  it("still shows after /reload although the list was rewritten after the click, and gives way to a list written after the save", () => {
    const first = load(NOW, NOW - 60);
    click(first);
    const clicked = first.run(SHOW);
    expect(clicked).toContain("Signed up as Healer. / T1 H1");
    expect(clicked).toContain("mine 3");
    // Someone else's change rewrote the list 30 minutes after the click; the /reload comes an hour after it and is the first save that holds it.
    first.run(`NOW = ${NOW + 3600}`);
    let db = first.run(SAVE);
    const second = load(NOW + 3601, NOW + 1800, db);
    // The save took the click along: it is on its way, not waiting for a /reload any more.
    const saved = clicked.replace("Not on Discord yet: it goes there after your next /reload or logout.", "On its way to Discord.");
    expect(saved).not.toBe(clicked);
    expect(second.run(SHOW)).toBe(saved);
    // Another /reload with the same list: the first save counts, so nothing changes.
    second.run(`NOW = ${NOW + 3700}`);
    db = second.run(SAVE);
    expect(load(NOW + 3701, NOW + 1800, db).run(SHOW)).toBe(saved);
    // A list written after that first save is the truth again (here the bot did not take the click), also when a later /reload saved it again.
    expect(load(NOW + 3701, NOW + 3650, db).run(SHOW)).toBe(NONE);
  });

  it("a click saved by an older addon (no save time) follows the time of the click, as before", () => {
    const old = `{ signupAnswers = { r1 = { status = "ACCEPTED", role = "HEALER", at = ${NOW}, name = "Amy Holy" } }, groupAnswers = { g1 = { action = "JOIN", role = "HEALER", at = ${NOW}, name = "Amy Holy" } }, supplyAnswers = { ["r1:13510"] = { qty = 3, at = ${NOW}, name = "Amy Holy" } } }`;
    const l = load(NOW + 3600, NOW + 1800, old);
    expect(l.run(SHOW)).toBe(NONE);
    // The next save must not make that old click look new.
    const db = l.run(SAVE);
    expect(load(NOW + 7200, NOW + 1800, db).run(SHOW)).toBe(NONE);
  });
});
