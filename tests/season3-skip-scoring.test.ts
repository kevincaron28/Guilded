import { describe, expect, it } from "vitest";
import { BOSS_SCORING_V3, SKIP_TARGET_MORE, SKIP_TARGET_SHARE, seasonRuleTexts, skipTarget } from "../src/services/dungeon-boss-scoring.js";
import { createBracketedDungeonRules, reviseRules, validBracketedRules, type BracketedRules } from "../src/services/dungeon-november-rules.js";
import { REVIEW_HOLD_REASON, calculateDungeonRating, frozenRating, type RatingRun } from "../src/services/dungeon-rating.js";
import { recordLane } from "../src/services/dungeon-participation.js";
import { addedRules, publicRules, rateRun, type ScoreRun } from "../src/services/public-score.js";
import { records } from "../src/services/dungeon-stats.js";
import { recordLine } from "../src/commands/dungeon.js";

// Season 3 (Kevin, 26 December 2026: "not to penalise skips"), docs/plans/SEASON3_SCORING_2026-12-26.md: a run is rated against a
// target that matches the bosses it killed, and quick runs have their own record.

const DC = 2970;
const ALL = [3474, 3475, 3476, 3478, 3479, 3511]; // The Drowned City: six required bosses, 3479 is the final one.
const TARGET = 2400;
const START = new Date("2027-01-28T21:00:00Z");
function season(extra: Record<string, unknown> = {}): BracketedRules {
  const base = publicRules();
  const model = base.routes.find((route) => route.targetSec !== null && route.completionModel === "addon-final-boss")!;
  const route = { ...model, dungeonKey: String(DC), instanceId: DC, name: "The Drowned City", targetSec: TARGET };
  return createBracketedDungeonRules({ routes: [...base.routes.filter((r) => r.instanceId !== DC), route], brackets: base.brackets, overlevelPenalty: base.overlevelPenalty,
    provisional: base.provisional, leniency: 1, bossScoring: { ...BOSS_SCORING_V3 }, ...extra });
}
const curve = { version: 1, exponent: 0.75 }, fastReview = { version: 1, share: 0.4 };
function shapes(rules: BracketedRules, durationSec: number, ids: number[]) {
  const band = rules.levelBands[String(DC)]!, level = band.min, base = START.getTime() / 1000, names = ["Kev", "Amy"];
  const endedAt = new Date(START.getTime() + durationSec * 1000);
  const encounters = ids.map((id, i) => ({ id, name: `Boss ${id}`, success: true, at: base + 10 + i * 5, startedAt: base + 5 + i * 5, source: "native" }));
  const guild: RatingRun = { instanceId: DC, difficultyId: band.difficultyId, durationSec, startedAt: START, endedAt, completedBy: "final boss", dungeonName: "The Drowned City", runRef: `R${durationSec}`,
    competitionData: { players: names.map((name) => ({ name, level, minLevel: level })), encounters },
    players: names.map((character) => ({ character, memberId: `m-${character}`, presentSec: durationSec, member: { displayName: character } })) };
  const site: ScoreRun = { runId: `R${durationSec}`, instanceId: DC, routeKey: null, difficultyId: band.difficultyId, dungeonName: "The Drowned City", durationSec, endedAt, confirmations: 1,
    evidence: { startedAt: START, completedBy: "final boss", encounters },
    players: names.map((character) => ({ character, realm: "Doomhowl", className: null, role: null, level, minLevel: level, presentSec: durationSec })) };
  return { guild, site };
}
const site = (rules: BracketedRules, seconds: number, ids: number[]) => { const run = shapes(rules, seconds, ids).site; return rateRun(run, rules, run.players[0]!); };
const row = (rules: BracketedRules, seconds: number, ids: number[]) => calculateDungeonRating([shapes(rules, seconds, ids).guild], rules).find((r) => r.name === "Kev")!;

