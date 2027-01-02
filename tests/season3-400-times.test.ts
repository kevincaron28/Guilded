import { describe, expect, it } from "vitest";
import { addonLevelRule, withRouteBosses } from "../src/services/addon-season-rules.js";
import { ROUTE_BOSSES } from "../src/services/dungeon-bosses.js";
import { seasonRuleTexts } from "../src/services/dungeon-boss-scoring.js";
import { createBracketedDungeonRules, reviseRules, validBracketedRules, type BracketedRules } from "../src/services/dungeon-november-rules.js";
import { calculateDungeonRating, frozenRating, levelScenario, REVIEW_HOLD_REASON, timeRating, type RatingRun } from "../src/services/dungeon-rating.js";
import { commonShare, measuredShare, pointsForTime, proposeShare, routeTimes, scoreTimes, timeForPoints, TOP_POLICY } from "../src/services/dungeon-score-times.js";
import { observeSeason } from "../src/services/dungeon-season-observations.js";
import { nextPlannedStart, SCORING_V2, season2Proposal, seasonNameAt } from "../src/services/dungeon-season2.js";
import { addedRouteObservations, season2Embed } from "../src/services/dungeon-season2-admin.js";
import { appScoring } from "../src/services/leaderboard-app-json.js";
import { rankRuns, type LeaderRun } from "../src/services/public-leaderboard.js";
import { addedRules, characterScores, publicRules, rateRun, scoreBasis, type ScoreRun } from "../src/services/public-score.js";
import { seasonMeasureLines, seasonReach } from "../src/services/season-measure-report.js";
import { scoreFormula, scoreNotes, scoreStepRows } from "../src/services/score-explain.js";

// Kevin, 1 January 2027: "make sure the time for 400 is perfectly optimal, achievable but difficult to achieve, take example on Raider.IO
// scoring in retail". Season 3 gives each dungeon a time for 200 and one for 400; Season 2 keeps its one curve to the last point.

const SEASON2 = new Date("2026-12-09T23:00:00Z"), SEASON3 = new Date("2027-01-27T23:00:00Z");
const plain = season2Proposal({ ...publicRules(), evidencePolicy: "current-v1" as const }, [], SEASON2, "current-v1", SCORING_V2, { version: 2 }).rules;
/** Season 2 as it runs since 12 December: skips cost time, the softer curve, the review hold under 40%. */
const running = reviseRules(plain, { bossScoring: { version: 2 }, curve: { version: 1, exponent: 0.75 }, fastReview: { version: 1, share: 0.4 } });
const SCHOLO = "289", TEMPLE = "109";
const t = (en: string) => en;

let n = 0;
function run(o: { key: string; seconds: number; crew?: number; day?: number; level?: number; without?: string[]; from?: Date; names?: string[]; realm?: string }): ScoreRun {
  const route = ROUTE_BOSSES.find((r) => r.key === o.key)!;
  const started = new Date((o.from ?? SEASON3).getTime() + ((o.day ?? 0) * 24 + 1) * 3_600_000), at = started.getTime() / 1000;
  const kills = route.bosses.filter((b) => !b.optional && !o.without?.includes(b.name));
  return { runId: `r${++n}`, instanceId: route.instanceId, routeKey: o.key, difficultyId: 0, dungeonName: route.name, durationSec: o.seconds, endedAt: new Date(started.getTime() + o.seconds * 1000), confirmations: 1,
    evidence: { startedAt: started, completedBy: "final boss", encounters: kills.map((b, i) => ({ id: b.ids[0], name: b.name, success: true, source: "native", startedAt: at + 5 + i * 10, at: at + 10 + i * 10 })) },
    players: (o.names ?? Array.from({ length: 5 }, (_, i) => `c${o.crew ?? 0}p${i}`)).map((character) => ({ character, realm: "", className: null, role: null, level: o.level ?? 60, minLevel: o.level ?? 60, presentSec: o.seconds })) };
}
/** Clears by different groups on different days, spread evenly from `fast` to `slow`. */
const spread = (key: string, count: number, fast: number, slow: number, more: Partial<Parameters<typeof run>[0]> = {}) =>
  Array.from({ length: count }, (_, i) => run({ key, seconds: Math.round(fast + (slow - fast) * i / (count - 1)), crew: i, day: i % 30, from: SEASON2, ...more }));
