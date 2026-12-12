import { describe, expect, it } from "vitest";
import { BOSS_SCORING_V2, seasonRuleTexts, skipAdjustedSeconds } from "../src/services/dungeon-boss-scoring.js";
import { createBracketedDungeonRules, reviseRules, validBracketedRules, type BracketedRules } from "../src/services/dungeon-november-rules.js";
import { REVIEW_HOLD_REASON, calculateDungeonRating, frozenRating, timeRating, verdictPoints, type RatingRun } from "../src/services/dungeon-rating.js";
import { addedRules, publicRules, rateRun, type ScoreRun } from "../src/services/public-score.js";
import { addonLevelRule } from "../src/services/addon-season-rules.js";
import { measureTargets, withMeasuredTargets } from "../src/services/season-target-measure.js";
import { percentileTier, tierLookup } from "../src/services/public-leaderboard.js";
import { effectivePatch } from "../src/services/season-rules-change.js";

// 12 Dec 2026 scoring review (docs/plans/DUNGEON_SCORING_REVIEW_2026-12-12.md): skips cost time, a softer curve, a review hold for very
// fast runs, measured targets and Raider.IO-style colours. Each is off until a season's rules carry it.

const DC = 2970;
const ALL = [3474, 3475, 3476, 3478, 3479, 3511]; // The Drowned City: six required bosses, 3479 is the final one.
const TARGET = 2400;
const SINCE = "2026-12-12T20:00:00.000Z";

function season(extra: Record<string, unknown> = {}): BracketedRules {
  const base = publicRules();
  const model = base.routes.find((route) => route.targetSec !== null && route.completionModel === "addon-final-boss")!;
  const route = { ...model, dungeonKey: String(DC), instanceId: DC, name: "The Drowned City", targetSec: TARGET };
  return createBracketedDungeonRules({ routes: [...base.routes.filter((r) => r.instanceId !== DC), route], brackets: base.brackets, overlevelPenalty: base.overlevelPenalty,
    provisional: base.provisional, leniency: 1, ...extra });
}
const START = new Date("2026-12-12T21:00:00Z");
function shapes(rules: BracketedRules, durationSec: number, ids: number[], names = ["Kev", "Amy"], reviewedAt: Date | null = null) {
  const band = rules.levelBands[String(DC)]!;
  const level = band.min;
  const endedAt = new Date(START.getTime() + durationSec * 1000);
  const base = Math.floor(START.getTime() / 1000);
  const encounters = ids.map((id, i) => ({ id, name: `Boss ${id}`, success: true, at: base + 10 + i * 5, startedAt: base + 5 + i * 5, source: "native" }));
  const guild: RatingRun = { instanceId: DC, difficultyId: band.difficultyId, durationSec, startedAt: START, endedAt, completedBy: "final boss", dungeonName: "The Drowned City", runRef: `R${durationSec}`,
    reviewedAt, competitionData: { players: names.map((name) => ({ name, level, minLevel: level })), encounters },
    players: names.map((character) => ({ character, memberId: `m-${character}`, presentSec: durationSec, member: { displayName: character } })) };
  const site: ScoreRun = { runId: `R${durationSec}-${names.join("")}`, instanceId: DC, routeKey: null, difficultyId: band.difficultyId, dungeonName: "The Drowned City", durationSec, endedAt, confirmations: 1,
    reviewedAt, evidence: { startedAt: START, completedBy: "final boss", encounters },
    players: names.map((character) => ({ character, realm: "Doomhowl", className: null, role: null, level, minLevel: level, presentSec: durationSec })) };
  return { guild, site };
}
const sitePoints = (rules: BracketedRules, seconds: number, ids: number[]) => {
  const { site } = shapes(rules, seconds, ids);
  return rateRun(site, rules, site.players[0]!).score?.points ?? null;
};
const guildDetail = (rules: BracketedRules, seconds: number, ids: number[], reviewedAt: Date | null = null) =>
  calculateDungeonRating([shapes(rules, seconds, ids, ["Kev", "Amy"], reviewedAt).guild], rules).find((r) => r.name === "Kev")?.details?.[0];