describe("boss rule 3: the target matches the bosses killed", () => {
  it("leaves a full clear and an unreadable run on the whole target, and takes half a boss's part away for each skip", () => {
    expect(skipTarget(2400, { killed: 6, total: 6 })).toBe(2400);
    expect(skipTarget(2400, null)).toBe(2400);
    expect(skipTarget(2400, { killed: 5, total: 6 })).toBe(2200);
    expect(skipTarget(2400, { killed: 1, total: 6 })).toBe(1400);
    expect(skipTarget(2400, { killed: 5, total: 6 }, 0)).toBe(2400);
  });
  it("pays 200 for a run on the target of its own bosses, with no cap above it", () => {
    const rules = season();
    expect(site(rules, 2400, ALL).score!.points).toBe(200);
    expect(site(rules, 2200, ALL.slice(1)).score!.points).toBe(200);
    expect(site(rules, 1100, ALL.slice(1)).score!.points).toBe(400);
    // The same time still pays a little more with every boss dead.
    expect(site(rules, 2000, ALL).score!.points).toBeGreaterThan(site(rules, 2000, ALL.slice(1)).score!.points);
  });
  it("never pays a skip run less than the Season 2 rule does when it beats the full dungeon's target", () => {
    const now = season({ bossScoring: { version: 2 }, curve }), next = season({ curve });
    for (const seconds of [1000, 1400, 1800, 2100, TARGET]) for (let killed = 1; killed < 6; killed++) {
      const ids = [...ALL.filter((id) => id !== 3479).slice(0, killed - 1), 3479];
      expect(site(next, seconds, ids).score!.points).toBeGreaterThanOrEqual(site(now, seconds, ids).score!.points);
    }
  });
  it("holds a run for review against its own shorter target", () => {
    const rules = season({ curve, fastReview });
    // One boss of six: target 1000, so the hold starts under 400 seconds instead of 960.
    expect(site(rules, 700, [3479]).score).not.toBeNull();
    expect(site(rules, 390, [3479])).toMatchObject({ score: null, reason: REVIEW_HOLD_REASON });
    expect(site(rules, 700, ALL)).toMatchObject({ score: null, reason: REVIEW_HOLD_REASON });
  });
  it("scores the guild board and the public board the same, and a stored row checks out", () => {
    const rules = season({ curve, fastReview });
    for (const [seconds, ids] of [[1500, ALL], [1100, [3474, 3479]], [3600, [3474, 3475, 3479]]] as [number, number[]][]) {
      const kev = row(rules, seconds, ids), detail = kev.details![0]!;
      expect(detail).toMatchObject({ points: site(rules, seconds, ids).score!.points, bossRule: 3, bossesKilled: ids.length, targetSec: skipTarget(TARGET, { killed: ids.length, total: 6 }, SKIP_TARGET_SHARE, SKIP_TARGET_MORE) });
      expect(frozenRating([kev])).not.toBeNull();
      expect(frozenRating([{ ...kev, points: kev.points + 1, details: [{ ...detail, points: detail.points + 1 }] }])).toBeNull();
    }
  });
  it("is kept with its share by every copy of the rules, and refused without one", () => {
    const rules = season({ bossScoring: { version: 3, share: 0.6 } });
    expect(validBracketedRules(JSON.parse(JSON.stringify(rules)))).toBe(true);
    expect(reviseRules(rules, { curve: { version: 1, exponent: 0.75 } }).bossScoring).toEqual({ version: 3, share: 0.6 });
    const smaller = createBracketedDungeonRules({ routes: rules.routes.filter((r) => r.dungeonKey !== String(DC)), brackets: rules.brackets, overlevelPenalty: rules.overlevelPenalty, provisional: rules.provisional, leniency: 1, bossScoring: rules.bossScoring });
    expect(addedRules(smaller, rules)!.rules.bossScoring).toEqual({ version: 3, share: 0.6 });
    expect(() => season({ bossScoring: { version: 3 } })).toThrow();
  });
  it("is explained in both languages without a word of penalty", () => {
    const [en] = seasonRuleTexts("en", season()), [fr] = seasonRuleTexts("fr", season());
    expect(en).toContain("matches the bosses it killed");
    expect(fr).toContain("run rapide");
    expect(`${en} ${fr}`).not.toMatch(/never beats|ne bat jamais|penalt|pénalit/i);
  });
});

describe("full clear and quick run records", () => {
  const run = (durationSec: number, ids: number[]) => ({ instanceId: DC, dungeonName: "The Drowned City", difficultyId: 0, durationSec, endedAt: null, completedBy: "final boss",
    competitionData: { players: [{ name: "Kev", level: 50, minLevel: 50 }], encounters: ids.map((id) => ({ id, success: true })) }, players: [{ character: "Kev", memberId: "m", presentSec: durationSec }] });
  it("splits only under boss rule 3, and only a run known to have skipped a boss", () => {
    const skip = run(900, [3479]), full = run(1800, ALL);
    expect(recordLane(skip, { bossScoring: { version: 3 } })).toBe("quick");
    expect(recordLane(full, { bossScoring: { version: 3 } })).toBe("full");
    expect(recordLane({ ...skip, competitionData: null }, { bossScoring: { version: 3 } })).toBe("full");
    expect(recordLane(skip, { bossScoring: { version: 2 } })).toBe("full");
    expect(recordLane(skip, undefined)).toBe("full");
  });
  it("lists both in /dungeon records from Season 3, and only the full clear before it", async () => {
    const list = async (rules: BracketedRules) => {
      const band = rules.levelBands[String(DC)]!;
      const rows = [run(900, [3479]), run(1000, [3474, 3479]), run(1800, ALL), run(2000, ALL)].map((r) => ({ ...r, difficultyId: band.difficultyId, startedAt: START, endedAt: new Date(START.getTime() + r.durationSec * 1000), competitionData: { ...r.competitionData, players: [{ name: "Kev", level: band.min, minLevel: band.min }] } }));
      const db = { dungeonSeason: { findFirst: async () => ({ id: "s", ratingRules: rules }) }, dungeonRun: { findMany: async () => rows } };
      return (await records(db as never, "g", null)).map((r) => recordLine({ ...r, endedAt: null }, undefined, "en"));
    };
    expect(await list(season())).toEqual(["• **The Drowned City** — 30:00 — Kev", "• **The Drowned City** · quick run — 15:00 — Kev"]);
    expect(await list(season({ bossScoring: { version: 2 } }))).toEqual(["• **The Drowned City** — 30:00 — Kev"]);
  });
});
