import { afterEach, describe, expect, it } from "vitest";
import { exportDungeonRuns, meterOf } from "../../companion/lua-export-content.mjs";
import { newLuaSession, type LuaSession } from "./harness.js";

// 9.6.11: each player's damage, healing, damage taken, interrupts and dispels in a dungeon run, read out of combat from the
// game's own damage meter (C_DamageMeter). The first reading before the pull is the zero point; a meter that starts over
// mid-run keeps what was counted; a hidden (secret) value means nothing is read; pets count for their owner.
let session: LuaSession;
afterEach(() => session?.close());

function start() {
  session = newLuaSession();
  session.run(`NS = {}; GuildedDB = nil; function GetLocale() return "enUS" end
    C_Timer = { After = function() end, NewTicker = function() return {} end }`);
  for (const file of ["Core.lua", "Locale.lua", "DungeonRoutes.lua", "Compat.lua", "Modules/Dungeon.lua", "Modules/RunResults.lua"]) session.load(file);
  session.run(`    IN_COMBAT = false
    function InCombatLockdown() return IN_COMBAT end
    function UnitAffectingCombat() return IN_COMBAT end
    GUIDS = { player = "Player-1-00000001", party1 = "Player-1-00000002", partypet = nil, party1pet = "Pet-0-1-1-1-99" }
    function UnitGUID(unit) return GUIDS[unit] end
    SECRET = {}
    function issecretvalue(value) return value == SECRET end
    -- The meter: overall totals per stat type, by source GUID, and the session's seconds.
    METER = { dur = 100, rows = {
      [0] = { { sourceGUID = "Player-1-00000001", name = "Tester", totalAmount = 5000 }, { sourceGUID = "Player-1-00000002", name = "Friend", totalAmount = 1000 } },
      [2] = { { sourceGUID = "Player-1-00000002", name = "Friend", totalAmount = 800 } },
      [5] = {}, [6] = {}, [7] = { { sourceGUID = "Player-1-00000001", name = "Tester", totalAmount = 2000 } } } }
    C_DamageMeter = {
      IsDamageMeterAvailable = function() return true end,
      GetCombatSessionFromType = function(_, statType)
        local list = {}
        for _, row in ipairs(METER.rows[statType] or {}) do list[#list + 1] = row end
        -- The field names of the Forever API reference (C_DamageMeter): durationSeconds and maxAmount.
        if METER.legacy then return { duration = METER.dur, maxValue = 1, combatSources = list } end
        if METER.noSeconds then return { maxAmount = 1, combatSources = list } end
        return { durationSeconds = METER.dur, maxAmount = 1, combatSources = list }
      end,
      GetSessionDurationSeconds = function() return METER.dur
      end
    }
    function add(statType, guid, amount)
      for _, row in ipairs(METER.rows[statType]) do if row.sourceGUID == guid then row.totalAmount = row.totalAmount + amount; return end end
      table.insert(METER.rows[statType], { sourceGUID = guid, totalAmount = amount })
    end
    fire_event("PLAYER_LOGIN")
    GetBuildInfo = function() return "1.60.1", "70790", "date", 16001 end
    STAMP = 1800000000
    NS.compat.serverTime = function() return STAMP end
    NS.compat.instance = function() return {id=2971, type="party", name="The Test Dungeon", difficultyId=1} end
    MOCK_UNITS = { player = { name = "Tester" }, party1 = { name = "Friend" }, party1pet = { name = "Wolf" } }
    MOCK_GROUP_SIZE = 2
    NS.isGuildMember = function() return true end
    function IsInGroup() return true end
    fire_event("PLAYER_ENTERING_WORLD")`);
  session.chat();
  return session;
}

const meter = (s: LuaSession, name: string, key: string) => Number(s.run(`local p = GuildedDB.dungeon.current.players["${name}"]; return p.meter and p.meter.${key} or -1`));

