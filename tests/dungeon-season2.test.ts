import { describe, expect, it } from "vitest";
import { reviseRules, validBracketedRules } from "../src/services/dungeon-november-rules.js";
import { observeSeason } from "../src/services/dungeon-season-observations.js";
import { proposeTarget, season2Proposal, TARGET_POLICY } from "../src/services/dungeon-season2.js";
import { addedRouteObservations } from "../src/services/dungeon-season2-admin.js";
import { publicRules, readRuleSnapshot, snapshotRules, type ScoreRun } from "../src/services/public-score.js";

// Observation only: Season 1 keeps its frozen rules; Season 2 is a proposal computed from what it saw.
const FROM = new Date("2026-11-04T23:00:00Z");
const rules = { ...publicRules(), evidencePolicy: "current-v1" as const };
const RAGEFIRE = 389; // Ragefire Chasm, levels 15-18, Season 1 target 20 minutes

let counter = 0;
function run(over: { crew: number; day: number; durationSec: number; completedBy?: string; levels?: number; instanceId?: number; startTrigger?: string }): ScoreRun {
  const started = new Date(FROM.getTime() + over.day * 86_400_000 + 3_600_000);
  const level = over.levels ?? 16;
  return { runId: `run-${++counter}`, instanceId: over.instanceId ?? RAGEFIRE, routeKey: null, difficultyId: 0, dungeonName: "Ragefire Chasm", durationSec: over.durationSec,
    endedAt: new Date(started.getTime() + over.durationSec * 1000), confirmations: 1,
    evidence: { startedAt: started, completedBy: over.completedBy ?? "final boss", encounters: [],
      ...(over.startTrigger ? { integrity: { version: 2, startWitness: "unknown", startTrigger: over.startTrigger, continuous: true } } : {}) },
    players: Array.from({ length: 5 }, (_, i) => ({ character: `crew${over.crew}-p${i}`, realm: "", className: null, role: null, level, minLevel: level, presentSec: over.durationSec })) };
}
const ragefire = (runs: ScoreRun[]) => observeSeason(runs, rules, FROM, null).routes.find(r => r.key === "389")!;

describe("Season 1 observations", () => {
  it("summarises ranked, unpenalised runs per route: count, median, quartiles", () => {
    const runs = [1500, 1200, 1800, 1400, 1600].map((durationSec, i) => run({ crew: i, day: i, durationSec }));
    expect(ragefire(runs)).toMatchObject({ count: 5, median: 1500, p25: 1400, p75: 1600, targetSec: 1200, bracket: "15-29" });
  });
  it("does not count manual completions, over-level groups or other maps, and reports unrated maps", () => {
    const runs = [run({ crew: 1, day: 1, durationSec: 1500 }), run({ crew: 2, day: 1, durationSec: 900, completedBy: "manual" }),
      run({ crew: 3, day: 1, durationSec: 900, levels: 19 }), run({ crew: 4, day: 1, durationSec: 2000, instanceId: 99999 })];
    const result = observeSeason(runs, rules, FROM, null);
    expect(result.routes.find(r => r.key === "389")).toMatchObject({ count: 1, median: 1500 });
    expect(result.penalisedRuns).toBe(1);
    expect(result.unrated).toEqual([{ instanceId: 99999, name: "Ragefire Chasm", count: 1, median: 2000, levels: [16, 16] }]);
  });
  it("counts one independent sample per crew and day, so farming adds no weight", () => {
    const farmed = Array.from({ length: 30 }, (_, i) => run({ crew: 1, day: 0, durationSec: 900 + i }));
    expect(ragefire(farmed)).toMatchObject({ count: 30, samples: 1, crews: 1, ready: false });
    const spread = Array.from({ length: 25 }, (_, i) => run({ crew: i % 6, day: Math.floor(i / 6), durationSec: 1500 }));
    expect(ragefire(spread)).toMatchObject({ ready: true, crews: 6, days: 5, independentMedian: 1500 });
  });
  it("leaves manual-start runs out of the independent sample and counts runs without start provenance", () => {
    const result = ragefire([run({ crew: 1, day: 1, durationSec: 1500, startTrigger: "manual" }), run({ crew: 2, day: 1, durationSec: 1500 })]);
    expect(result).toMatchObject({ count: 2, otherStart: 1, unverifiedStart: 1, samples: 1 });
  });
  it("never times a dungeon from runs that skipped a boss", () => {
    const kill = (id: number) => ({ id, success: true });
    const full = run({ crew: 1, day: 1, durationSec: 1500 }), rush = run({ crew: 2, day: 1, durationSec: 400 });
    full.evidence!.encounters = [430, 431, 433].map(kill);
    rush.evidence!.encounters = [kill(433)]; // Bazzalan only
    const result = observeSeason([full, rush], rules, FROM, null);
    expect(result.routes.find(r => r.key === "389")).toMatchObject({ count: 1, samples: 1, median: 1500 });
    expect(result).toMatchObject({ ratedRuns: 2, skipRuns: 1 });
  });
  it("ignores runs outside the season window", () => {
    expect(ragefire([run({ crew: 1, day: -3, durationSec: 1500 })])).toMatchObject({ count: 0, median: null });
  });
});

