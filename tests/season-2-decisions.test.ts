/* eslint-disable @typescript-eslint/no-explicit-any -- in-memory stand-ins for the Discord client and the one Prisma call the reminder makes */
import { describe, expect, it, vi } from "vitest";
import { provisionalSeasonRules } from "../src/services/dungeon-bracket-season.js";
import { bossTally } from "../src/services/dungeon-boss-scoring.js";
import { createBracketedDungeonRules, leniencyOf, validBracketedRules } from "../src/services/dungeon-november-rules.js";
import { bracketedVerdict, levelRuleText, type RatingRun } from "../src/services/dungeon-rating.js";
import { SCORING_V2, SEASON2_BEST_COUNT, season2Proposal } from "../src/services/dungeon-season2.js";
import { addedRules } from "../src/services/public-score.js";
import { RAIDS_OPEN_AT } from "../src/services/raid-progress.js";
import { plannedSeasonStarts, remindSeason2, resetSeason2ReminderDay } from "../src/services/season2-reminder.js";

// Owner decisions for Season 2, 30 November 2026 (docs/plans/SEASON_2_SCORING_ANALYSIS_2026-11-30.md, section 6).
const base = provisionalSeasonRules().rules;
const start = new Date("2026-12-09T23:00:00Z");
const decided = season2Proposal(base, [], start, "current-v1", SCORING_V2).rules;

const run = (instanceId: number, levels: number[], encounters: unknown[] = [], seconds = 1800): RatingRun => {
  const began = new Date("2026-12-10T20:00:00Z");
  return { instanceId, difficultyId: 0, durationSec: seconds, completedBy: "final boss", startedAt: began, endedAt: new Date(began.getTime() + seconds * 1000), createdAt: began, runRef: "R",
    competitionData: { players: levels.map((l, i) => ({ name: `P${i}`, level: l, minLevel: l })), encounters },
    players: levels.map((_, i) => ({ character: `P${i}`, memberId: `m${i}`, member: { displayName: `P${i}` }, presentSec: seconds })) };
};
const kill = (name: string) => ({ name, success: true });

describe("Season 2 rules as decided", () => {
  it("is a valid current-v1 rule set with Season 1's leniency and scoring model 2 (2 under, 3 over, parties of 3)", () => {
    expect(validBracketedRules(decided)).toBe(true);
    expect(decided.evidencePolicy).toBe("current-v1");
    expect(decided.leniency).toBe(1);
    expect(decided.scoring).toEqual({ version: 2, timePerLevel: 0.02, minParty: 3, maxOver: 3 });
    expect(leniencyOf(decided)).toEqual({ on: true, presence: 0.5, overLevels: 3, belowLevels: 2 });
  });
  it("never carries leniency into a current-v2 season", () => {
    const strict = season2Proposal(base, [], start, "current-v2", SCORING_V2).rules;
    expect(strict.leniency).toBeUndefined();
    expect(leniencyOf(strict).presence).toBe(0.8);
  });
  it("counts the best 3 of the 4 level 45-59 routes", () => {
    expect(SEASON2_BEST_COUNT["45-59"]).toBe(3);
    expect(decided.brackets.find(b => b.key === "45-59")).toMatchObject({ bestCount: 3 });
    expect(decided.brackets.find(b => b.key === "60")).toMatchObject({ bestCount: 8 });
  });
  it("prices 2 levels under into the target and leaves 4 over unranked (a carry)", () => {
    const band = decided.levelBands["36"]!; // The Deadmines
    const target = decided.targets["36"]!;
    expect(bracketedVerdict(run(36, [band.min - 2, band.max, band.max]), decided).targetSec).toBe(Math.round(target * 1.04));
    expect(bracketedVerdict(run(36, [band.min - 3, band.max, band.max]), decided).reason).toBe("Below level range");
    expect(bracketedVerdict(run(36, [band.max + 3, band.max, band.max]), decided).targetSec).toBe(Math.round(target * 0.94));
    expect(bracketedVerdict(run(36, [band.max + 4, band.max, band.max]), decided).reason).toBe("Overlevel carry");
    expect(bracketedVerdict(run(36, [band.max, band.max]), decided).reason).toBe("Party too small");
  });
  it("states the level rule the season applies", () => {
    expect(levelRuleText(decided, false)).toContain("up to 3 levels");
    expect(levelRuleText(decided, false)).toContain("up to 2 levels");
    expect(levelRuleText(decided, true)).toContain("moins de 3 joueurs");
    expect(levelRuleText(base, false)).toContain("Up to 3 levels below the route are allowed.");
  });
  it("keeps scoring model 2 when the season gains a route mid-season", () => {
    const frozen = createBracketedDungeonRules({ routes: base.routes, brackets: base.brackets, overlevelPenalty: base.overlevelPenalty, evidencePolicy: "current-v1",
      leniency: 1, scoring: SCORING_V2, provisional: base.provisional });
    const added = addedRules(frozen, decided);
    expect(added?.routes).toContain("230");
    expect(added?.rules.scoring).toEqual(SCORING_V2);
    expect(added?.rules.leniency).toBe(1);
  });
});

