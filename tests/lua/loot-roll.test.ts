import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";

let s: LuaSession;
afterEach(() => s?.close());

// The real Core.lua (roll parsing, names) with the soft-reserve roll-off, in a party.
function setup() {
  s = newLuaSession();
  s.run(`NS={}; GuildedDB=nil; MOCK_UNITS={player={name="Host"}}`);
  for (const f of ["Core.lua", "Compat.lua", "Modules/LootRoll.lua"]) s.load(f);
  s.run(`fire_event("PLAYER_LOGIN"); fire_event("PLAYER_ENTERING_WORLD")
    NS.isOfficer = function() return true end
    function IsInGroup() return true end
    function IsInRaid() return false end`);
}
const roll = (name: string, value: number) => s.run(`fire_event("CHAT_MSG_SYSTEM", "${name} rolls ${value} (1-100)")`);
const said = (from: number) => s.chat().slice(from).join("\n");

describe("soft-reserve roll-off (G9)", () => {
  it("re-rolls only the tied players, adds SR+, and reads WoW Forever full names", () => {
    setup();
    expect(s.run(`return tostring(NS.lootRoll.start({ "Highpriest", "Naomine", "Halidor" }, { Naomine = 1 }))`)).toBe("true");
    let mark = s.chat().length;
    // Forever characters roll under their first and last name.
    roll("Highpriest Cheech", 50);
    roll("Naomine Merriweather", 49); // 49 + SR+1 = 50: a tie with Highpriest
    roll("Halidor Galemorne", 12);
    expect(said(mark)).toContain("Tie at 50: Highpriest, Naomine. Only these players /roll 100 again.");
    mark = s.chat().length;
    // Halidor is out of the re-roll; a roll from him is ignored.
    roll("Halidor Galemorne", 100);
    roll("Highpriest Cheech", 30);
    roll("Highpriest Cheech", 99); // a second roll from the same player does not count
    roll("Naomine Merriweather", 40);
    expect(said(mark)).toContain("Roll winner: Naomine (41 including SR+). Award the item separately.");
    expect(said(mark)).not.toContain("Halidor");
    expect(s.run(`return tostring(NS.lootRoll.session)`)).toBe("nil");
  });

  it("ignores rolls that are not 1-100", () => {
    setup();
    s.run(`NS.lootRoll.start({ "Highpriest", "Naomine" }, {})`);
    const mark = s.chat().length;
    s.run(`fire_event("CHAT_MSG_SYSTEM", "Highpriest Cheech rolls 5 (1-10)")`);
    roll("Naomine Merriweather", 70);
    expect(said(mark)).not.toContain("Roll winner");
    roll("Highpriest Cheech", 20);
    expect(said(mark)).toContain("Roll winner: Naomine (70). Award the item separately.");
  });
});

describe("a roll always ends", () => {
  const TIMERS = String.raw`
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
    end`;
  const begin = (players: string, seconds?: number) => {
    setup();
    s.run(TIMERS);
    if (seconds) s.run(`NS.commandHandlers.lootroll({ "time", "${seconds}" })`);
    s.run(`WON = nil; NS.lootRoll.start({ ${players} }, {}, function(name) WON = name end)`);
    return s.chat().length;
  };

  it("names who is missing ten seconds before the end, then gives it to the best roll that came in", () => {
    const mark = begin(`"Ann", "Bob", "Cy"`);
    roll("Ann", 40); roll("Bob", 12);
    s.run("pass(20)");
    expect(said(mark)).toContain("10 seconds left to roll: Cy.");
    expect(said(mark)).not.toContain("Roll winner");
    s.run("pass(10)");
    expect(said(mark)).toContain("Time is up. Did not roll: Cy.");
    expect(said(mark)).toContain("Roll winner: Ann (40). Award the item separately.");
    expect(s.run("return WON")).toBe("Ann");
    // Too late now.
    roll("Cy", 100);
    expect(said(mark)).not.toContain("Cy (100)");
  });

  it("says so when nobody rolled, and leaves the way free for a new roll", () => {
    const mark = begin(`"Ann", "Bob"`);
    s.run("pass(30)");
    expect(said(mark)).toContain("Nobody rolled in time: Ann, Bob.");
    expect(s.run(`return tostring(WON) .. tostring(NS.lootRoll.session) .. tostring(NS.lootRoll.start({ "Ann", "Bob" }, {}))`)).toBe("nilniltrue");
  });

  it("gives a tie its own time, and an old timer never ends the new round or another roll", () => {
    const mark = begin(`"Ann", "Bob", "Cy"`);
    s.run("pass(25)");
    roll("Ann", 50); roll("Bob", 50); roll("Cy", 2);
    expect(said(mark)).toContain("Tie at 50: Ann, Bob. Only these players /roll 100 again. (30s)");
    s.run("pass(10)"); // past the first round's end
    expect(s.run("return tostring(NS.lootRoll.session ~= nil) .. NS.lootRoll.left()")).toBe("true20");
    roll("Bob", 3);
    s.run("pass(20)");
    expect(s.run("return WON")).toBe("Bob");
    s.run(`NS.lootRoll.start({ "Ann", "Bob" }, {}); NS.commandHandlers.lootroll({ "cancel" }); pass(5); NS.lootRoll.start({ "Ann", "Bob" }, {}); pass(26)`);
    expect(s.run("return tostring(NS.lootRoll.session ~= nil)")).toBe("true");
  });

  it("ends early on the officer's word, and keeps the time they picked", () => {
    const mark = begin(`"Ann", "Bob"`, 60);
    expect(s.chat().join("\n")).toContain("A loot roll ends after 60 seconds.");
    expect(s.run("return NS.lootRoll.left() .. '|' .. GuildedDB.settings.lootRollSeconds")).toBe("60|60");
    roll("Bob", 7);
    s.run(`NS.commandHandlers.lootroll({}); NS.commandHandlers.lootroll({ "end" })`);
    expect(said(mark)).toContain("Waiting for rolls (60s left): Ann");
    expect(s.run("return WON")).toBe("Bob");
    s.run(`NS.commandHandlers.lootroll({ "time", "5" }); NS.commandHandlers.lootroll({ "time", "30" }); NS.commandHandlers.lootroll({ "end" })`);
    expect(said(mark)).toContain("Usage: /guilded lootroll time <10 to 120 seconds>");
    expect(said(mark)).toContain("No loot roll is running.");
    expect(s.run("return tostring(GuildedDB.settings.lootRollSeconds)")).toBe("nil"); // 30 is the default
  });
});
