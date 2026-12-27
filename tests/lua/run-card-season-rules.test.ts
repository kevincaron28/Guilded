import { afterEach, describe, expect, it } from "vitest";
import { newLuaSession, type LuaSession } from "./harness.js";
import { provisionalSeasonRules } from "../../src/services/dungeon-bracket-season.js";
import { SCORING_V2, season2Proposal } from "../../src/services/dungeon-season2.js";
import { bracketedVerdict, verdictPoints, type RatingRun } from "../../src/services/dungeon-rating.js";
import { reviseRules } from "../../src/services/dungeon-november-rules.js";
import { addonLevelRule, withRouteBosses } from "../../src/services/addon-season-rules.js";
import { dungeonBoardToLua } from "../../companion/standings-format.mjs";
import { ROUTE_BOSSES } from "../../src/services/dungeon-bosses.js";
import { SEASON2_ENDGAME_ROUTES } from "../../src/services/dungeon-endgame-routes.js";
import { ENDGAME_WINGS } from "../../src/services/dungeon-rating.js";

// 12 Dec 2026 scoring review: the end-of-run card estimated with an October 2026 table of 18 routes ("Unrated" for every Season 2
// endgame run, the old 10%-a-level penalty). It now reads the active season's rules from the board the companion writes, and must
// give exactly what the bot gives the same run.
const rules = season2Proposal(provisionalSeasonRules().rules, [], new Date("2026-12-09T23:00:00Z"), "current-v1", SCORING_V2).rules;
const NOW = new Date("2026-12-12T12:00:00Z");
const board = {
  season: "Season 2", status: "ACTIVE", id: "s2", ratingVersion: 6, detailsAvailable: true, provisionalTargets: false, brackets: rules.brackets,
  profiles: [], rows: [], levelRule: addonLevelRule(rules), catalog: withRouteBosses(rules.catalog.map((d) => ({ ...d })), rules)
};

let session: LuaSession | undefined;
afterEach(() => session?.close());
function load(on: typeof board = board) {
  session = newLuaSession();
  session.run(dungeonBoardToLua(on, "2026-12-12T12:00:00Z").join("\n"));
  session.run("NS={getDb=function() return {dungeonBoard=GuildedDungeonBoard} end}");
  session.load("Modules/RunResults.lua");
  return session;
}
const names = (key: string, pick: (b: { name: string; optional?: boolean; final?: boolean }) => boolean) => ROUTE_BOSSES.find((r) => r.key === key)!.bosses.filter(pick).map((b) => ({ id: b.ids[0], name: b.name }));
interface Case { label: string; instanceId: number; levels: number[]; seconds: number; kills: { id?: number | undefined; name: string }[] }
function botPoints(c: Case, under: typeof rules = rules): number | null {
  const began = new Date(NOW.getTime() - c.seconds * 1000);
  const run: RatingRun = { instanceId: c.instanceId, difficultyId: 0, durationSec: c.seconds, completedBy: "final boss", startedAt: began, endedAt: NOW, createdAt: NOW, runRef: c.label,
    competitionData: { players: c.levels.map((l, i) => ({ name: `P${i}`, level: l, minLevel: l })), encounters: c.kills.map((k, i) => ({ ...k, success: true, startedAt: Math.floor(began.getTime() / 1000) + i * 10, at: Math.floor(began.getTime() / 1000) + i * 10 + 5 })) },
    players: c.levels.map((_, i) => ({ character: `P${i}`, memberId: `m${i}`, member: { displayName: `P${i}` }, presentSec: c.seconds })) };
  const verdict = bracketedVerdict(run, under);
  return verdict.reason ? null : verdictPoints(c.seconds, verdict);
}
function cardPoints(s: LuaSession, c: Case): string {
  const players = c.levels.map((l, i) => `P${i}={level=${l},minLevel=${l}}`).join(",");
  const kills = c.kills.map((k) => `{${k.id ? `id=${k.id},` : ""}name=${JSON.stringify(k.name)},success=true}`).join(",");
  return s.run(`local m=NS.runResults.estimate({state="COMPLETED",completedBy="final boss",gameEdition="forever",instanceId=${c.instanceId},difficultyId=0,durationSec=${c.seconds},players={${players}},encounters={${kills}}})
    return tostring(m.points).."|"..tostring(m.reason)`);
}