const propose = (runs: ScoreRun[], base: BracketedRules = running) => season2Proposal(base, observeSeason(runs, base, SEASON2, null).routes, SEASON3, "current-v1", SCORING_V2);
const clears = [...spread(SCHOLO, 41, 1500, 3900), ...spread(TEMPLE, 30, 3000, 5200, { level: 52 })];
const next = propose(clears).rules;
const points = (r: ScoreRun, rules = next) => rateRun(r, rules).score?.points;

describe("Season 2 stays exactly as it is", () => {
  it("has no 400 times, in its rules, on its pages or on its addon board", () => {
    expect(running).not.toHaveProperty("topScore");
    expect(season2Proposal({ ...publicRules(), evidencePolicy: "current-v1" }, [], SEASON2, "current-v1", SCORING_V2).rules).not.toHaveProperty("topScore");
    expect(JSON.stringify([addonLevelRule(running), withRouteBosses(running.catalog, running)])).not.toMatch(/top(Share|Hold)|skips/);
    expect(seasonRuleTexts("en", running).join(" ")).toContain("A run faster than 40% of the target waits");
    expect(scoreStepRows(t, running).map(([, value]) => value)).toEqual([200, 336, 119]);
    expect(JSON.stringify(appScoring(t, "en", running, { bracket: (k) => k, dungeon: (r) => r.name, run: () => "" }, null, "s2", SEASON2))).not.toMatch(/topSec|estimate/);
  });
  it("scores every time by its own formula, to the point, and holds the same runs", () => {
    const target = running.targets[SCHOLO]!;
    for (let seconds = 600; seconds <= 9000; seconds += 37) {
      const verdict = rateRun(run({ key: SCHOLO, seconds, from: SEASON2 }), running);
      if (seconds < 0.4 * target) expect(verdict).toEqual({ score: null, reason: REVIEW_HOLD_REASON });
      else expect(verdict.score).toEqual({ key: SCHOLO, bracket: "60", points: Math.max(50, Math.min(400, Math.round(200 * (target / seconds) ** 0.75))), penaltyPercent: 0, bosses: { killed: 7, total: 7 } });
    }
  });
  it("cannot gain them while it runs", () => {
    const added = addedRules(running, next);
    expect(added?.rules ?? {}).not.toHaveProperty("topScore");
    expect(reviseRules(running, { curve: { version: 1, exponent: 0.8 } })).not.toHaveProperty("topScore");
  });
});

