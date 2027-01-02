import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { exportDungeonRuns } from "../companion/lua-export-content.mjs";
import { parseCsv } from "../scripts/extract-recipes.mjs";
import { bossTally } from "../src/services/dungeon-boss-scoring.js";
import { ROUTE_BOSSES, type RouteBosses } from "../src/services/dungeon-bosses.js";
import { provisionalSeasonRules } from "../src/services/dungeon-bracket-season.js";
import { withIntegrityWindow } from "../src/services/dungeon-integrity.js";
import { novemberDungeonCatalog } from "../src/services/dungeon-november-catalog.js";
import { ratingDungeonKey, type RatingRun } from "../src/services/dungeon-rating.js";
import { dungeonRunSchema, validateRun, type DungeonRunInput } from "../src/services/dungeon-rules.js";
import { SCORING_V2, season2Proposal } from "../src/services/dungeon-season2.js";
import { publicWithEarlyBosses } from "../src/services/early-bosses.js";
import type { LeaderRun } from "../src/services/public-leaderboard.js";
import { recordRun, rateRun } from "../src/services/public-score.js";
import { summarize } from "../src/services/public-runs.js";
import { countGradable, type GradeRun } from "../src/services/role-grades.js";
import { newLuaSession, type LuaSession } from "./lua/harness.js";

// Kevin, 26 December 2026: "make sure every single dungeon is working and functional and counted". Every dungeon, wing and gate of the
// game goes through the real code, one by one: the addon (entrance, first pull, each boss, the last boss), the companion's export, the
// bot's checks, the website's summary and wing, the Season 2 score, the record rule and the role grades. Only the game client is played by
// this file: the boss ids come from the client's own table (data/dungeons/encounters.csv). A second pass sends boss names no list knows,
// as a client in another language would. Whether a dungeon was seen in real runs is another question (docs/EVERY_DUNGEON_CHECK.md).

interface Row { instance: string; encounter: string; difficulty: string; name: string }
const client = (parseCsv(readFileSync("data/dungeons/encounters.csv", "utf8")) as unknown as Row[]).filter((r) => r.encounter && ["0", "1", "201"].includes(r.difficulty));
const START = Date.UTC(2026, 11, 15, 20) / 1000;
const SEASON = new Date("2026-12-09T23:00:00Z");
const RULES = withIntegrityWindow(season2Proposal(provisionalSeasonRules().rules, [], SEASON, "current-v2", SCORING_V2).rules, SEASON, null);
// Rated from the next season: their map ids were known only after Season 2 had started (dungeon-endgame-routes.ts SEASON2_WAITING).
const NOT_IN_SEASON_2 = ["2974", "3001"];
const PARTY = [["Tank Aa", "TANK", "WARRIOR"], ["Heal Bb", "HEALER", "PRIEST"], ["Dps Cc", "DAMAGER", "MAGE"], ["Dps Dd", "DAMAGER", "ROGUE"], ["Dps Ee", "DAMAGER", "HUNTER"]];

/** The bosses of a full clear as the client reports them, the last boss last. */
function killsOf(route: RouteBosses): { id: number; name: string }[] {
  const bosses = [...route.bosses.filter((b) => !b.optional && !b.final), ...route.bosses.filter((b) => b.final)];
  return bosses.map((boss) => {
    const seen = client.filter((r) => Number(r.instance) === route.instanceId && boss.ids.includes(Number(r.encounter))).sort((a, b) => Number(a.difficulty) - Number(b.difficulty))[0];
    if (!seen) throw new Error(`${route.key} ${boss.name}: not in the client's table`);
    return { id: Number(seen.encounter), name: seen.name };
  });
}

