import { describe, expect, it } from "vitest";
import { bossTally, matchedTarget, missedBosses, seasonRuleTexts, type SkipPart } from "../src/services/dungeon-boss-scoring.js";
import { SEASON3_ROUTES } from "../src/services/dungeon-endgame-routes.js";
import { BRACKET_PLAN } from "../src/services/dungeon-bracket-plan.js";
import { ROUTE_BOSSES } from "../src/services/dungeon-bosses.js";
import { reviseRules, validBracketedRules } from "../src/services/dungeon-november-rules.js";
import { calculateDungeonRating, frozenRating, type RatingRun } from "../src/services/dungeon-rating.js";
import { observeSeason, type SkipObservation } from "../src/services/dungeon-season-observations.js";
import { proposeSkips, season2Proposal, TARGET_POLICY } from "../src/services/dungeon-season2.js";
import { addedRouteObservations, season2Embed } from "../src/services/dungeon-season2-admin.js";
import { publicRules, rateRun, type ScoreRun } from "../src/services/public-score.js";

// ROADMAP WS16: a skip that enough groups make (Dire Maul North's tribute run leaves Captain Kromcrush alive on purpose) is rated against
// the usual time of that same skip, and Blackmaw Hold and Shaper's Terrace join the routes of Season 3.

const SEASON2 = new Date("2026-12-09T23:00:00Z"), SEASON3 = new Date("2027-01-27T23:00:00Z");
const base = { ...publicRules(), evidencePolicy: "current-v1" as const };
const running = season2Proposal(base, [], SEASON2, "current-v1").rules; // Season 2's routes, with Dire Maul North.
const KROMCRUSH = 366, GORDOK = 368;
let n = 0;
function run(o: { crew: number; day: number; seconds: number; kills: number[]; instanceId?: number; names?: Record<number, string>; from?: Date }): ScoreRun {
  const started = new Date((o.from ?? SEASON2).getTime() + o.day * 86_400_000 + 3_600_000), at = started.getTime() / 1000;
  const names: Record<number, string> = { [KROMCRUSH]: "Captain Kromcrush", [GORDOK]: "King Gordok", ...o.names };
  return { runId: `r${++n}`, instanceId: o.instanceId ?? 429, routeKey: null, difficultyId: 0, dungeonName: "Dire Maul", durationSec: o.seconds,
    endedAt: new Date(started.getTime() + o.seconds * 1000), confirmations: 1,
    evidence: { startedAt: started, completedBy: "final boss", encounters: o.kills.map((id, i) => ({ id, name: names[id] ?? `Boss ${id}`, success: true, startedAt: at + 10 + i * 20, at: at + 20 + i * 20, source: "native" })) },
    players: Array.from({ length: 5 }, (_, i) => ({ character: `c${o.crew}p${i}`, realm: "", className: null, role: null, level: 60, minLevel: 60, presentSec: o.seconds })) };
}
const tribute = (count: number, crews: number, seconds = 1500) => Array.from({ length: count }, (_, i) => run({ crew: i % crews, day: i, seconds, kills: [GORDOK] }));
const full = (count: number, seconds = 1800) => Array.from({ length: count }, (_, i) => run({ crew: 20 + i % 4, day: i, seconds, kills: [KROMCRUSH, GORDOK] }));
const north = (runs: ScoreRun[]) => observeSeason(runs, running, SEASON2, null).routes.find((r) => r.key === "429:north")!;
const season3 = (runs: ScoreRun[]) => season2Proposal(running, observeSeason(runs, running, SEASON2, null).routes, SEASON3, "current-v1");

describe("which bosses a run left alive", () => {
  it("names them, and says nothing when a kill is unknown or nothing was recorded", () => {
    const kill = (id: number, name: string) => ({ id, name, success: true });
    expect(missedBosses(429, [kill(GORDOK, "King Gordok")])).toEqual(["Captain Kromcrush"]);
    expect(missedBosses(429, [kill(GORDOK, "King Gordok"), kill(KROMCRUSH, "Captain Kromcrush")])).toEqual([]);
    expect(missedBosses(429, [kill(GORDOK, "King Gordok"), kill(999999, "Someone Else")])).toBeNull();
    expect(missedBosses(429, [])).toBeNull();
    expect(bossTally(429, [kill(GORDOK, "King Gordok")])).toEqual({ killed: 1, total: 2 });
  });
});

