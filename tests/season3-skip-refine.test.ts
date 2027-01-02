import { describe, expect, it } from "vitest";
import { BOSS_SCORING_V3, matchedTarget, skipTarget } from "../src/services/dungeon-boss-scoring.js";
import { reviseRules, validBracketedRules } from "../src/services/dungeon-november-rules.js";
import { levelScenario } from "../src/services/dungeon-rating.js";
import { observeSeason } from "../src/services/dungeon-season-observations.js";
import { season2Proposal } from "../src/services/dungeon-season2.js";
import { addedRouteObservations, season2Embed } from "../src/services/dungeon-season2-admin.js";
import { publicRules, rateRun, type ScoreRun } from "../src/services/public-score.js";

// 27 December 2026 (Kevin: "refine the estimates and scoring with latest data, especially boss skips"): 46 skip runs of Season 2 showed that one
// skipped boss saves about half its part of the time and a run that leaves several out saves more of theirs. And Blackrock Depths counts
// for the levels that play it.

const SEASON2 = new Date("2026-12-09T23:00:00Z"), SEASON3 = new Date("2027-01-27T23:00:00Z");
const running = season2Proposal({ ...publicRules(), evidencePolicy: "current-v1" as const }, [], SEASON2, "current-v2", { version: 2, timePerLevel: 0.02, minParty: 3, maxOver: 3 }, { version: 2 }).rules;
const next = season2Proposal(running, [], SEASON3, "current-v1", running.scoring).rules;

describe("the target of a skip run", () => {
  it("takes half a boss's part for the first missed boss and three quarters for each further one", () => {
    const at = (killed: number, total = 6) => skipTarget(3600, { killed, total }, BOSS_SCORING_V3.share, BOSS_SCORING_V3.more);
    expect([6, 5, 4, 3, 2, 1].map((k) => at(k))).toEqual([3600, 3300, 2850, 2400, 1950, 1500]);
    expect(at(1, 2)).toBe(2700); // a dungeon with two bosses: one missed stays on the first step
  });
  it("keeps one share for every boss when the season has no second one", () => {
    const run = { key: "a", tally: { killed: 3, total: 6 }, missed: null };
    expect(matchedTarget(3600, run, { share: 0.5 })).toBe(2700);
    expect(matchedTarget(3600, run, { share: 0.5, more: 0.75 })).toBe(2400);
  });
  it("is what Season 3 gets, validates, and never reaches Season 2", () => {
    expect(next.bossScoring).toEqual({ version: 3, share: 0.5, more: 0.75 });
    expect(validBracketedRules(JSON.parse(JSON.stringify(next)))).toBe(true);
    expect(running.bossScoring).toEqual({ version: 2 });
    expect(() => reviseRules(next, { bossScoring: { version: 3, share: 0.5, more: 1.5 } })).toThrow();
    // The season after keeps it too.
    expect(season2Proposal(next, [], new Date("2027-04-01T23:00:00Z"), "current-v1").rules.bossScoring).toEqual(next.bossScoring);
  });
  it("still lets no skip lower a run's score", () => {
    for (let total = 2; total <= 9; total++) for (let killed = 1; killed < total; killed++) {
      const target = skipTarget(3600, { killed, total }, 0.5, 0.75);
      expect(target).toBeGreaterThan(3600 * killed / total); // always asks for less haste than "time per boss killed"
      expect(target).toBeLessThan(skipTarget(3600, { killed: killed + 1, total }, 0.5, 0.75) + 1);
    }
  });
});

describe("Blackrock Depths in Season 3", () => {
  const clear = (level: number, i: number): ScoreRun => {
    const started = new Date(SEASON2.getTime() + (i + 3) * 86_400_000), at = started.getTime() / 1000;
    return { runId: `brd${level}-${i}`, instanceId: 230, routeKey: null, difficultyId: 0, dungeonName: "Blackrock Depths", durationSec: 4800, endedAt: new Date(started.getTime() + 4_800_000), confirmations: 1,
      evidence: { startedAt: started, completedBy: "final boss", encounters: ["General Angerforge", "Golem Lord Argelmach", "Ambassador Flamelash", "Magmus", "Emperor Dagran Thaurissan"].map((name, n) => ({ name, success: true, startedAt: at + 10 + n * 20, at: at + 20 + n * 20, source: "native" })) },
      players: Array.from({ length: 5 }, (_, p) => ({ character: `c${i}p${p}`, realm: "", className: null, role: null, level, minLevel: level, presentSec: 4800 })) };
  };
  it("counts for levels 48 to 60 in the 45-59 bracket; Season 2 keeps level 60 only", () => {
    expect(running.routeBracket["230"]).toBe("60");
    expect(levelScenario(running, "230", 57, SEASON2).fit).toBe("below");
    expect(next.routeBracket["230"]).toBe("45-59");
    expect(levelScenario(next, "230", 47, SEASON3).fit).toBe("below");
    for (const level of [48, 52, 54, 57, 59, 60]) expect(levelScenario(next, "230", level, SEASON3).fit).toBe("ok");
    expect(next.brackets).toEqual(running.brackets);
  });
  it("gets its first target from the clears Season 2 did not rank, and the owner's review says it moved", () => {
    const runs = Array.from({ length: 8 }, (_, i) => clear(56, i));
    expect(rateRun(runs[0]!, running).score).toBeNull();
    const window = { name: "Season 2", start: SEASON2, end: null };
    const observations = observeSeason(runs, running, SEASON2, null);
    const loaded = { window, rules: running, observations, runs } as never;
    const seen = [...observations.routes, ...addedRouteObservations(loaded, SEASON3)];
    const proposal = season2Proposal(running, seen, SEASON3, "current-v1", running.scoring);
    expect(proposal.rows.find((r) => r.key === "230")).toMatchObject({ basis: "measured", targetSec: 4800, bracket: "45-59", samples: 8 });
    expect(JSON.stringify(season2Embed({ loaded, startsAt: SEASON3, proposal }).data)).toContain("Blackrock Depths (now levels 54-59, bracket 45-59)");
    expect(addedRouteObservations(loaded, new Date("2026-12-01T00:00:00Z")).some((r) => r.key === "230")).toBe(false);
  });
});