let s: LuaSession;
beforeAll(() => {
  s = newLuaSession();
  s.run(`NS = {}; GuildedDB = nil; COMBAT = false; TICKERS = {}
    C_Timer = { After = function() end, NewTicker = function(seconds, fn) TICKERS[#TICKERS + 1] = { seconds = seconds, fn = fn } return {} end }`);
  for (const file of ["Core.lua", "DungeonRoutes.lua", "Compat.lua", "Modules/Dungeon.lua"]) s.load(file);
  s.run(`GetBuildInfo = function() return "1.60.1", "71346", "date", 16001 end
    STAMP = ${START}; INSTANCE = nil; LEVEL = 60; FOUGHT = 0
    NS.compat.serverTime = function() return STAMP end
    NS.compat.instance = function() return INSTANCE end
    NS.compat.inCombat = function() return COMBAT end
    NS.compat.dungeonPresence = function() return INSTANCE ~= nil end
    NS.playerName = function() return "Tank Aa" end
    PARTY = {${PARTY.map(([name, role, cls], i) => `{ name = "${name}", role = "${role}", class = "${cls}", unit = "p${i}", online = true, inGuild = true, guid = "Player-1-0000000${i + 1}" }`).join(", ")}}
    NS.compat.groupMembers = function() for _, p in ipairs(PARTY) do p.level = LEVEL end return PARTY end
    -- The game's meter: every fighting second is 100 damage, 80 healing and 50 damage taken for each player.
    NS.compat.readMeter = function()
      if COMBAT then return nil, "combat" end
      local sources = {}
      for _, p in ipairs(PARTY) do sources[p.guid] = { guid = p.guid, name = p.name, d = FOUGHT * 100, h = FOUGHT * 80, t = FOUGHT * 50, i = 0, x = 0 } end
      return { sec = FOUGHT, sources = sources, has = {} }
    end
    function tick(seconds) for _ = 1, math.floor(seconds / 30) do STAMP = STAMP + 30; for _, t in ipairs(TICKERS) do if t.seconds == 30 then t.fn() end end end end
    function enter(id, name) INSTANCE = { id = id, type = "party", name = name, difficultyId = 0 }; fire_event("PLAYER_ENTERING_WORLD"); tick(30) end
    function leave() INSTANCE = nil; fire_event("PLAYER_ENTERING_WORLD"); tick(30) end
    function pull() COMBAT = true; fire_event("PLAYER_REGEN_DISABLED") end
    function rest(fight) FOUGHT = FOUGHT + fight; COMBAT = false; fire_event("PLAYER_REGEN_ENABLED") end
    function boss(id, name) pull(); fire_event("ENCOUNTER_START", id, name, 0, 5); tick(60)
      fire_event("ENCOUNTER_END", id, name, 0, 5, 1); fire_event("BOSS_KILL", id, name); STAMP = STAMP + 2; rest(60) end
    fire_event("PLAYER_LOGIN")`);
});
afterAll(() => s?.close());

const lua = (text: string) => JSON.stringify(text);
function clear(kills: { id: number; name: string }[]) {
  s.run("pull(); STAMP = STAMP + 20; rest(20)");
  for (const kill of kills) s.run(`tick(180); boss(${kill.id}, ${lua(kill.name)})`);
}
/** What the companion uploads now: every saved run, newest last. */
function uploaded(): DungeonRunInput[] {
  const json = s.run(`local function js(v)
      local t = type(v)
      if t == "string" then return string.format("%q", v) elseif t == "number" or t == "boolean" then return tostring(v)
      elseif t == "table" then local parts = {}; for k, x in pairs(v) do parts[#parts + 1] = js(tostring(k)) .. ":" .. js(x) end; return "{" .. table.concat(parts, ",") .. "}" end
      return "null"
    end
    return js(GuildedDB.dungeon)`);
  const runs = exportDungeonRuns({ dungeon: JSON.parse(json) }) as unknown[];
  return runs.map((raw) => dungeonRunSchema.parse(raw)).sort((a, b) => a.endedAt! - b.endedAt!);
}
const forget = () => s.run("GuildedDB.dungeon.runs = {}; GuildedDB.dungeon.current = nil");

function followed(run: DungeonRunInput) {
  const received = new Date((run.endedAt! + 60) * 1000);
  const summary = summarize(run, received);
  const leader = { runId: run.id, ...summary, status: "ACCEPTED", confirmations: 1, evidence: { startedAt: summary.startedAt, completedBy: summary.completedBy, encounters: summary.encounters, integrity: run.integrity, receivedAt: received },
    players: summary.players.map((p) => ({ ...p, integrity: run.players.find((q) => q.character === p.character)?.integrity })) } as unknown as LeaderRun;
  const key = ratingDungeonKey({ instanceId: run.instanceId, durationSec: summary.durationSec, players: [], competitionData: { encounters: run.encounters } } as unknown as RatingRun);
  const graded: GradeRun = { runRef: run.id, dungeonKey: key, durationSec: summary.durationSec, meterSec: run.meterSec ?? null,
    players: run.players.map((p) => ({ character: p.character, class: p.class ?? null, role: p.role ?? null, deaths: p.deaths ?? null, presentSec: p.presentSec, level: p.level ?? null,
      meterDamage: p.meter?.damage ?? null, meterHealing: p.meter?.healing ?? null, meterTaken: p.meter?.taken ?? null, meterInterrupts: 0, meterDispels: 0, meterAvoidable: null })) } as unknown as GradeRun;
  return { valid: validateRun(run, received), summary, leader, key, graded };
}