describe("endgame boss lists (unverified, Classic names)", () => {
  it("Blackrock Depths: a full clear keeps every boss, a rush to the Emperor counts as a skip", () => {
    const full = ["General Angerforge", "Golem Lord Argelmach", "Ambassador Flamelash", "Magmus", "Emperor Dagran Thaurissan"].map(kill);
    expect(bossTally(230, full)).toEqual({ killed: 5, total: 5 });
    expect(bossTally(230, [kill("Emperor Dagran Thaurissan")])).toEqual({ killed: 1, total: 5 });
    // Side bosses are optional: killing them adds nothing.
    expect(bossTally(230, [...full, kill("Lord Incendius"), kill("The Seven")])).toEqual({ killed: 5, total: 5 });
  });
  it("a French client's unknown names still count as bosses, never above the total", () => {
    const french = ["Général Forgehargne", "Seigneur golem Argelmach", "Ambassadeur Cinglefouet", "Magmus", "Empereur Dagran Thaurissan"].map(kill);
    expect(bossTally(230, french)).toEqual({ killed: 5, total: 5 });
    expect(bossTally(230, [...french, kill("Inconnu 1"), kill("Inconnu 2")])).toEqual({ killed: 5, total: 5 });
    // A carried run's kills have ids and no names: each distinct id counts once.
    expect(bossTally(230, [{ id: 9001, success: true }, { id: 9001, success: true }, { id: 9002, success: true }])).toEqual({ killed: 3, total: 5 });
  });
  it("wing routes are told apart by their final boss, French names included", () => {
    expect(bossTally(229, [kill("Pyroguard Emberseer"), kill("General Drakkisath")])).toEqual({ killed: 2, total: 4 });
    expect(bossTally(229, [kill("Général Drakkisath")])).toEqual({ killed: 1, total: 4 });
    expect(bossTally(429, [kill("Captain Kromcrush"), kill("King Gordok")])).toEqual({ killed: 2, total: 2 });
    expect(bossTally(329, [kill("Baron Rivendare")])).toEqual({ killed: 1, total: 6 });
  });
  // 12 Dec 2026: the boss lists follow what real Season 1-2 clears kill (docs/plans/DUNGEON_SCORING_REVIEW_2026-12-12.md).
  it("a usual full clear is a full clear on the routes whose lists were corrected from real runs", () => {
    const ids = (...list: number[]) => list.map(id => ({ id, success: true }));
    // Upper Blackrock Spire: Solakar Flamewreath has no encounter in the Forever client.
    expect(bossTally(229, ids(3062, 3063, 3068, 3069))).toEqual({ killed: 4, total: 4 });
    // Zul'Farrak without Hydromancer Velratha and Gahz'rilla (10 of 14 recorded clears); Shadowpriest Sezz'ziz is killed in every one.
    expect(bossTally(209, ids(595, 596, 597, 598, 599, 600))).toEqual({ killed: 6, total: 6 });
    // Sunken Temple: Hazzas was never recorded; Dreamscythe, Weaver and Atal'alarion are part of the usual clear (16, 16, 13 of 17),
    // so an 18-minute run without Atal'alarion is a skip run. Alcaz Prison: The Questioner is a side boss.
    expect(bossTally(109, ids(3589, 3586, 3584, 3588, 3587, 3582))).toEqual({ killed: 6, total: 6 });
    expect(bossTally(109, ids(3589, 3586, 3584, 3588, 3587))).toEqual({ killed: 5, total: 6 });
    expect(bossTally(2994, ids(3403, 3410, 3418, 3409))).toEqual({ killed: 4, total: 4 });
    // Maraudon: the usual route goes through both wings; a Princess rush is still a skip.
    expect(bossTally(349, ids(422, 423, 424, 425, 426, 429))).toEqual({ killed: 6, total: 6 });
    expect(bossTally(349, ids(426, 429))).toEqual({ killed: 2, total: 6 });
  });
  it("verified Season 1 lists keep counting only the bosses they know", () => {
    expect(bossTally(36, [kill("Edwin VanCleef"), kill("Some other kill")])).toEqual({ killed: 1, total: 6 });
  });
});

describe("the calendar after Season 2", () => {
  it("plans Season 3 for 27 January 2027, 15:00 Pacific", () => {
    expect(plannedSeasonStarts().map(p => [p.number, p.at.toISOString()])).toEqual([[2, "2026-12-09T23:00:00.000Z"], [3, "2027-01-27T23:00:00.000Z"]]);
  });
  it("reminds the owner to schedule Season 3 once Season 2 runs", async () => {
    resetSeason2ReminderDay();
    const send = vi.fn(async () => undefined);
    const dm = { send, messages: { fetch: vi.fn(async () => ({ some: () => false })) } };
    const client: any = { user: { id: "bot" }, users: { fetch: async () => ({ createDM: async () => dm }) } };
    const db: any = { officialSeason: { findFirst: async ({ where }: any) => where.startsAt?.gt ? null : { number: 2 } } };
    expect(await remindSeason2(client, db, async () => "owner", new Date("2027-01-01T10:00:00Z"), () => undefined)).toBe(false);
    expect(await remindSeason2(client, db, async () => "owner", new Date("2027-01-22T10:00:00Z"), () => undefined)).toBe(true);
    const text = (send.mock.calls as any)[0][0].content as string;
    expect(text).toContain("Season 3 reminder");
    expect(text).toContain("season2-activate date:2027-01-27");
  });
  it("raids open with Season 2, at 23:00 UTC on 9 December", () => {
    expect(RAIDS_OPEN_AT.toISOString()).toBe("2026-12-09T23:00:00.000Z");
  });
});