describe("where the 400 time comes from", () => {
  it("carries the lead of the fastest tenth on to about 1 group in 100, and one freak run does not move it", () => {
    const times = Array.from({ length: 41 }, (_, i) => 1500 + 60 * i);
    expect(measuredShare(times)).toBeCloseTo((1740 / 2700) ** (2.326 / 1.2816), 5);
    expect(measuredShare([300, ...times.slice(1)])).toBe(measuredShare(times));
    expect(measuredShare(times.slice(0, TOP_POLICY.minSamples - 1))).toBeNull();
  });
  it("leans on the well-run dungeons while a dungeon has few clears, within limits, on a round time", () => {
    expect(commonShare([])).toBe(TOP_POLICY.share);
    expect(commonShare([{ share: 0.5, samples: 30 }, { share: 0.9, samples: 5 }, { share: null, samples: 40 }])).toBeCloseTo(0.5);
    expect(proposeShare(null, 3, 0.6, 2400)).toBe(0.6);
    const own = (samples: number) => proposeShare(0.7, samples, 0.6, 2400);
    expect(own(5)).toBeLessThan(own(12));
    expect(own(12)).toBeLessThan(own(200));
    expect(proposeShare(0.1, 500, 0.6, 4981)).toBeGreaterThanOrEqual(0.4);
    expect(proposeShare(0.99, 500, 0.6, 2400)).toBe(0.75);
    for (const target of [900, 1260, 2700, 4980]) expect(Math.round(proposeShare(0.55, 20, 0.62, target) * target) % TOP_POLICY.roundSec).toBe(0);
  });
  it("is one place to read: every rated dungeon, with the ones on few clears marked", () => {
    const rows = scoreTimes(next);
    expect(rows.map((r) => r.key).sort()).toEqual(Object.keys(next.targets).sort());
    for (const r of rows) {
      expect(r.sec200).toBe(next.targets[r.key]);
      expect([r.sec400 < r.sec350, r.sec350 < r.sec300, r.sec300 < r.sec200]).toEqual([true, true, true]);
      expect(r.estimate).toBe(![SCHOLO, TEMPLE].includes(r.key));
    }
    expect(routeTimes(next, SCHOLO)).toMatchObject({ bracket: "60", sec200: 2700, runs: 41, estimate: false });
    expect(routeTimes(next, "999")).toBeNull();
    // A season without them still answers, from its one curve.
    expect(routeTimes(running, SCHOLO)).toMatchObject({ sec400: Math.round(running.targets[SCHOLO]! * 2 ** (-1 / 0.75)), estimate: false });
  });
  it("is stored with the season and stays: a later change of rules keeps it, and the next season measures again", () => {
    expect(validBracketedRules(JSON.parse(JSON.stringify(next)))).toBe(true);
    expect(reviseRules(next, { fastReview: null }).topScore).toEqual(next.topScore);
    expect(season2Proposal(next, [], new Date("2027-04-01T23:00:00Z"), "current-v1", SCORING_V2).rules.topScore!.routes[SCHOLO]).toEqual({ share: 0.6, runs: 0 });
    expect(() => createBracketedDungeonRules({ ...next, recalibrations: next.recalibrations, topScore: { ...next.topScore, share: 0.95 } })).toThrow();
  });
});

describe("points in a season with 400 times", () => {
  const scholo = routeTimes(next, SCHOLO)!;
  it("gives 200, 300 and 400 at the times it names, more for every faster run, never above 400", () => {
    expect([scholo.sec200, scholo.sec300, scholo.sec400].map((seconds) => points(run({ key: SCHOLO, seconds })))).toEqual([200, 300, 400]);
    expect(points(run({ key: SCHOLO, seconds: scholo.sec400 - 60 }))).toBe(400);
    let before = 401;
    for (let seconds = scholo.sec400; seconds < 3 * scholo.sec200; seconds += 11) { const now = points(run({ key: SCHOLO, seconds }))!; expect(now).toBeLessThanOrEqual(before); before = now; }
  });
  it("scores a run slower than the target as the season's curve always did", () => {
    for (const seconds of [2700, 3000, 4000, 6000, 12000]) expect(pointsForTime(seconds, 2700, 0.75, 0.5)).toBe(timeRating(seconds, 2700, 0.75));
    expect(pointsForTime(0, 2700, 0.75, 0.5)).toBe(0);
    for (const value of [200, 250, 300, 399, 400]) expect(pointsForTime(timeForPoints(value, 2700, 0.75, 0.55), 2700, 0.75, 0.55)).toBe(value);
  });
  it("moves both times with the group's levels, in the score and in the hints", () => {
    const share = next.topScore!.routes[SCHOLO]!.share, target = Math.round(scholo.sec200 * 1.04);
    expect(points(run({ key: SCHOLO, seconds: Math.round(target * share), level: 58 }))).toBe(400);
    expect(levelScenario(next, SCHOLO, 58, SEASON3)).toEqual({ fit: "ok", targetSec: target, penaltyPercent: 0, topShare: share });
    expect(levelScenario(running, SCHOLO, 58, SEASON2)).not.toHaveProperty("topShare");
  });
  it("never holds an honest 400, and still holds a run far under it until somebody approves it", () => {
    const held = Math.floor(TOP_POLICY.hold * scholo.sec400) - 1;
    expect(points(run({ key: SCHOLO, seconds: held + 2 }))).toBe(400);
    expect(rateRun(run({ key: SCHOLO, seconds: held }), next).reason).toBe(REVIEW_HOLD_REASON);
    expect(points({ ...run({ key: SCHOLO, seconds: held }), reviewedAt: SEASON3 })).toBe(400);
  });
  it("gives the guild board the same points, and its stored row checks out", () => {
    const site = run({ key: SCHOLO, seconds: 2000 });
    const guild: RatingRun = { instanceId: 289, difficultyId: 0, durationSec: 2000, startedAt: site.evidence!.startedAt, endedAt: site.endedAt, completedBy: "final boss", dungeonName: "Scholomance", runRef: "g",
      competitionData: { players: site.players.map((p) => ({ name: p.character, level: 60, minLevel: 60 })), encounters: site.evidence!.encounters },
      players: site.players.map((p) => ({ character: p.character, memberId: p.character, presentSec: 2000, member: { displayName: p.character } })) };
    const [row] = calculateDungeonRating([guild], next);
    expect(row!.points).toBe(points(site));
    expect(frozenRating([row!])).not.toBeNull();
    expect(frozenRating([{ ...row!, details: [{ ...row!.details![0]!, topShare: 0.79 }] }])).toBeNull();
  });
  it("ranks the faster of two runs at 400 first, on a dungeon's list and among players", () => {
    const quick = run({ key: SCHOLO, seconds: scholo.sec400 - 90, names: ["Zed", "b", "c", "d", "e"] }), slower = run({ key: SCHOLO, seconds: scholo.sec400 - 10, names: ["Abe", "g", "h", "i", "j"] });
    expect([points(quick), points(slower)]).toEqual([400, 400]);
    expect(rankRuns([slower, quick] as LeaderRun[], next).map((row) => [row.run.runId, row.rank])).toEqual([[quick.runId, 1], [slower.runId, 2]]);
    expect(characterScores([slower, quick], next).map((row) => row.player.character).indexOf("Zed")).toBeLessThan(5);
    // Somebody who made both keeps the faster one.
    const both = [slower, { ...quick, players: slower.players }];
    expect(characterScores(both, next).find((row) => row.player.character === "Abe")!.routes[0]!.run.runId).toBe(quick.runId);
  });
});