describe("boss rule 2: a skipped boss costs time", () => {
  it("adds twice the target split over the required bosses for each one missed", () => {
    expect(skipAdjustedSeconds(1800, 2400, { killed: 6, total: 6 })).toBe(1800);
    expect(skipAdjustedSeconds(1800, 2400, null)).toBe(1800);
    expect(skipAdjustedSeconds(1800, 2400, { killed: 4, total: 6 })).toBe(1800 + 1600);
  });
  it("still rewards speed on a skip run, and skipping never beats killing the boss", () => {
    const rules = season({ bossScoring: { ...BOSS_SCORING_V2 } });
    // Speed matters: under rule 1 every fast skip run sat at the same capped score.
    expect(sitePoints(rules, 1200, [3474, 3479, 3511, 3475, 3476])).toBeGreaterThan(sitePoints(rules, 1800, [3474, 3479, 3511, 3475, 3476])!);
    // Skipping one boss only pays if that boss took more than 2 x 2400 / 6 = 800 seconds.
    expect(sitePoints(rules, 1800, ALL)).toBeGreaterThan(sitePoints(rules, 1800 - 700, [3474, 3475, 3476, 3479, 3511])!);
    expect(sitePoints(rules, 2400, ALL)).toBe(200);
  });
  it("scores the guild board and the public board the same, and a stored row checks out", () => {
    const rules = season({ bossScoring: { ...BOSS_SCORING_V2 } });
    for (const [seconds, ids] of [[1500, ALL], [1100, [3474, 3479]], [3600, [3474, 3475, 3479]]] as [number, number[]][]) {
      const detail = guildDetail(rules, seconds, ids)!;
      expect(detail.points).toBe(sitePoints(rules, seconds, ids));
      const run = shapes(rules, seconds, ids).guild;
      const row = calculateDungeonRating([run], rules).find((r) => r.name === "Kev")!;
      expect(frozenRating([row])).not.toBeNull();
    }
  });
});

describe("the softer curve", () => {
  it("is 200 on target, gentler on both sides, and still 50-400", () => {
    expect(timeRating(2400, 2400, 0.75)).toBe(200);
    expect(timeRating(1200, 2400, 0.75)).toBe(336);
    expect(timeRating(4800, 2400, 0.75)).toBe(119);
    expect(timeRating(100, 2400, 0.75)).toBe(400);
    expect(timeRating(100000, 2400, 0.75)).toBe(50);
    expect(timeRating(1200, 2400)).toBe(400);
  });
  it("applies through a season's rules on both boards", () => {
    const rules = season({ curve: { version: 1, exponent: 0.75 } });
    expect(sitePoints(rules, 1200, ALL)).toBe(336);
    expect(guildDetail(rules, 1200, ALL)!.points).toBe(336);
    expect(guildDetail(rules, 1200, ALL)!.curveExponent).toBe(0.75);
    expect(verdictPoints(1200, { targetSec: 2400, penaltyPercent: 0, exponent: 0.75 })).toBe(336);
  });
});

describe("the review hold for very fast runs", () => {
  const rules = season({ fastReview: { version: 1, share: 0.4 } });
  it("keeps a run under 40% of its target unranked until it is approved", () => {
    const { site } = shapes(rules, 900, ALL);
    expect(rateRun(site, rules, site.players[0]!).reason).toBe(REVIEW_HOLD_REASON);
    expect(guildDetail(rules, 900, ALL)?.unrankedReason ?? "not rated").toMatch(/Held for review|not rated/);
    const approved = shapes(rules, 900, ALL, ["Kev", "Amy"], new Date());
    expect(rateRun(approved.site, rules, approved.site.players[0]!).score?.points).toBe(400);
    expect(guildDetail(rules, 900, ALL, new Date())!.points).toBe(400);
  });
  it("leaves runs at or above the share alone", () => {
    expect(sitePoints(rules, 960, ALL)).toBe(400);
    expect(sitePoints(rules, 2400, ALL)).toBe(200);
  });
});