describe("every dungeon, wing and gate, from the entrance to the boards", () => {
  it("the list is complete: every dungeon of the catalog has a boss list", () => {
    expect(ROUTE_BOSSES.map((route) => route.name).sort()).toEqual(novemberDungeonCatalog().routes.map((route) => route.name).sort());
    expect(ROUTE_BOSSES).toHaveLength(35);
  });

  for (const language of ["English", "another language"] as const) describe(`names in ${language}`, () => {
    it.each(ROUTE_BOSSES.map((route) => [route.name, route] as const))("%s", (_name, route) => {
      const band = RULES.levelBands[route.key];
      forget();
      s.run(`LEVEL = ${band?.max ?? 60}; enter(${route.instanceId}, ${lua(language === "English" ? route.name : "Ein Verlies")})`);
      const kills = killsOf(route).map((kill, i) => language === "English" ? kill : { ...kill, name: `Boss Nummer ${i}` });
      clear(kills);
      s.run("tick(60); leave()");
      const runs = uploaded();
      expect(runs).toHaveLength(1);
      const run = runs[0]!;
      // The addon: one finished run, ended by its last boss, each boss once, the meter read.
      expect(run).toMatchObject({ state: "COMPLETED", completedBy: "final boss", instanceId: route.instanceId });
      expect(run.encounters!.filter((e) => e.success).map((e) => e.id)).toEqual(kills.map((kill) => kill.id));
      expect(run.meterSec).toBeGreaterThanOrEqual(60);
      // The bot and the website: valid, on its own dungeon or wing.
      const { valid, summary, leader, key, graded } = followed(run);
      expect(valid).toEqual({ ok: true });
      expect(key).toBe(route.key);
      expect(summary.routeKey).toBe(route.key);
      // The score and the record, for the dungeons Season 2 ranks.
      if (NOT_IN_SEASON_2.includes(route.key)) expect(rateRun(leader, RULES).reason).toBe("Route not rated yet");
      else {
        expect(rateRun(leader, RULES)).toMatchObject({ score: { key: route.key } });
        expect(recordRun(leader, RULES)).toBe(true);
      }
      // The role grades: the run counts once for its tank, its healer and its three damage dealers.
      expect([...countGradable([graded]).values()].sort()).toEqual([1, 1, 3]);
    });
  });
});

