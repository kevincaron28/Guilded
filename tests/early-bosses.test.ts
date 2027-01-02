import { describe, expect, it } from "vitest";
import { ROUTE_BOSSES, type RouteBosses } from "../src/services/dungeon-bosses.js";
import { bossTally, clockTally, earlyBossTime } from "../src/services/dungeon-boss-scoring.js";
import { provisionalSeasonRules } from "../src/services/dungeon-bracket-season.js";
import { calculateDungeonRating, dungeonRating, frozenRating, type RatingRun } from "../src/services/dungeon-rating.js";
import { withIntegrityWindow } from "../src/services/dungeon-integrity.js";
import { SCORING_V2, season2Proposal } from "../src/services/dungeon-season2.js";
import { createBracketedDungeonRules, type BracketedRules } from "../src/services/dungeon-november-rules.js";
import { publicWithEarlyBosses, withEarlyBosses } from "../src/services/early-bosses.js";
import { prismaLeaderboardStore, type LeaderRun } from "../src/services/public-leaderboard.js";
import { fullClear, rateRun, recordRun, scoreBasis } from "../src/services/public-score.js";
import { scoreNotes } from "../src/services/score-explain.js";

// Kevin, 1 January 2027: "when doing full undead and living runs of stratholme does it ... seperate in two?", "make sure similar dungeons do
// the same" and "Fix both": a boss of the next part that dies early counts for its own part.

const DAY = Date.UTC(2026, 11, 20, 20) / 1000;
const SEASON = new Date("2026-12-09T23:00:00Z");
// Season 2 as it runs: boss rule 2 (a skip adds time), the softer curve and the review hold.
const S2: BracketedRules = { ...withIntegrityWindow(season2Proposal(provisionalSeasonRules().rules, [], SEASON, "current-v1", SCORING_V2).rules, SEASON, null), bossScoring: { version: 2 }, curve: { version: 1, exponent: 0.75 }, fastReview: { version: 1, share: 0.4 } } as BracketedRules;
const GROUP = ["Tank Aa", "Heal Bb", "Dps Cc", "Dps Dd", "Dps Ee"];
const route = (key: string): RouteBosses => ROUTE_BOSSES.find((r) => r.key === key)!;
const idOf = (key: string, name: string) => route(key).bosses.find((b) => b.name === name)!.ids[0]!;
const required = (key: string) => route(key).bosses.filter((b) => !b.optional && !b.final);
const finalOf = (key: string) => route(key).bosses.find((b) => b.final)!;

interface Made { key: string; /** minutes after the day's start */ at: number; /** minute of each kill */ kills: [id: number, minute: number][]; group?: string[]; difficulty?: number }
/** A finished run of `key`: it starts `at`, each kill dies at its own minute of the run, and the last boss ends it. */
function made({ key, at, kills, group = GROUP, difficulty = 0 }: Made, index = 0): LeaderRun {
  const start = DAY + at * 60, end = start + Math.max(...kills.map(([, minute]) => minute)) * 60;
  return { runId: `run-${key}-${at}-${index}`, instanceId: route(key).instanceId, routeKey: key, difficultyId: difficulty, dungeonName: route(key).name, durationSec: end - start, endedAt: new Date(end * 1000), deaths: 0, confirmations: 1,
    evidence: { startedAt: new Date(start * 1000), completedBy: "final boss", encounters: kills.map(([id, minute]) => ({ id, name: `#${id}`, success: true, source: "native", at: start + minute * 60, startedAt: start + minute * 60 - 50 })) },
    players: group.map((character, i) => ({ character, realm: "Forever", className: null, role: ["TANK", "HEALER"][i] ?? "DAMAGER", level: 60, minLevel: 60, presentSec: end - start, guild: null })) } as unknown as LeaderRun;
}
/** The whole part, a boss every five minutes, without `left` and with `extra` bosses of other parts killed at minute 3, 4... */
function part(key: string, at: number, { left = [], extra = [], ...rest }: { left?: string[]; extra?: number[]; group?: string[]; difficulty?: number } = {}): LeaderRun {
  const own = [...required(key).filter((b) => !left.includes(b.name)), finalOf(key)];
  return made({ key, at, kills: [...extra.map((id, i): [number, number] => [id, 3 + i]), ...own.map((b, i): [number, number] => [b.ids[0]!, 10 + i * 5])], ...rest });
}
const minutes = (run: LeaderRun) => run.durationSec / 60;
const tally = (run: LeaderRun) => bossTally(run.instanceId, run.evidence?.encounters);
const points = (run: LeaderRun, rules: BracketedRules = S2) => rateRun(run, rules).score?.points ?? null;

