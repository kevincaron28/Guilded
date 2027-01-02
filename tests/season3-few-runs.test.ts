import { describe, expect, it } from "vitest";
import { addonLevelRule } from "../src/services/addon-season-rules.js";
import { SEASON3_BANDS, SEASON3_MAX_UNDER } from "../src/services/dungeon-endgame-routes.js";
import { leniencyOf, validBracketedRules } from "../src/services/dungeon-november-rules.js";
import { levelScenario } from "../src/services/dungeon-rating.js";
import { observeSeason } from "../src/services/dungeon-season-observations.js";
import { proposeSkips, season2Proposal, SCORING_V2 } from "../src/services/dungeon-season2.js";
import { publicRules, rateRun, type ScoreRun } from "../src/services/public-score.js";

// 1 January 2027 (Kevin: "analyse Blackrock Depths and other dungeons that have very few ranked runs and see if we should adapt scoring for those").
// docs/plans/SEASON3_FEW_RUNS_2027-01-01.md: most of those runs were left out for the group's levels, not for a fault.

const SEASON2 = new Date("2026-12-09T23:00:00Z"), SEASON3 = new Date("2027-01-27T23:00:00Z");
const running = season2Proposal({ ...publicRules(), evidencePolicy: "current-v1" as const }, [], SEASON2, "current-v1", SCORING_V2, { version: 2 }).rules;
const next = season2Proposal(running, [], SEASON3, "current-v1", SCORING_V2).rules;

const clear = (instanceId: number, bosses: string[], levels: number[], durationSec: number, i = 0, start = SEASON3): ScoreRun => {
  const started = new Date(start.getTime() + (i + 1) * 86_400_000), at = started.getTime() / 1000;
  return { runId: `r${instanceId}-${i}-${levels[0]}`, instanceId, routeKey: null, difficultyId: 0, dungeonName: "x", durationSec, endedAt: new Date(started.getTime() + durationSec * 1000), confirmations: 1,
    evidence: { startedAt: started, completedBy: "final boss", encounters: bosses.map((name, n) => ({ name, success: true, startedAt: at + 10 + n * 20, at: at + 20 + n * 20 })) } as never,
    players: levels.map((level, p) => ({ character: `c${i}p${p}`, realm: "", className: null, role: null, level, minLevel: level, presentSec: durationSec })) };
};
const MAUL_EAST = ["Zevrim Thornhoof", "Hydrospawn", "Lethtendris", "Alzzin the Wildshaper"];

describe("groups below a dungeon's levels", () => {
  it("score up to 6 levels under from Season 3, and Season 2 keeps its 2", () => {
    expect(leniencyOf(running)).toMatchObject({ belowLevels: 2, overLevels: 3 });
    expect(leniencyOf(next)).toMatchObject({ belowLevels: SEASON3_MAX_UNDER, overLevels: 3 });
    expect(validBracketedRules(JSON.parse(JSON.stringify(next)))).toBe(true);
    expect(running.scoring).toEqual(SCORING_V2);
    expect(levelScenario(running, "429:east", 55, SEASON2).fit).toBe("below");
    expect(levelScenario(next, "429:east", 54, SEASON3)).toMatchObject({ fit: "ok", targetSec: Math.round(next.targets["429:east"]! * 1.12) });
    expect(levelScenario(next, "429:east", 53, SEASON3).fit).toBe("below");
  });
  it("a Dire Maul East clear at level 55 counts in Season 3 only", () => {
    const run = clear(429, MAUL_EAST, [60, 58, 57, 56, 55], 1920);
    expect(rateRun(run, running)).toMatchObject({ score: null, reason: "Below level range" });
    expect(rateRun(run, next).score?.points).toBeGreaterThan(100);
  });
  it("never set a target: only clears within 2 levels are timed", () => {
    const runs = [...Array.from({ length: 4 }, (_, i) => clear(429, MAUL_EAST, [60, 60, 60, 60, 58], 1500, i)), ...Array.from({ length: 4 }, (_, i) => clear(429, MAUL_EAST, [60, 60, 60, 60, 55], 4000, i + 4))];
    expect(runs.every(r => rateRun(r, next).score)).toBe(true);
    expect(observeSeason(runs, next, SEASON3, null).routes.find(r => r.key === "429:east")).toMatchObject({ count: 4, independentMedian: 1500 });
  });
  it("the addon gets the same limit with the season's rules, so no addon release is needed", () => {
    expect(addonLevelRule(next)).toMatchObject({ belowLevels: SEASON3_MAX_UNDER, overLevels: 3 });
  });
});

describe("dungeons nobody runs at the levels their band asks for", () => {
  it("move to the levels of the groups that clear them, inside one bracket", () => {
    for (const [key, to] of Object.entries(SEASON3_BANDS)) {
      const bracket = next.brackets.find(b => b.key === to.bracket)!;
      expect([key, to.min >= bracket.min && to.max <= bracket.max]).toEqual([key, true]);
      expect(next.routeBracket[key]).toBe(to.bracket);
      expect(next.levelBands[key]).toMatchObject({ min: to.min, max: to.max });
    }
    expect(running.levelBands["189:graveyard"]).toMatchObject({ min: 26, max: 29 });
    for (const [key, level] of [["189:graveyard", 37], ["2998", 33], ["3039", 48], ["70", 49]] as const) {
      expect([key, levelScenario(running, key, level, SEASON2).fit]).toEqual([key, "carry"]);
      expect([key, levelScenario(next, key, level, SEASON3).fit]).toEqual([key, "ok"]);
    }
    // A level 60 farming any of them is still a carry.
    for (const key of ["189:graveyard", "2998", "3039", "70"]) expect(levelScenario(next, key, 60, SEASON3).fit).toBe("carry");
  });
  it("leave enough dungeons in every bracket for its best ones", () => {
    for (const b of next.brackets) expect(Object.values(next.routeBracket).filter(k => k === b.key).length).toBeGreaterThanOrEqual(b.bestCount);
  });
});

describe("a short route that the review hold keeps almost whole", () => {
  const skip = { missed: ["Noxxion", "Razorlash"], count: 4, samples: 4, crews: 4, median: 886, held: 4, topShare: null };
  it("gets its own time from 4 clears; any other short route still needs 8", () => {
    expect(proposeSkips("349", 4260, { skips: [skip] })).toMatchObject([{ dungeonKey: "349", runs: 4, part: 0.208 }]);
    expect(proposeSkips("349", 4260, { skips: [{ ...skip, held: 2 }] })).toEqual([]);
    expect(proposeSkips("349", 4260, { skips: [{ ...skip, samples: 3, count: 3, held: 3 }] })).toEqual([]);
    expect(proposeSkips("349", 4260, { skips: [{ ...skip, crews: 1 }] })).toEqual([]);
  });
});