describe("the game's damage meter in a dungeon run", () => {
  it("counts only what happened after the zero point, out of combat, with pets for their owner", () => {
    const s = start();
    expect(s.run("return tostring(GuildedDB.dungeon.current.meterState ~= nil)")).toBe("true");
    s.run(`IN_COMBAT = true; fire_event("PLAYER_REGEN_DISABLED")
      add(0, "Player-1-00000001", 3000); add(0, "Pet-0-1-1-1-99", 400); add(2, "Player-1-00000002", 600); add(5, "Player-1-00000002", 2)
      METER.dur = 160`);
    expect(meter(s, "Tester", "d")).toBe(-1); // nothing is read in combat
    s.run(`IN_COMBAT = false; STAMP = STAMP + 60; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(meter(s, "Tester", "d")).toBe(3000);
    expect(meter(s, "Friend", "d")).toBe(400); // the pet's damage, credited to Friend
    expect(meter(s, "Friend", "h")).toBe(600);
    expect(meter(s, "Friend", "i")).toBe(2);
    expect(meter(s, "Tester", "t")).toBe(0);
    expect(Number(s.run("return GuildedDB.dungeon.current.meterSec"))).toBe(60);
    expect(s.run(`return NS.runResults.meterText(GuildedDB.dungeon.current, GuildedDB.dungeon.current.players.Tester) or "?"`)).toContain("DPS");
  });

  it("keeps what was counted when the meter starts over, and reads nothing while a value is hidden", () => {
    const s = start();
    s.run(`fire_event("PLAYER_REGEN_DISABLED"); add(0, "Player-1-00000001", 1000); METER.dur = 130; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(meter(s, "Tester", "d")).toBe(1000);
    s.run(`METER.dur = 20; METER.rows[0] = { { sourceGUID = "Player-1-00000001", totalAmount = 700 } }; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(meter(s, "Tester", "d")).toBe(1700);
    expect(Number(s.run("return GuildedDB.dungeon.current.meterSec"))).toBe(50);
    s.run(`METER.rows[0][1].totalAmount = SECRET; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(meter(s, "Tester", "d")).toBe(1700);
  });

  it("(10.0.3) records avoidable damage when the game lists it, and a hidden avoidable list never stops the rest", () => {
    const s = start();
    // Fresh run with type 8 listed from the zero point.
    s.run(`METER.rows[8] = { { sourceGUID = "Player-1-00000001", totalAmount = 100 } }
      GuildedDB.dungeon.current.meterState = nil; GuildedDB.dungeon.current.state = "STARTING"; fire_event("PLAYER_REGEN_ENABLED")
      GuildedDB.dungeon.current.state = "ACTIVE"
      add(0, "Player-1-00000001", 1000); add(8, "Player-1-00000001", 250); add(8, "Player-1-00000002", 40); METER.dur = 130; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(meter(s, "Tester", "a")).toBe(250);
    expect(meter(s, "Friend", "a")).toBe(40);
    // A hidden avoidable value: the other numbers still move, the avoidable damage keeps its last value.
    s.run(`METER.rows[8][1].totalAmount = SECRET; add(0, "Player-1-00000001", 500); METER.dur = 140; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(meter(s, "Tester", "d")).toBe(1500);
    expect(meter(s, "Tester", "a")).toBe(250);
  });

  it("(10.0.3) leaves avoidable damage unknown when the game has no avoidable list, and 0 when the list is empty", () => {
    const s = start();
    // An empty list (the mock's default): read as none taken; the bot leaves a run where nobody took any out of the grade.
    s.run(`fire_event("PLAYER_REGEN_DISABLED"); add(0, "Player-1-00000001", 1000); METER.dur = 130; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(meter(s, "Tester", "d")).toBe(1000);
    expect(meter(s, "Tester", "a")).toBe(0);
    // No list at all (a client without type 8), from the zero point on: unknown.
    s.run(`local get = C_DamageMeter.GetCombatSessionFromType
      C_DamageMeter.GetCombatSessionFromType = function(kind, statType) if statType == 8 then return nil end return get(kind, statType) end
      GuildedDB.dungeon.current.meterState = nil; GuildedDB.dungeon.current.players.Tester.meter = nil
      GuildedDB.dungeon.current.state = "STARTING"; fire_event("PLAYER_REGEN_ENABLED"); GuildedDB.dungeon.current.state = "ACTIVE"
      add(0, "Player-1-00000001", 300); METER.dur = 150; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(meter(s, "Tester", "d")).toBe(300);
    expect(meter(s, "Tester", "a")).toBe(-1);
  });

  it("(10.0.3) reads the meter seconds under either field name, or from GetSessionDurationSeconds, and nothing when they are hidden", () => {
    const s = start();
    s.run(`METER.legacy = true; fire_event("PLAYER_REGEN_DISABLED"); add(0, "Player-1-00000001", 1000); METER.dur = 130; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(meter(s, "Tester", "d")).toBe(1000);
    expect(Number(s.run("return GuildedDB.dungeon.current.meterSec"))).toBe(30);
    s.run(`METER.legacy = false; METER.noSeconds = true; add(0, "Player-1-00000001", 500); METER.dur = 160; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(meter(s, "Tester", "d")).toBe(1500);
    expect(Number(s.run("return GuildedDB.dungeon.current.meterSec"))).toBe(60);
    s.run(`METER.noSeconds = false; METER.dur = SECRET; add(0, "Player-1-00000001", 500); fire_event("PLAYER_REGEN_ENABLED")`);
    expect(meter(s, "Tester", "d")).toBe(1500);
  });

  it("(10.4.0) a run whose first reading was missed counts from the first one it gets, and says why while there is none", () => {
    const s = start();
    // The value was hidden at the entrance: no zero point before the first pull.
    s.run(`GuildedDB.dungeon.current.meterState = nil; HELD = METER.rows[0][1].totalAmount; METER.rows[0][1].totalAmount = SECRET
      fire_event("PLAYER_REGEN_DISABLED"); fire_event("PLAYER_REGEN_ENABLED")`);
    expect(s.run("return tostring(GuildedDB.dungeon.current.state) .. tostring(GuildedDB.dungeon.current.meterState) .. tostring(GuildedDB.dungeon.current.meterWhy)")).toBe("ACTIVEnilhidden");
    s.run(`METER.rows[0][1].totalAmount = HELD + 9000; METER.dur = 130; fire_event("PLAYER_REGEN_ENABLED")`); // the zero point now
    expect(meter(s, "Tester", "d")).toBe(-1);
    s.run(`add(0, "Player-1-00000001", 1200); add(2, "Player-1-00000002", 700); METER.dur = 190; fire_event("PLAYER_REGEN_ENABLED")`);
    expect(meter(s, "Tester", "d")).toBe(1200); // nothing from before the first reading
    expect(meter(s, "Friend", "h")).toBe(700);
    expect(Number(s.run("return GuildedDB.dungeon.current.meterSec"))).toBe(60);
    expect(s.run("return tostring(GuildedDB.dungeon.current.meterWhy)")).toBe("nil");
  });

  it("records nothing without the API, and the companion exports the numbers with the run", () => {
    const s = start();
    s.run(`C_DamageMeter = nil; fire_event("PLAYER_REGEN_DISABLED"); fire_event("PLAYER_REGEN_ENABLED")`);
    expect(meter(s, "Tester", "d")).toBe(-1);
    const runs = exportDungeonRuns({ dungeon: { runs: { A: { id: "A", state: "COMPLETED", startedAt: 1, endedAt: 2, instanceId: 1, name: "x", difficultyId: 1, meterSec: 60,
      players: { Kev: { class: "WARRIOR", presentSec: 1, meter: { d: 6000, h: 0, t: 900.4, i: 3, x: 0 } }, Bob: { presentSec: 1 } }, encounters: [] } } }, displayNames: {} } as never, "forever") as { meterSec?: number; players: { character: string; meter?: unknown }[] }[];
    expect(runs[0]!.meterSec).toBe(60);
    expect(runs[0]!.players.find(p => p.character === "Kev")!.meter).toEqual({ damage: 6000, healing: 0, taken: 900, interrupts: 3, dispels: 0 });
    expect(runs[0]!.players.find(p => p.character === "Bob")!.meter).toBeUndefined();
    expect(meterOf({ d: 0, h: 0, t: 0, i: 0, x: 0 }, 60)).toBeUndefined();
    expect(meterOf({ d: 5 }, undefined)).toBeUndefined();
    // (10.0.3) Avoidable damage only when the addon read it: 0 is "none taken", a missing key is "not known".
    expect(meterOf({ d: 5, a: 0 }, 60)).toEqual({ damage: 5, healing: 0, taken: 0, interrupts: 0, dispels: 0, avoidable: 0 });
    expect(meterOf({ d: 5, a: 321.7 }, 60)!.avoidable).toBe(321);
    expect(meterOf({ d: 5 }, 60)!.avoidable).toBeUndefined();
  });
});