describe("a boss killed early counts for its own part", () => {
  const parts = ROUTE_BOSSES.filter((r) => r.key.includes(":"));
  // Every ordered pair of parts of the four maps whose second part has a boss to lose (the Armory has only its last one).
  const pairs = parts.flatMap((a) => parts.filter((b) => b !== a && b.instanceId === a.instanceId && required(b.key).length).map((b) => [a.key, b.key] as const));
  it("covers the four maps, both orders", () => expect(pairs).toHaveLength(9 + 2 + 2 + 6));
  it.each(pairs)("%s with a boss of %s, then %s itself", (first, second) => {
    const boss = required(second)[0]!;
    const a = part(first, 0, { extra: [boss.ids[0]!] }), b = part(second, minutes(a) + 5, { left: [boss.name] });
    const [one, two] = publicWithEarlyBosses([a, b]) as [LeaderRun, LeaderRun];
    const total = required(second).length + 1;
    expect(tally(b)).toEqual({ killed: total - 1, total });
    expect(tally(two)).toEqual({ killed: total, total, early: [180] });
    expect(tally(one)).toEqual(tally(part(first, 0)));
    expect({ ...one, evidence: null }).toEqual({ ...a, evidence: null });
    expect({ ...two, evidence: null }).toEqual({ ...b, evidence: null });
    // More than as a skip, never more than the same time with the boss killed inside it; the first run's points do not move.
    if (points(b) !== null) {
      expect(points(two)).toBeGreaterThan(points(b)!);
      expect(points(two)).toBeLessThan(points({ ...two, evidence: { ...b.evidence!, encounters: [...b.evidence!.encounters, { id: boss.ids[0], success: true, at: b.evidence!.startedAt.getTime() / 1000 + 60 }] } })!);
    }
    expect(points(one)).toBe(points(a));
    // A speed record asks for every boss on the clock.
    expect(fullClear(two)).toBe(false);
    expect(recordRun(two, S2)).toBe(false);
  });
  it("no boss stands on two parts' lists, so a kill never has two homes", () => {
    for (const map of [189, 229, 329, 429]) {
      const ids = parts.filter((r) => r.instanceId === map).flatMap((r) => r.bosses.flatMap((b) => [...b.ids]));
      expect(new Set(ids).size).toBe(ids.length);
    }
  });
  it("one kill is never counted in both runs: the first run loses what stood in for its own skipped boss", () => {
    const barthilas = idOf("329:service", "Magistrate Barthilas");
    const a = part("329:main", 0, { left: ["The Unforgiven"], extra: [barthilas] });
    expect(tally(a)).toEqual({ killed: 6, total: 6 });
    const [one, two] = publicWithEarlyBosses([a, part("329:service", 60, { left: ["Magistrate Barthilas"] })]) as [LeaderRun, LeaderRun];
    expect(tally(one)).toEqual({ killed: 5, total: 6 });
    expect(tally(two)).toMatchObject({ killed: 6, total: 6 });
  });
});