describe("the target of a skip enough groups made", () => {
  it("times the same skip together, once per crew and day, apart from the full clears", () => {
    const farmed = [...tribute(8, 4), run({ crew: 0, day: 0, seconds: 900, kills: [GORDOK] })];
    const seen = north([...farmed, ...full(8)]);
    expect(seen).toMatchObject({ count: 8, independentMedian: 1800 });
    expect(seen.skips).toEqual([{ missed: ["Captain Kromcrush"], count: 9, samples: 8, crews: 4, median: 1500, topShare: expect.any(Number) }]);
    expect(north(full(3))).not.toHaveProperty("skips");
  });
  it("needs 8 times by 3 groups, and is never longer than the whole target", () => {
    const skip = (over: Partial<SkipObservation>) => proposeSkips("429:north", 1800, { skips: [{ missed: ["Captain Kromcrush"], count: 20, samples: 8, crews: 3, median: 1500, ...over }] });
    expect(skip({})).toEqual([{ dungeonKey: "429:north", missed: ["Captain Kromcrush"], part: 0.833, runs: 8 }]);
    expect(skip({ samples: TARGET_POLICY.minSamples - 1 })).toEqual([]);
    expect(skip({ crews: TARGET_POLICY.minCrews - 1 })).toEqual([]);
    expect(skip({ median: 5000 })[0]!.part).toBe(1);
    // A route that leaves most of the dungeon out takes a small part of its time (Sunken Temple's two boss route: a sixth).
    expect(skip({ median: 300 })[0]!.part).toBe(0.167);
    expect(proposeSkips("429:north", 1800, undefined)).toEqual([]);
  });
  it("pays a usual tribute run like a usual full clear in Season 3, where the shared share would ask for more", () => {
    const { rules, skips } = season3([...tribute(8, 4), ...full(8)]);
    expect(validBracketedRules(JSON.parse(JSON.stringify(rules)))).toBe(true);
    expect(rules.targets["429:north"]).toBe(1800);
    expect(skips).toEqual([{ dungeonKey: "429:north", missed: ["Captain Kromcrush"], part: 0.833, runs: 8, top: expect.closeTo(0.7, 1) }]);
    expect(rules.bossScoring).toEqual({ version: 3, share: 0.5, more: 0.75, skips });
    const points = (r: typeof rules, seconds: number, kills: number[]) => rateRun(run({ crew: 1, day: 1, seconds, kills, from: SEASON3 }), r).score!.points;
    const plain = reviseRules(rules, { bossScoring: { version: 3, share: 0.5 } });
    expect(points(rules, 1499, [GORDOK])).toBe(200);
    expect(points(plain, 1350, [GORDOK])).toBe(200);
    expect(points(rules, 1800, [KROMCRUSH, GORDOK])).toBe(200);
    expect(points(rules, 1500, [GORDOK])).toBeGreaterThan(points(plain, 1500, [GORDOK]));
  });
  it("leaves other skips and other routes on the shared share", () => {
    const rule = { share: 0.5, skips: [{ dungeonKey: "a", missed: ["X", "Y"], part: 0.9, runs: 8 }] satisfies SkipPart[] };
    const tally = { killed: 2, total: 4 };
    expect(matchedTarget(1000, { key: "a", tally, missed: ["Y", "X"] }, rule)).toBe(900);
    expect(matchedTarget(1000, { key: "a", tally, missed: ["X", "Z"] }, rule)).toBe(750);
    expect(matchedTarget(1000, { key: "b", tally, missed: ["X", "Y"] }, rule)).toBe(750);
    expect(matchedTarget(1000, { key: "a", tally, missed: null }, rule)).toBe(750);
    expect(matchedTarget(1000, { key: "a", tally: { killed: 4, total: 4 }, missed: null }, rule)).toBe(1000);
  });
  it("scores the guild board the same, and the stored row checks out", () => {
    const { rules } = season3([...tribute(8, 4), ...full(8)]);
    const site = run({ crew: 1, day: 1, seconds: 1400, kills: [GORDOK], from: SEASON3 });
    const guild: RatingRun = { instanceId: 429, difficultyId: 0, durationSec: 1400, startedAt: site.evidence!.startedAt!, endedAt: site.endedAt, completedBy: "final boss", dungeonName: "Dire Maul", runRef: "g",
      competitionData: { players: site.players.map((p) => ({ name: p.character, level: 60, minLevel: 60 })), encounters: site.evidence!.encounters },
      players: site.players.map((p) => ({ character: p.character, memberId: p.character, presentSec: 1400, member: { displayName: p.character } })) };
    const [row] = calculateDungeonRating([guild], rules);
    expect(row!.details![0]).toMatchObject({ points: rateRun(site, rules).score!.points, targetSec: 1499, bossesKilled: 1, bossesTotal: 2 });
    expect(frozenRating([row!])).not.toBeNull();
  });
  it("is measured again each season and never carried over, and Season 2's own rules have none", () => {
    const { rules } = season3([...tribute(8, 4), ...full(8)]);
    expect(season2Proposal(rules, [], new Date("2027-04-01T23:00:00Z"), "current-v1").rules.bossScoring).toEqual({ version: 3, share: 0.5, more: 0.75 });
    expect(season2Proposal(running, observeSeason([...tribute(8, 4)], running, SEASON2, null).routes, SEASON3, "current-v1", undefined, { version: 2 })).toMatchObject({ skips: [], rules: { bossScoring: { version: 2 } } });
  });
  it("is said in the rules and in the owner's review only when there is one", () => {
    const proposal = season3([...tribute(8, 4), ...full(8)]);
    expect(seasonRuleTexts("en", proposal.rules)[0]).toContain("their usual time is the target");
    expect(seasonRuleTexts("fr", proposal.rules)[0]).toContain("leur temps habituel sert de cible");
    expect(seasonRuleTexts("en", { bossScoring: { version: 3 } })[0]).not.toContain("usual time");
    const observations = observeSeason([], running, SEASON2, null);
    const embed = (p: typeof proposal) => JSON.stringify(season2Embed({ loaded: { window: { name: "Season 2", start: SEASON2, end: null }, rules: running, observations } as never, startsAt: SEASON3, proposal: p }).data);
    expect(embed(proposal)).toMatch(/Skips with their own target.*without Captain Kromcrush/);
    expect(embed(season3([]))).not.toContain("Skips with their own target");
  });
});