describe("end-of-run card under the active season's rules", () => {
  const full = (key: string) => names(key, (b) => !b.optional);
  const cases: Case[] = [
    { label: "Upper Spire full clear (Solakar optional now)", instanceId: 229, levels: [60, 60, 60, 60, 60], seconds: 3000, kills: full("229:upper") },
    { label: "Upper Spire rush to Drakkisath", instanceId: 229, levels: [60, 60, 60, 60, 60], seconds: 1500, kills: names("229:upper", (b) => !!b.final) },
    { label: "Lower Spire with two players 2 under", instanceId: 229, levels: [58, 58, 60, 60, 60], seconds: 2400, kills: full("229:lower") },
    { label: "Maraudon Princess rush", instanceId: 349, levels: [50, 50, 50, 50, 50], seconds: 900, kills: names("349", (b) => b.name === "Landslide" || !!b.final) },
    { label: "Maraudon full with an optional kill", instanceId: 349, levels: [50, 50, 50, 50, 50], seconds: 3600, kills: [...full("349"), ...names("349", (b) => b.name === "Rotgrip")] },
    { label: "Ragefire two levels over", instanceId: 389, levels: [20, 18, 17], seconds: 1100, kills: full("389") },
    { label: "Ragefire four levels over", instanceId: 389, levels: [22, 18, 17], seconds: 1100, kills: full("389") },
    { label: "Ragefire party of two", instanceId: 389, levels: [17, 17], seconds: 1100, kills: full("389") }
  ];
  for (const c of cases) {
    it(c.label, () => {
      const s = load();
      const [points] = cardPoints(s, c).split("|");
      const bot = botPoints(c);
      expect(points).toBe(bot === null ? "nil" : String(bot));
    });
  }
  it("explains the estimate with the bosses, and keeps the old table without season rules", () => {
    const s = load();
    s.run('GuildedDungeonBoard.levelRule=nil');
    const rush = cases[1]!;
    // Without season rules the old public table answers, which now knows the endgame routes too (Upper Spire: 75 min target).
    expect(cardPoints(s, rush)).toBe("400|nil");
    session!.close();
    const t = load();
    const kills = rush.kills.map((k) => `{id=${k.id},name=${JSON.stringify(k.name)},success=true}`).join(",");
    const text = t.run(`return NS.runResults.breakdown({state="COMPLETED",completedBy="final boss",instanceId=229,difficultyId=0,durationSec=1500,players={A={level=60},B={level=60},C={level=60}},encounters={${kills}}})`);
    expect(text).toContain("bosses 1/4");
    expect(text).toContain("Estimate with this season's rules");
  });
});

// The scoring review fixes switched on (skips cost time, curve 0.75, review hold under 40%): the card still gives the bot's number.
describe("end-of-run card with the scoring review fixes on", () => {
  const fixed = reviseRules(rules, { bossScoring: { version: 2 }, curve: { version: 1, exponent: 0.75 }, fastReview: { version: 1, share: 0.4 } });
  const fixedBoard = { ...board, levelRule: addonLevelRule(fixed), catalog: withRouteBosses(fixed.catalog.map((d) => ({ ...d })), fixed) };
  const full = (key: string) => names(key, (b) => !b.optional);
  const cases: Case[] = [
    { label: "Upper Spire full clear", instanceId: 229, levels: [60, 60, 60, 60, 60], seconds: 3000, kills: full("229:upper") },
    { label: "Upper Spire rush to Drakkisath (skips cost time)", instanceId: 229, levels: [60, 60, 60, 60, 60], seconds: 1500, kills: names("229:upper", (b) => !!b.final) },
    { label: "Lower Spire fast full clear (softer curve)", instanceId: 229, levels: [60, 60, 60, 60, 60], seconds: 2400, kills: full("229:lower") },
    { label: "Maraudon Princess rush", instanceId: 349, levels: [50, 50, 50, 50, 50], seconds: 1500, kills: names("349", (b) => b.name === "Landslide" || !!b.final) },
    { label: "Ragefire much too fast (held for review)", instanceId: 389, levels: [17, 17, 17], seconds: 200, kills: full("389") }
  ];
  for (const c of cases) {
    it(c.label, () => {
      const s = load(fixedBoard);
      const [points, reason] = cardPoints(s, c).split("|");
      const bot = botPoints(c, fixed);
      expect(points).toBe(bot === null ? "nil" : String(bot));
      if (bot === null && c.seconds === 200) expect(reason).toContain("officer");
    });
  }
});