describe("short routes", () => {
  const QUICK = ["Jammal'an the Prophet", "Dreamscythe", "Weaver", "Atal'alarion"];
  const quickRuns = spread(TEMPLE, 12, 420, 900, { level: 52, without: QUICK });
  it("get a time of their own from runs the hold kept unranked, however short, with their own 400 time", () => {
    expect(quickRuns.every((r) => rateRun(r, running).reason === REVIEW_HOLD_REASON)).toBe(true);
    const seen = observeSeason([...clears, ...quickRuns], running, SEASON2, null);
    expect(seen.routes.find((r) => r.key === TEMPLE)!.skips).toEqual([expect.objectContaining({ count: 12, samples: 12, held: 12, median: 660 })]);
    expect(seen.skipRuns).toBe(0); // they still count for nothing else
    const { rules, skips } = propose([...clears, ...quickRuns]);
    expect(rules.targets[TEMPLE]).toBe(next.targets[TEMPLE]); // and never move the whole dungeon's target
    expect(skips).toHaveLength(1);
    const target = Math.round(rules.targets[TEMPLE]! * skips[0]!.part);
    expect(Math.abs(target - 660)).toBeLessThan(5);
    const at = (seconds: number) => points(run({ key: TEMPLE, seconds, level: 52, without: QUICK }), rules);
    expect([at(target), at(Math.round(target * skips[0]!.top!))]).toEqual([200, 400]);
    expect(at(800)).toBeLessThan(200);
    const board = withRouteBosses(rules.catalog, rules).find((entry) => entry.dungeonKey === TEMPLE)!;
    expect(board.skips![0]!.missed.map((place) => board.bosses![place - 1]!.names[0])).toHaveLength(4);
  });
  it("keep the dungeon's own share when nobody measured them", () => {
    const basis = scoreBasis(run({ key: TEMPLE, seconds: 3000, level: 52, without: ["Atal'alarion"] }), next)!;
    expect(basis.topSec).toBe(Math.round(basis.targetSec * next.topScore!.routes[TEMPLE]!.share));
    expect(basis.targetSec).toBeLessThan(basis.routeTargetSec);
  });
});

