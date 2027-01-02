/* eslint-disable @typescript-eslint/no-explicit-any -- a carried run is read as the loose record it arrives as */
import { describe, expect, it } from "vitest";
import { bossTally, CARRIED_KILL_LIMIT, missedBosses } from "../src/services/dungeon-boss-scoring.js";
import { unpackCarriedRun } from "../src/services/carried-runs.js";
import { difficultyIds, dungeonDifficulty, sameDifficulty } from "../src/services/dungeon-difficulty.js";
import type { LeaderPlayer, LeaderRun } from "../src/services/public-leaderboard.js";
import { normalizeLeaderRuns } from "../src/services/public-run-merge.js";
import { characterId, fullClear, publicRules, rateRun, type ScoreRun } from "../src/services/public-score.js";
import { SCORING_V2, season2Proposal } from "../src/services/dungeon-season2.js";

// Scoring review, 1 January 2027: what a stored run says must decide its score, not how its list was cut, how a client names the dungeon's one
// difficulty, or how a realm is spelled.

const SCHOLOMANCE = 289;
/** The dungeon's bosses in the order a group meets them; Darkmaster Gandling (2801) ends the run. */
const WALK = [2805, 2804, 2811, 2810, 2809, 2813, 3055, 2812, 2803, 2802, 2808, 2807, 2806, 2801];
const START = Math.floor(Date.parse("2026-12-20T20:00:00Z") / 1000), SECONDS = 2640;
const kills = (ids: number[]) => ids.map((id, i) => ({ id, name: `Boss ${id}`, success: true, source: "native", at: START + Math.round(((i + 1) * SECONDS) / ids.length), startedAt: START + 60 + i }));
const rules = season2Proposal({ ...publicRules(), evidencePolicy: "current-v1" as const }, [], new Date("2026-12-09T23:00:00Z"), "current-v1", SCORING_V2, { version: 2 }).rules;
const party = (names = ["Aye", "Bee", "Cee", "Dee", "Eve"]) => names.map((character) => ({ character, realm: "", className: null, role: null, level: 60, minLevel: 60, presentSec: SECONDS }));
const scored = (encounters: unknown[], over: Partial<ScoreRun> = {}): ScoreRun => ({ runId: "r", instanceId: SCHOLOMANCE, routeKey: "289", difficultyId: 0, dungeonName: "Scholomance", durationSec: SECONDS,
  endedAt: new Date((START + SECONDS) * 1000), confirmations: 1, players: party(), evidence: { startedAt: new Date(START * 1000), completedBy: "final boss", encounters }, ...over } as ScoreRun);
const points = (run: ScoreRun) => rateRun(run, rules).score?.points;

describe("a kill list an older addon cut at 12", () => {
  it("is not read as skipped bosses: the run scores like the same run with its whole list", () => {
    const cut = kills(WALK).slice(0, CARRIED_KILL_LIMIT);
    expect(cut.some((kill) => kill.id === 2801)).toBe(false);
    expect(bossTally(SCHOLOMANCE, cut)).toBeNull();
    expect(missedBosses(SCHOLOMANCE, cut)).toBeNull();
    expect(fullClear(scored(cut))).toBe(true);
    expect(points(scored(kills(WALK)))).toBeGreaterThan(200);
    expect(points(scored(cut))).toBe(points(scored(kills(WALK))));
  });
  it("leaves real skips alone: a long list that has its last boss, and a short one without it", () => {
    const skipped = WALK.filter((id) => id !== 2806 && id !== 2807);
    expect(skipped).toHaveLength(CARRIED_KILL_LIMIT);
    expect(missedBosses(SCHOLOMANCE, kills(skipped))).toEqual(["Lord Alexei Barov", "Lady Illucia Barov"]);
    expect(bossTally(SCHOLOMANCE, kills(WALK.slice(0, 11)))).toEqual({ killed: 5, total: 7 });
    expect(points(scored(kills(skipped)))!).toBeLessThan(points(scored(kills(WALK)))!);
  });
});