// Season 3 (boss rule 3): the target matches the bosses a run killed. The card gives the bot's number, and an addon or companion from
// before the rule reads it as a season with no boss rule instead of the old cap.
describe("end-of-run card under Season 3 rules", () => {
  const three = reviseRules(rules, { bossScoring: { version: 3, share: 0.5, more: 0.75 }, curve: { version: 1, exponent: 0.75 }, fastReview: { version: 1, share: 0.4 } });
  const threeBoard = { ...board, levelRule: addonLevelRule(three), catalog: withRouteBosses(three.catalog.map((d) => ({ ...d })), three) };
  const full = (key: string) => names(key, (b) => !b.optional);
  const cases: Case[] = [
    { label: "Upper Spire full clear", instanceId: 229, levels: [60, 60, 60, 60, 60], seconds: 3000, kills: full("229:upper") },
    { label: "Upper Spire rush to Drakkisath", instanceId: 229, levels: [60, 60, 60, 60, 60], seconds: 1500, kills: names("229:upper", (b) => !!b.final) },
    { label: "Lower Spire, one boss skipped, two players 2 under", instanceId: 229, levels: [58, 58, 60, 60, 60], seconds: 2400, kills: full("229:lower").slice(1) },
    { label: "Maraudon Princess rush", instanceId: 349, levels: [50, 50, 50, 50, 50], seconds: 1500, kills: names("349", (b) => b.name === "Landslide" || !!b.final) },
    { label: "Ragefire rush, much too fast even for its bosses", instanceId: 389, levels: [17, 17, 17], seconds: 200, kills: names("389", (b) => !!b.final) }
  ];
  for (const c of cases) it(c.label, () => {
    const [points] = cardPoints(load(threeBoard), c).split("|");
    const bot = botPoints(c, three);
    expect(points).toBe(bot === null ? "nil" : String(bot));
  });
  it("never tells an older addon to cap skip runs", () => {
    expect(addonLevelRule(three)).toMatchObject({ bossRule: false, skipShare: 0.5, skipMore: 0.75 });
    expect(addonLevelRule(three)).not.toHaveProperty("bossVersion");
    expect(dungeonBoardToLua(threeBoard, "2026-12-12T12:00:00Z").join("\n")).toContain("skipShare = 0.5, skipMore = 0.75");
  });
});

// 16 Dec 2026 (Kevin: Sunken Temple and other routes showed no target): the old public table the card falls back to when no season
// board is loaded had only the 18 routes of October 2026, so every Season 2 endgame run said "No public target for this route".
describe("end-of-run card without season rules", () => {
  for (const route of SEASON2_ENDGAME_ROUTES) {
    it(`has a target for ${route.planId}`, () => {
      const s = load();
      s.run("GuildedDungeonBoard=nil");
      const wing = route.key.includes(":") ? (ENDGAME_WINGS[route.instanceId as keyof typeof ENDGAME_WINGS] as readonly (readonly [string, readonly string[]])[]).find(([w]) => route.key.endsWith(`:${w}`))![1][0] : undefined;
      const kills = wing ? `{name=${JSON.stringify(wing)},success=true}` : "";
      const result = s.run(`local m=NS.runResults.estimate({state="COMPLETED",completedBy="final boss",gameEdition="forever",instanceId=${route.instanceId},difficultyId=0,durationSec=${route.minutes * 60},players={A={level=${route.max}},B={level=${route.max}},C={level=${route.min}}},encounters={${kills}}})
        return tostring(m.points).."|"..tostring(m.reason).."|"..tostring(m.target).."|"..tostring(m.minLevel).."|"..tostring(m.maxLevel)`);
      expect(result).toBe(`200|nil|${route.minutes * 60}|${route.min}|${route.max}`);
    });
  }
});