describe("only the same visit of the same group", () => {
  const unforgiven = idOf("329:main", "The Unforgiven");
  const service = (rest: object = {}) => part("329:service", 0, { extra: [unforgiven], ...rest });
  const main = (at: number, rest: object = {}) => part("329:main", at, { left: ["The Unforgiven"], ...rest });
  const counts = (runs: LeaderRun[]) => publicWithEarlyBosses(runs).map((run) => tally(run)?.killed);
  it("a run without a second part keeps exactly what it shows, and so does an ordinary pair", () => {
    for (const runs of [[service()], [main(60)], [part("329:main", 0), part("329:service", 60)]]) expect(publicWithEarlyBosses(runs)).toEqual(runs);
  });
  it("walking on, stepping out and coming back, or a swapped player is still the visit", () => {
    expect(counts([service(), main(36)])).toEqual([6, 6]);
    expect(counts([service(), main(60)])).toEqual([6, 6]);
    expect(counts([service(), main(40, { group: [...GROUP.slice(0, 4), "New Ff"] })])).toEqual([6, 6]);
    expect(counts([service(), main(40, { difficulty: 1 })])).toEqual([6, 6]);
  });
  it("a groupmate's copy works too: first names only, no boss names, and a clock that is a few seconds off", () => {
    const copy = main(36, { group: ["Tank", "Heal", "Dps Cc", "Dps Dd", "Dps Ee"] }), first = service();
    for (const e of first.evidence!.encounters as { name?: string; startedAt?: number }[]) { delete e.name; delete e.startedAt; }
    copy.evidence!.startedAt = new Date(first.endedAt.getTime() - 20_000);
    expect(counts([first, copy])).toEqual([6, 6]);
  });
  it("a longer break, another group or the other order is not", () => {
    expect(counts([service(), main(90)])).toEqual([6, 5]);
    expect(counts([service(), main(40, { group: ["Tank Aa", "Heal Bb", "X", "Y", "Z"] })])).toEqual([6, 5]);
    expect(counts([main(0), part("329:service", 60, { extra: [unforgiven] })])).toEqual([5, 6]);
  });
  it("the map was reset when a part is done twice or a boss dies twice: nothing carries over", () => {
    expect(counts([service(), main(40), main(90)])).toEqual([6, 6, 5]);
    expect(counts([service(), part("329:main", 40, { left: ["The Unforgiven"], extra: [idOf("329:service", "Nerub'enkan")] })])).toEqual([6, 6]);
  });
  it("three and four parts in a row: each boss goes to its own part, from any run before it", () => {
    const kromcrush = idOf("429:north", "Captain Kromcrush"), tendris = idOf("429:west", "Tendris Warpwood");
    const east = part("429:east", 0, { extra: [kromcrush, tendris] }), west = part("429:west", 40, { left: ["Tendris Warpwood"] }), north = part("429:north", 85, { left: ["Captain Kromcrush"] });
    expect(publicWithEarlyBosses([north, east, west]).map((run) => tally(run))).toEqual([{ killed: 2, total: 2, early: [180] }, { killed: 4, total: 4 }, { killed: 5, total: 5, early: [60] }]);
    const loksey = idOf("189:library", "Houndmaster Loksey"), fairbanks = idOf("189:cathedral", "High Inquisitor Fairbanks");
    const scarlet = [part("189:graveyard", 0, { extra: [loksey] }), part("189:armory", 20, { extra: [fairbanks] }), part("189:library", 40, { left: ["Houndmaster Loksey"] }), part("189:cathedral", 60, { left: ["High Inquisitor Fairbanks"] })];
    expect(publicWithEarlyBosses(scarlet).map((run) => tally(run)?.killed)).toEqual([2, undefined, 2, 2]);
  });
  it("a wipe on the boss, or a kill without a time, is read for what it is", () => {
    const wiped = service();
    (wiped.evidence!.encounters[0] as { success: boolean }).success = false;
    expect(counts([wiped, main(60)])).toEqual([6, 5]);
    const untimed = service();
    delete (untimed.evidence!.encounters[0] as { at?: number }).at;
    expect(tally(publicWithEarlyBosses([untimed, main(60)])[1]!)).toEqual({ killed: 6, total: 6, early: [null] });
  });
});