it("measures Blackrock Depths from parties with a level 60 in them, whose clears were left out", () => {
  const runs = spread("230", 10, 3600, 6000, { level: 60 });
  const loaded = { window: { name: "Season 2", start: SEASON2, end: null }, rules: running, observations: observeSeason(runs, running, SEASON2, null), runs } as never;
  expect(addedRouteObservations(loaded, SEASON3, SCORING_V2).find((r) => r.key === "230")).toMatchObject({ samples: 10, independentMedian: 4800 });
});

describe("what people read", () => {
  it("names both times, the hold and the best share of groups, in both languages, with no promise about the old curve", () => {
    const en = seasonRuleTexts("en", next).join(" "), fr = seasonRuleTexts("fr", next).join(" ");
    expect(en).toContain("1 group in 100");
    expect(en).toContain("more than 15% faster than the 400 time");
    expect(en).not.toContain("40%");
    expect(fr).toContain("un groupe sur cent");
    expect(scoreStepRows(t, next).map(([, value]) => value)).toEqual([200, 300, 400, 119]);
    expect(scoreFormula(t, "en", next)).toContain("400 time");
  });
  it("shows each dungeon's 400 time to the phone, the owner's review and a run's explanation", () => {
    const app = appScoring(t, "en", next, { bracket: (k) => k, dungeon: (r) => r.dungeonKey, run: () => "" }, null, "s3", SEASON3);
    const rows = app.targets.flatMap((group) => group.dungeons);
    expect(rows.find((r) => r.name === SCHOLO)).toMatchObject({ topSec: routeTimes(next, SCHOLO)!.sec400 });
    expect(rows.find((r) => r.name === SCHOLO)).not.toHaveProperty("estimate");
    expect(rows.find((r) => r.name === "429:east")).toMatchObject({ estimate: true });
    const proposal = propose(clears), loaded = { window: { name: "Season 2", start: SEASON2, end: null }, rules: running, observations: observeSeason(clears, running, SEASON2, null) } as never;
    expect(JSON.stringify(season2Embed({ loaded, startsAt: SEASON3, proposal }).data)).toMatch(/Scholomance · [\d:]+ → \*\*45:00\*\* · measured \(41\) · 400: [\d:]+\\n/);
    const made = run({ key: SCHOLO, seconds: 2000 });
    expect(scoreNotes(t, made, scoreBasis(made, next)!).join(" ")).toMatch(/400 points took \d+:\d\d here/);
    expect(scoreNotes(t, made, scoreBasis(made, running)!).join(" ")).not.toContain("400 points took");
  });
});

describe("the measurement before the season starts", () => {
  const loaded = { window: { name: "Season 2", start: SEASON2, end: null }, rules: running, observations: observeSeason(clears, running, SEASON2, null), runs: clears } as never;
  const review = { loaded, startsAt: SEASON3, proposal: propose(clears) };
  it("measures the next planned season without being told its date", () => {
    expect(nextPlannedStart(new Date("2027-01-20T12:00:00Z"))).toEqual(SEASON3);
    expect(nextPlannedStart(new Date("2026-12-01T12:00:00Z"))).toEqual(SEASON2);
    expect([SEASON2, SEASON3].map(seasonNameAt)).toEqual(["Season 2", "Season 3"]);
    expect(JSON.stringify(season2Embed(review).data)).toMatch(/Season 3 · proposed targets.*season2-activate date:2027-01-27/);
  });
  it("prints each dungeon's times, how many runs would have got there, and names nobody", () => {
    const text = seasonMeasureLines(review).join("\n"), times = routeTimes(next, SCHOLO)!;
    expect(text).toContain("Season starting 2027-01-27. Nothing is written.");
    expect(text).toMatch(/\| Scholomance \| 60 \| 41 \| [\d:]+ \| 45:00 \|/);
    expect(text).toMatch(/\| Dire Maul: East .* \*/);
    expect(text).not.toMatch(/c\d+p\d/);
    const at400 = clears.filter((r) => r.routeKey === SCHOLO && r.durationSec <= times.sec400 && r.durationSec >= times.sec400 * TOP_POLICY.hold).length;
    expect(seasonReach(clears, review).byRoute.get(SCHOLO)).toMatchObject({ runs: 41, at400, bestSec: 1500 });
    expect(seasonReach(clears, review).full.runs).toBe(71);
  });
});