describe("Blackmaw Hold and Shaper's Terrace", () => {
  it("join the season after Season 2, on the bracket plan's minutes, and leave the waiting list", () => {
    const next = season2Proposal(running, [], SEASON3, "current-v1");
    for (const route of SEASON3_ROUTES) {
      expect(BRACKET_PLAN.find((p) => p.id === route.planId)).toMatchObject({ minutes: route.minutes, min: route.min, max: route.max, bracket: route.bracket });
      expect(ROUTE_BOSSES.find((r) => r.key === route.key)!.bosses.find((b) => b.final)!.name).toBe(route.finalBoss);
      expect(next.rules.targets[route.key]).toBe(2100);
      expect(next.rules.routeBracket[route.key]).toBe("60");
      expect(running.targets[route.key]).toBeUndefined();
    }
    expect(next.waiting).toEqual([]);
    expect(running.provisional!.waiting.map((w) => w.id)).toEqual(expect.arrayContaining(["blackmaw-hold", "shapers-terrace"]));
    expect(validBracketedRules(JSON.parse(JSON.stringify(next.rules)))).toBe(true);
  });
  it("get their first target from the clears Season 2 recorded on them", () => {
    const kills = [3315, 3316, 3327, 3322, 3334], names = { 3315: "Withermaw", 3316: "Impaan the Imprisoner", 3327: "Elder Shaman Bloodmane", 3322: "Bonesnout the Unbroken", 3334: "Varrox Bleakhoof" };
    const runs = Array.from({ length: 8 }, (_, i) => run({ crew: i % 4, day: i, seconds: 2700, kills, names, instanceId: 2974 }));
    const loaded = { window: { name: "Season 2", start: SEASON2, end: null }, rules: running, observations: observeSeason(runs, running, SEASON2, null), runs } as never;
    const added = addedRouteObservations(loaded, SEASON3);
    expect(season2Proposal(running, added, SEASON3, "current-v1").rows.find((r) => r.key === "2974")).toMatchObject({ added: true, basis: "measured", targetSec: 2700 });
  });
});