describe("nobody gains by killing bosses early", () => {
  it("the time follows the boss: at least half its part of the target, at most what a skip would add", () => {
    const at = (sec: number | null) => earlyBossTime(3600, { killed: 6, total: 6, early: [sec] });
    expect([at(null), at(60), at(420), at(5000)]).toEqual([300, 300, 420, 1200]);
    expect(earlyBossTime(3600, { killed: 6, total: 6 })).toBe(0);
    expect(clockTally({ killed: 6, total: 6, early: [1, 2] })).toEqual({ killed: 4, total: 6 });
  });
  it("clearing nearly all of the second side inside the first wins nothing over two ordinary runs", () => {
    const names = required("329:service").map((b) => b.name), kills: [number, number][] = [];
    required("329:main").forEach((b, i) => kills.push([b.ids[0]!, 6 * (i + 1)]));
    names.forEach((name, i) => kills.push([idOf("329:service", name), 35 + 5 * i]));
    const long = made({ key: "329:main", at: 0, kills: [...kills, [finalOf("329:main").ids[0]!, 60]] });
    const short = made({ key: "329:service", at: 62, kills: [[finalOf("329:service").ids[0]!, 9]] });
    const honest = made({ key: "329:service", at: 62, kills: [...names.map((name, i): [number, number] => [idOf("329:service", name), 5 * (i + 1)]), [finalOf("329:service").ids[0]!, 34]] });
    // (Nine minutes is also under the season's review hold; the points are what an officer's approval would give.)
    const approved = { ...publicWithEarlyBosses([long, short])[1]!, reviewedAt: new Date() };
    expect(tally(approved)).toMatchObject({ killed: 6, total: 6 });
    expect(points(approved)).toBeLessThanOrEqual(points(honest)!);
  });
  it("Season 3 already times a run against the bosses on its clock: the points stay, the count is right", () => {
    const { routes, brackets, overlevelPenalty, scoring, curve } = S2;
    const s3 = { ...createBracketedDungeonRules({ routes, brackets, overlevelPenalty, scoring, curve, evidencePolicy: "current-v1", bossScoring: { version: 3, share: 0.5, more: 0.75 } } as never), seasonWindow: S2.seasonWindow } as BracketedRules;
    const a = part("329:service", 0, { extra: [idOf("329:main", "The Unforgiven")] }), b = part("329:main", 60, { left: ["The Unforgiven"] });
    const two = publicWithEarlyBosses([a, b])[1]!;
    expect(points(two, s3)).toBe(points(b, s3));
    expect(rateRun(two, s3).score?.bosses).toMatchObject({ killed: 6, total: 6 });
  });
  it("Season 1's rule reads the run as it always did", () => {
    const a = part("329:service", 0, { extra: [idOf("329:main", "The Unforgiven")] }), b = part("329:main", 60, { left: ["The Unforgiven"] });
    const s1 = { ...S2, bossScoring: { version: 1 as const } } as BracketedRules;
    const two = publicWithEarlyBosses([a, b])[1]!;
    expect(rateRun(two, s1)).toEqual(rateRun(b, s1));
  });
});

const asStored = (run: LeaderRun) => ({ instanceId: run.instanceId, difficultyId: run.difficultyId, dungeonName: run.dungeonName, runRef: run.runId, durationSec: run.durationSec, startedAt: run.evidence!.startedAt, endedAt: run.endedAt, createdAt: run.endedAt, reviewedAt: null,
  completedBy: "final boss", competitionData: { players: run.players.map((p) => ({ name: p.character, level: 60, minLevel: 60 })), encounters: run.evidence!.encounters },
  players: run.players.map((p) => ({ character: p.character, memberId: p.character, role: p.role, presentSec: run.durationSec, inGuild: true, member: { displayName: p.character, guildId: "g" } })) });