describe("the rules blocks", () => {
  it("validate, survive a route addition and can be switched on and off mid-season", () => {
    const base = season();
    const on = reviseRules(base, { bossScoring: { version: 2, since: SINCE }, curve: { version: 1, exponent: 0.75, since: SINCE }, fastReview: { version: 1, share: 0.4, since: SINCE } });
    expect(validBracketedRules(on)).toBe(true);
    expect(on.bossScoring?.version).toBe(2);
    expect(on.curve?.exponent).toBe(0.75);
    expect(on.fastReview?.share).toBe(0.4);
    const grown = addedRules({ ...on, routes: on.routes.filter((r) => r.instanceId !== DC) } as BracketedRules, on);
    expect(grown === null || (grown.rules.curve?.exponent === 0.75 && grown.rules.fastReview?.share === 0.4)).toBe(true);
    const off = reviseRules(on, { curve: null, fastReview: null, bossScoring: null });
    expect(off.curve).toBeUndefined();
    expect(off.fastReview).toBeUndefined();
    expect(() => reviseRules(base, { curve: { version: 1, exponent: 0.2 } })).toThrow();
  });
  it("leaves out of a patch what the rules already carry", () => {
    const on = reviseRules(season(), { curve: { version: 1, exponent: 0.75, since: SINCE } });
    expect(effectivePatch(on, { curve: { version: 1, exponent: 0.75, since: "2026-12-13T00:00:00.000Z" }, fastReview: { version: 1, share: 0.4 } })).toEqual({ fastReview: { version: 1, share: 0.4 } });
    expect(effectivePatch(season(), { curve: null })).toEqual({});
  });
  it("are told to the addon and in plain words", () => {
    const rules = reviseRules(season(), { bossScoring: { version: 2 }, curve: { version: 1, exponent: 0.75 }, fastReview: { version: 1, share: 0.4 } });
    expect(addonLevelRule(rules)).toMatchObject({ bossRule: true, bossVersion: 2, curve: 0.75, fastShare: 0.4 });
    expect(addonLevelRule(season())).not.toHaveProperty("curve");
    expect(seasonRuleTexts("en", rules).join(" ")).toMatch(/adds time.*power 0.75.*40%/s);
    expect(seasonRuleTexts("fr", rules)).toHaveLength(3);
  });
});

describe("measured targets", () => {
  it("proposes the median of full clears by enough parties, and only a real move", () => {
    const rules = season();
    const runs = Array.from({ length: 9 }, (_, i) => shapes(rules, 1500 + i * 30, ALL, [`P${i % 4}`, `Q${i % 4}`]).site);
    const measured = measureTargets(runs, rules, START).find((m) => m.key === String(DC))!;
    expect(measured.runs).toBe(9);
    expect(measured.crews).toBe(4);
    expect(measured.proposedSec).toBe(1620);
    const list = withMeasuredTargets(rules, [measured], START);
    const next = reviseRules(rules, { recalibrations: list });
    expect(next.targets[String(DC)]).toBe(1620);
    // Skip runs and thin samples never move a target.
    const skips = Array.from({ length: 9 }, (_, i) => shapes(rules, 900, [3474, 3479], [`P${i}`]).site);
    expect(measureTargets(skips, rules, START).find((m) => m.key === String(DC))!.proposedSec).toBeNull();
  });
});

describe("Raider.IO-style colours", () => {
  it("colour a score by its place among the bracket's scores", () => {
    const scores = Array.from({ length: 200 }, (_, i) => 2000 - i * 5);
    expect(percentileTier(2000, scores)).toBe("st-legendary");
    expect(percentileTier(scores[5]!, scores)).toBe("st-epic");
    expect(percentileTier(scores[20]!, scores)).toBe("st-platinum");
    expect(percentileTier(scores[50]!, scores)).toBe("st-gold");
    expect(percentileTier(scores[100]!, scores)).toBe("st-silver");
    expect(percentileTier(scores[190]!, scores)).toBe("st-bronze");
    const tier = tierLookup([{ bracket: "15-29", points: 900 }, { bracket: "60", points: 3000 }, { bracket: "60", points: 1000 }]);
    expect(tier("15-29", 900)).toBe("st-legendary");
    expect(tier("60", 1000)).not.toBe("st-legendary");
  });
});