describe("target formula (Season 3, 26 December 2026)", () => {
  const sample = (samples: number, independentMedian: number | null, crews = 3) => ({ samples, independentMedian, crews });
  it("keeps the old estimate without a clear, and moves it toward fewer than 8 clears without calling it measured", () => {
    expect(proposeTarget(1200, undefined)).toMatchObject({ targetSec: 1200, basis: "carried" });
    expect(proposeTarget(1200, sample(0, null, 0))).toMatchObject({ targetSec: 1200, basis: "carried" });
    // 1200 x 2 ^ (4 / 12) = 1512 -> 1500: 4 clears against an estimate that weighs 8.
    expect(proposeTarget(1200, sample(4, 2400))).toMatchObject({ targetSec: 1500, basis: "blended" });
  });
  it("uses the median from 8 full clears by 3 groups, not from one group's 8", () => {
    expect(proposeTarget(1200, sample(8, 1700))).toMatchObject({ targetSec: 1680, basis: "measured" });
    expect(proposeTarget(1200, sample(8, 1700, 2))).toMatchObject({ basis: "blended" });
  });
  it("never moves further than half or double, or outside 5 minutes to 2 hours", () => {
    expect(proposeTarget(1200, sample(40, 9000)).targetSec).toBe(1200 * TARGET_POLICY.ceiling);
    expect(proposeTarget(1200, sample(40, 100)).targetSec).toBe(1200 * TARGET_POLICY.floor);
    expect(proposeTarget(400, sample(40, 100)).targetSec).toBe(300);
  });
});