describe("two wings of one map without leaving", () => {
  const wings = (...keys: string[]) => keys.map((key) => ROUTE_BOSSES.find((route) => route.key === key)!);
  it.each([["329:main", "329:service"], ["329:service", "329:main"], ["229:lower", "229:upper"], ["429:west", "429:north"], ["429:east", "429:west"]])("%s then %s are two runs", (first, second) => {
    forget();
    const [a, b] = wings(first, second) as [RouteBosses, RouteBosses];
    s.run(`LEVEL = 60; enter(${a.instanceId}, "The map")`);
    clear(killsOf(a));
    s.run("tick(60)");
    clear(killsOf(b));
    s.run("tick(60); leave()");
    const runs = uploaded();
    expect(runs.map((run) => followed(run).key)).toEqual([first, second]);
    expect(new Set(runs.map((run) => run.id)).size).toBe(2);
    // The second clock starts at the first pull after the first wing, not at the entrance and not at a boss.
    expect(runs[1]!.startedAt! - runs[0]!.endedAt!).toBeLessThan(120);
    expect(runs[1]).toMatchObject({ startTrigger: "first combat", meterSec: 20 + 60 * killsOf(b).length });
    for (const run of runs) expect(rateRun(followed(run).leader, RULES).score).not.toBeNull();
  });
  // Kevin, 1 January 2027, "Fix both": played in the addon, uploaded, and read by the website (early-bosses.ts has the rule).
  it.each([["329:main", "329:service"], ["329:service", "329:main"], ["229:lower", "229:upper"], ["229:upper", "229:lower"], ["429:west", "429:north"], ["429:north", "429:east"], ["189:library", "189:cathedral"]])("%s with a boss of %s killed early, a wipe and a walk outside in between: the boss counts for its own run", (first, second) => {
    forget();
    const [a, b] = wings(first, second) as [RouteBosses, RouteBosses];
    const [early, ...rest] = killsOf(b) as [{ id: number; name: string }, ...{ id: number; name: string }[]];
    s.run(`LEVEL = ${RULES.levelBands[second]?.max ?? 60}; enter(${a.instanceId}, "The map")`);
    clear([early, ...killsOf(a)]);
    // The next part: trash, a death, a run back in, then a wipe on its first boss left.
    s.run(`tick(60); pull(); STAMP = STAMP + 20; rest(20); UnitIsDeadOrGhost = function() return true end; fire_event("PLAYER_DEAD"); leave(); tick(60); UnitIsDeadOrGhost = function() return false end; enter(${a.instanceId}, "The map")`);
    s.run(`pull(); fire_event("ENCOUNTER_START", ${rest[0]!.id}, ${lua(rest[0]!.name)}, 0, 5); tick(60); fire_event("ENCOUNTER_END", ${rest[0]!.id}, ${lua(rest[0]!.name)}, 0, 5, 0); rest(60)`);
    for (const kill of rest) s.run(`tick(180); boss(${kill.id}, ${lua(kill.name)})`);
    s.run("tick(60); leave()");
    const runs = uploaded().map((run) => followed(run).leader);
    expect(runs).toHaveLength(2);
    const required = (route: RouteBosses) => route.bosses.filter((boss) => !boss.optional).length;
    expect(bossTally(b.instanceId, runs[1]!.evidence!.encounters)).toMatchObject({ killed: required(b) - 1, total: required(b) });
    const [one, two] = publicWithEarlyBosses(runs) as [LeaderRun, LeaderRun];
    expect(bossTally(a.instanceId, one.evidence!.encounters)).toEqual({ killed: required(a), total: required(a) });
    expect(bossTally(b.instanceId, two.evidence!.encounters)).toMatchObject({ killed: required(b), total: required(b), early: [expect.any(Number)] });
    expect([one.durationSec, two.durationSec]).toEqual(runs.map((run) => run.durationSec));
  });
  it("a group that pulls on at once still gets the second run", () => {
    forget();
    const [a, b] = wings("329:main", "329:service") as [RouteBosses, RouteBosses];
    s.run('enter(329, "Stratholme")');
    clear(killsOf(a));
    s.run("STAMP = STAMP + 12");
    clear(killsOf(b));
    s.run("leave()");
    expect(uploaded().map((run) => followed(run).key)).toEqual(["329:main", "329:service"]);
  });
  it("trash on the way out, or staying inside, makes no run", () => {
    forget();
    s.run('enter(329, "Stratholme")');
    clear(killsOf(wings("329:main")[0]!));
    s.run("tick(60); pull(); STAMP = STAMP + 10; rest(10); tick(60); leave(); tick(1200)");
    expect(uploaded().map((run) => run.state)).toEqual(["COMPLETED"]);
    expect(s.run("return tostring(GuildedDB.dungeon.current)")).toBe("nil");
  });
  it("a dungeon alone on its map stays finished until the group leaves it", () => {
    forget();
    s.run('enter(389, "Ragefire Chasm")');
    clear(killsOf(wings("389")[0]!));
    s.run("tick(60); pull(); STAMP = STAMP + 10; rest(10); tick(60)");
    expect(s.run("return tostring(GuildedDB.dungeon.current)")).toBe("nil");
    s.run("leave()");
    expect(uploaded()).toHaveLength(1);
  });
  it.each([["189:library", "189:armory"], ["329:main", "329:main"], ["329:main", "329:service"]])("%s, trash on the way out, then back in for %s within 15 minutes: the clock starts at the second visit's first pull", (first, second) => {
    forget();
    const [a, b] = [wings(first)[0]!, wings(second)[0]!];
    s.run(`enter(${a.instanceId}, "Map")`);
    clear(killsOf(a));
    s.run("tick(60); pull(); STAMP = STAMP + 10; rest(10); tick(30); leave()");
    expect(s.run("return tostring(GuildedDB.dungeon.current)")).toBe("nil");
    s.run("tick(300)");
    const reenter = Number(s.run("return tostring(STAMP)"));
    s.run(`enter(${b.instanceId}, "Map")`);
    clear(killsOf(b));
    s.run("tick(60); leave()");
    const runs = uploaded();
    expect(runs.map((run) => run.state)).toEqual(["COMPLETED", "COMPLETED"]);
    expect(runs[1]!.startedAt!).toBeGreaterThanOrEqual(reenter);
  });
  it("a player who dies in the next wing and runs back, or steps out after its first boss, is still in that run", () => {
    for (const how of ["dead", "boss down"] as const) {
      forget();
      const [a, b] = wings("329:main", "329:service") as [RouteBosses, RouteBosses];
      s.run('enter(329, "Stratholme")');
      clear(killsOf(a));
      s.run("tick(60); pull(); STAMP = STAMP + 20; rest(20)");
      const started = Number(s.run("return tostring(GuildedDB.dungeon.current.startedAt)"));
      const kills = killsOf(b);
      if (how === "boss down") { const kill = kills.shift()!; s.run(`tick(60); boss(${kill.id}, ${lua(kill.name)})`); }
      s.run(`UnitIsDeadOrGhost = function() return ${how === "dead"} end; leave(); tick(120); UnitIsDeadOrGhost = function() return false end; enter(329, "Stratholme")`);
      for (const kill of kills) s.run(`tick(180); boss(${kill.id}, ${lua(kill.name)})`);
      s.run("tick(60); leave()");
      const runs = uploaded();
      expect(runs.map((run) => run.state), how).toEqual(["COMPLETED", "COMPLETED"]);
      expect(runs[1]!.startedAt, how).toBe(started);
    }
  });
});