describe("where it is read", () => {
  const a = part("329:main", 0, { extra: [idOf("329:service", "Magistrate Barthilas")] }), b = part("329:service", 60, { left: ["Magistrate Barthilas"] });
  const shown = publicWithEarlyBosses([a, b])[1]!;

  it("the server's board gives the same points as the website, and a closed season's stored row stays valid", async () => {
    const database = { dungeonRun: { findMany: async () => [asStored(a), asStored(b)] } };
    const rows = await dungeonRating(database as never, "g", { id: "s", startsAt: SEASON, status: "ACTIVE", ratingRules: S2 });
    const detail = rows[0]!.details!.find((d) => d.dungeonKey === "329:service")!;
    expect(detail).toMatchObject({ points: points(shown), bossesKilled: 6, bossesTotal: 6, durationSec: b.durationSec });
    expect(detail.bossesEarly).toEqual([180]);
    expect(frozenRating(JSON.parse(JSON.stringify(rows)))).not.toBeNull();
    const forged = JSON.parse(JSON.stringify(rows)) as typeof rows;
    delete forged[0]!.details!.find((d) => d.dungeonKey === "329:service")!.bossesEarly;
    expect(frozenRating(forged)).toBeNull();
    // Without the run before it, the same run is a skip as today.
    expect(calculateDungeonRating(withEarlyBosses([asStored(b)]) as unknown as RatingRun[], S2)[0]!.points).toBe(points(b));
  });
  it("the run's page says which boss and how much time, in both languages", () => {
    const basis = scoreBasis(shown, S2)!;
    expect(basis.countedSec).toBe(b.durationSec + 225);
    expect(scoreNotes((en) => en, shown, basis)).toEqual(["Magistrate Barthilas died in the run just before this one. It counts here, with 3:45 added for the fight."]);
    expect(scoreNotes((_en, fr) => fr, shown, basis)[0]).toContain("Magistrate Barthilas : tué dans l'essai juste avant.");
  });
  it("one day, one character or one run alone still finds the run before it", async () => {
    const rows = [a, b].map((run) => ({ id: run.runId, challenge: null, gameEdition: "forever", instanceId: run.instanceId, routeKey: run.routeKey, difficultyId: 0, dungeonName: run.dungeonName, durationSec: run.durationSec, startedAt: run.evidence!.startedAt, endedAt: run.endedAt, deaths: 0, bracket: null, season: null,
      confirmations: 1, evidenceVersion: 1, completedBy: "final boss", encounters: run.evidence!.encounters, integrity: null, evidenceReceivedAt: null, reviewedAt: null, players: run.players.map((p) => ({ ...p, displayName: null })) }));
    const inside = (where: { endedAt?: { gte?: Date; lt?: Date; lte?: Date }; OR?: { endedAt: { gte: Date; lte: Date } }[]; id?: string }, row: (typeof rows)[number]): boolean => where.OR ? where.OR.some((w) => inside(w, row))
      : (!where.id || where.id === row.id) && (!where.endedAt?.gte || row.endedAt >= where.endedAt.gte) && (!where.endedAt?.lt || row.endedAt < where.endedAt.lt) && (!where.endedAt?.lte || row.endedAt <= where.endedAt.lte);
    let asked = 0;
    const database = { publicRun: { findMany: async ({ where }: { where: never }) => { asked++; return rows.filter((row) => inside(where, row)); }, findFirst: async ({ where }: { where: never }) => rows.find((row) => inside(where, row)) ?? null } };
    const store = prismaLeaderboardStore(database as never);
    const day = await store.runs({ from: new Date(a.endedAt.getTime() + 60_000), to: new Date(b.endedAt.getTime() + 60_000) } as never);
    expect(day.map((run) => [run.runId, tally(run)?.killed])).toEqual([[b.runId, 6]]);
    expect(tally((await store.run!(b.runId))!)?.killed).toBe(6);
    asked = 0;
    expect((await store.runs({} as never)).map((run) => tally(run)?.killed)).toEqual([6, 6]);
    expect(asked).toBe(1);
  });
});