describe("Season 2 proposal", () => {
  const start = new Date("2026-12-09T23:00:00Z");
  const spread = Array.from({ length: 25 }, (_, i) => run({ crew: i % 6, day: Math.floor(i / 6), durationSec: 1500 }));

  it("is a valid current-v2 rule set with measured targets and Season 1 levels, brackets and penalty", () => {
    const { rules: s2, rows, counts } = season2Proposal(rules, observeSeason(spread, rules, FROM, null).routes, start);
    expect(validBracketedRules(s2)).toBe(true);
    expect(s2.evidencePolicy).toBe("current-v2");
    expect(s2.targets["389"]).toBe(1500);
    expect(counts.measured).toBe(1);
    expect(counts.carried).toBe(rows.length - 1);
    expect(s2.brackets.slice(0, rules.brackets.length)).toEqual(rules.brackets);
    expect(s2.levelBands).toMatchObject(rules.levelBands);
    expect(s2.overlevelPenalty).toEqual(rules.overlevelPenalty);
    expect(s2.catalog.find(d => d.dungeonKey === "389")).toMatchObject({ targetSec: 1500, provisional: false });
    expect(s2.catalog.find(d => d.dungeonKey === "36")).toMatchObject({ provisional: true });
  });
  it("scores skips against a matching target and keeps the running season's softer curve and review hold (Season 3 would have lost them)", () => {
    const since = "2026-12-12T18:00:00.000Z";
    const running = reviseRules(rules, { bossScoring: { version: 2, since }, curve: { version: 1, exponent: 0.75, since }, fastReview: { version: 1, share: 0.4, since } });
    const next = season2Proposal(running, [], start, "current-v1").rules;
    expect(next).toMatchObject({ bossScoring: { version: 3, share: 0.5 }, curve: { version: 1, exponent: 0.75 }, fastReview: { version: 1, share: 0.4 } });
    expect(next.bossScoring).not.toHaveProperty("since");
    expect(validBracketedRules(next)).toBe(true);
    // The season after keeps a share that was measured again.
    const tuned = reviseRules(rules, { bossScoring: { version: 3, share: 0.6, since } });
    expect(season2Proposal(tuned, [], start, "current-v1").rules.bossScoring).toEqual({ version: 3, share: 0.6 });
    // An explicit choice still wins, and a season without the blocks gains none.
    expect(season2Proposal(running, [], start, "current-v1", undefined, null).rules.bossScoring).toBeUndefined();
    expect(season2Proposal(rules, [], start).rules.curve).toBeUndefined();
  });
  it("marks a target from fewer than 8 clears as an estimate", () => {
    const few = Array.from({ length: 4 }, (_, i) => run({ crew: i, day: i, durationSec: 2400 }));
    const { rules: next, rows } = season2Proposal(rules, observeSeason(few, rules, FROM, null).routes, start);
    expect(rows.find(r => r.key === "389")).toMatchObject({ basis: "blended", samples: 4, targetSec: 1500 });
    expect(next.catalog.find(d => d.dungeonKey === "389")).toMatchObject({ targetSec: 1500, provisional: true });
  });
  it("leaves Season 1's frozen rules untouched", () => {
    const before = JSON.stringify(rules);
    season2Proposal(rules, observeSeason(spread, rules, FROM, null).routes, start);
    expect(JSON.stringify(rules)).toBe(before);
    expect(rules.targets["389"]).toBe(1200);
  });
  it("keeps current-v2 only on the owner's reviewed path; every other freeze stays current-v1", () => {
    const s2 = season2Proposal(rules, [], start).rules;
    expect(snapshotRules(s2, start).rules.evidencePolicy).toBe("current-v1");
    expect(snapshotRules(s2, start, true).rules.evidencePolicy).toBe("current-v2");
    expect(readRuleSnapshot(snapshotRules(s2, start, true))).not.toBeNull();
    expect(snapshotRules(publicRules(), start).rules.evidencePolicy).toBe("current-v1");
  });
});

describe("Season 2 endgame targets from Season 1's clears (owner decision, 4 December 2026)", () => {
  const start = new Date("2026-12-09T23:00:00Z");
  const maraudon = Array.from({ length: 25 }, (_, i) => run({ crew: i % 6, day: Math.floor(i / 6), durationSec: 2400, levels: 50, instanceId: 349 }));
  const loaded = { window: { name: "Season 1", start: FROM, end: null }, rules, observations: observeSeason(maraudon, rules, FROM, null), runs: maraudon } as never;

  it("observes clears of a route Season 1 could not rate under the proposed Season 2 routes", () => {
    const added = addedRouteObservations(loaded, start);
    expect(added.map(r => r.key)).toContain("349");
    expect(added.find(r => r.key === "349")).toMatchObject({ count: 25, independentMedian: 2400, ready: true });
    expect(added.some(r => rules.routes.some(base => base.dungeonKey === r.key))).toBe(false);
  });
  it("gives that route a measured target instead of its design guess, and leaves routes without clears on the design target", () => {
    const { rules: s2, rows } = season2Proposal(rules, addedRouteObservations(loaded, start), start);
    expect(validBracketedRules(s2)).toBe(true);
    expect(rows.find(r => r.key === "349")).toMatchObject({ added: true, basis: "measured", targetSec: 2400, previousSec: 3000 });
    expect(s2.targets["349"]).toBe(2400);
    expect(s2.catalog.find(d => d.dungeonKey === "349")).toMatchObject({ provisional: false });
    expect(rows.find(r => r.key === "230")).toMatchObject({ added: true, basis: "carried", samples: 0, targetSec: 4200 });
  });
  it("has nothing to add without the window's runs", () => {
    expect(addedRouteObservations({ ...(loaded as object), runs: undefined } as never, start)).toEqual([]);
  });
});