describe("a carried run with more than 12 kills", () => {
  const stamp = new Date(START * 1000).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "").replace("T", "-");
  const list = WALK.map((id, i) => `${id}:${START + 100 + i * 100}`);
  const data = (over: Record<string, unknown> = {}) => ({ id: `QG-${stamp}-Aye`, i: SCHOLOMANCE, d: 0, st: START, en: START + SECONDS, cb: "final boss", nm: "Scholomance",
    p1: "Aye;WARRIOR;TANK;60;2600;0", ig: "Aye;f;-2;3;1;u", q1: "2600;0;T;0;5.2600", ev: list.join(","), ...over });
  const encounters = (over: Record<string, unknown>) => (unpackCarriedRun(data(over))!.run as any).encounters as { id: number; source?: string }[];
  it("keeps every kill, and \"all\" marks each one as reported by the game", () => {
    const read = encounters({ ns: "all" });
    expect(read.map((kill) => kill.id)).toEqual(WALK);
    expect(read.every((kill) => kill.source === "native")).toBe(true);
    expect(bossTally(SCHOLOMANCE, read.map((kill) => ({ ...kill, success: true })))).toEqual({ killed: 7, total: 7 });
  });
  it("still reads an older addon's own list of them, and \"all\" proves nothing without the run's observation", () => {
    expect(encounters({ ev: list.slice(0, 12).join(","), ns: list[0] }).map((kill) => kill.source)).toEqual(["native", ...Array.from({ length: 11 }, () => undefined)]);
    expect(encounters({ ns: "all", ig: "garbage" }).some((kill) => kill.source)).toBe(false);
  });
});

describe("the one difficulty of a dungeon", () => {
  it("is the same whether a client calls it 0 or 1; heroic and keystone runs stay apart", () => {
    expect([0, 1, 2, 8].map(dungeonDifficulty)).toEqual([0, 0, 2, 8]);
    expect(sameDifficulty(0, 1)).toBe(true);
    expect(sameDifficulty(1, 2)).toBe(false);
    expect([difficultyIds(1), difficultyIds(0), difficultyIds(2)]).toEqual([[0, 1], [0, 1], [2]]);
  });
  it("ranks a run marked 1 with the score of the same run marked 0", () => {
    expect(points(scored(kills(WALK), { difficultyId: 1 }))).toBe(points(scored(kills(WALK))));
    expect(rateRun(scored(kills(WALK), { difficultyId: 2 }), rules).score).toBeNull();
  });
});

describe("one clear reported twice", () => {
  const leader = (runId: string, players: LeaderPlayer[], over: Partial<LeaderRun> = {}): LeaderRun => ({ runId, instanceId: SCHOLOMANCE, routeKey: "289", difficultyId: 0, dungeonName: "Scholomance",
    durationSec: SECONDS, endedAt: new Date((START + SECONDS) * 1000), confirmations: 1, deaths: null, bracket: "60", season: "s2", players,
    evidence: { startedAt: new Date(START * 1000), completedBy: "final boss", encounters: kills(WALK) }, ...over } as LeaderRun);
  const spelled = (realm: string, names?: string[]) => party(names).map((player) => ({ ...player, realm })) as LeaderPlayer[];
  const later = { durationSec: SECONDS + 4, endedAt: new Date((START + SECONDS + 4) * 1000) };

  it("is one run when the two reports name the difficulty differently", () => {
    expect(normalizeLeaderRuns([leader("a", spelled("")), leader("b", spelled(""), { ...later, difficultyId: 1 })])).toHaveLength(1);
  });
  it("is one run of five when the two reports spell the realm differently, and every row keeps its score", () => {
    const merged = normalizeLeaderRuns([leader("a", spelled("")), leader("b", spelled("Forever"), later)]);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.mergedIds).toEqual(["a", "b"]);
    expect(merged[0]!.players.filter((player) => !player.repeat)).toHaveLength(5);
    const ids = new Set(merged[0]!.players.map(characterId));
    for (const player of [...spelled(""), ...spelled("Forever")]) expect(ids.has(characterId(player))).toBe(true);
  });
  it("counts people, not spellings, for the party of three a run needs", () => {
    const pair = ["Aye", "Bee"];
    const merged = normalizeLeaderRuns([leader("a", spelled("", pair)), leader("b", spelled("Forever", pair), later)]);
    expect(merged).toHaveLength(1);
    expect(rateRun(merged[0]!, rules).score).toBeNull();
    expect(rateRun(leader("c", spelled("", [...pair, "Cee"])), rules).score).not.toBeNull();
  });
  it("keeps two real realms apart", () => {
    expect(normalizeLeaderRuns([leader("a", spelled("Nightslayer")), leader("b", spelled("Dreamscythe"), later)])).toHaveLength(2);
  });
});
