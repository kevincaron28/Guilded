import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deleteDungeonTitles } from "../src/services/data-deletion.js";
import { reviseRules, routeTargetAt } from "../src/services/dungeon-november-rules.js";
import { curveExponent, timeRating } from "../src/services/dungeon-rating.js";
import { routeTimes, topShareOf } from "../src/services/dungeon-score-times.js";
import { season2Proposal } from "../src/services/dungeon-season2.js";
import type { OfficialWindow } from "../src/services/official-seasons.js";
import { createLeaderboardPages, type LeaderboardStore, type LeaderPlayer, type LeaderRun } from "../src/services/public-leaderboard.js";
import { publicRules, publicSeasons, rateRun, scoreBasis, snapshotRules, type ScoreRow, type ScoreRun } from "../src/services/public-score.js";
import { dungeonTimes, nextStep } from "../src/services/score-times.js";
import { TITLE_GOALS, TITLES, awardSeasonTitles, crowned, hasTitles, nextTitle, reachedTitles, runSeasonTitles, titleBook, type ClosedSeasons, type TitleDb, type TitleRecord } from "../src/services/season-titles.js";
import { createWebApp, type WebResponse } from "../src/services/web-app.js";
import { memoryWebStore } from "./helpers/memory-web-store.js";

// Dungeon season titles and "How do I get a higher score?" (Kevin, 1 January 2027: "how to score a 400 on a dungeon", "should we also have
// titles/rank like keystone master in retail?"): src/services/season-titles.ts, season-titles-web.ts and score-times.ts.

const SEASON2 = new Date("2026-12-09T23:00:00Z"), SEASON3 = new Date("2027-01-27T23:00:00Z"), SEASON4 = new Date("2027-03-17T22:00:00Z"), HOUR = 3_600_000, DAY = 24 * HOUR;
const rules = season2Proposal({ ...publicRules(), evidencePolicy: "current-v1" }, [], SEASON3, "current-v1").rules;
const window = (number: number, start: Date, end: Date | null): OfficialWindow => ({ number, name: `Season ${number}`, start, end, rules: snapshotRules(rules, start) });
const CALENDAR = [window(1, new Date("2026-11-04T23:00:00Z"), SEASON2), window(2, SEASON2, SEASON3), window(3, SEASON3, null)];

/** A season score row as characterScores makes them. */
const row = (character: string, points: number, runIds: string[] = [`${character}-1`], bracket = "60", realm = "Doomhowl"): ScoreRow => ({
  player: { character, realm, className: "Mage", role: "DPS", level: 60 }, bracket, points,
  routes: runIds.map((runId) => ({ key: runId, points: Math.round(points / runIds.length), counted: true, run: { runId } as unknown as ScoreRun }))
});

type Stored = { id: string; gameEdition: string; season: number; bracket: string; playerKey: string; title: string; points: number; place: number | null; runIds: string[]; earnedAt: Date; revokedAt: Date | null };
/** The two tables the job uses, in memory. `voided`: the runs taken off the boards. */
function titleTable(voided = new Set<string>()) {
  const rows: Stored[] = [];
  const writes: string[] = [];
  type Where = { gameEdition?: string; season?: number; revokedAt?: null; id?: string | { in: string[] }; OR?: { playerKey: { startsWith: string } }[] };
  const fits = (r: Stored, where: Where) => (where.gameEdition === undefined || r.gameEdition === where.gameEdition) && (where.season === undefined || r.season === where.season)
    && (!("revokedAt" in where) || r.revokedAt === null) && (where.id === undefined || (typeof where.id === "string" ? r.id === where.id : where.id.in.includes(r.id)))
    && (!where.OR || where.OR.some((part) => r.playerKey.startsWith(part.playerKey.startsWith)));
  const db = {
    dungeonTitle: {
      findMany: async ({ where }: { where: Where }) => rows.filter((r) => fits(r, where)).map((r) => ({ ...r })),
      createMany: async ({ data }: { data: Omit<Stored, "id" | "revokedAt">[] }) => { writes.push("create"); for (const item of data) rows.push({ ...item, id: `t${rows.length + 1}`, revokedAt: null }); return { count: data.length }; },
      updateMany: async ({ where, data }: { where: Where; data: Partial<Stored> }) => { writes.push("update"); const hit = rows.filter((r) => fits(r, where)); for (const r of hit) Object.assign(r, data); return { count: hit.length }; },
      deleteMany: async ({ where }: { where: Where }) => { const hit = rows.filter((r) => fits(r, where)); for (const r of hit) rows.splice(rows.indexOf(r), 1); return { count: hit.length }; }
    },
    publicRun: { findMany: async ({ where }: { where: { id: { in: string[] }; status: string } }) => where.id.in.filter((id) => where.status === "VOIDED" && voided.has(id)).map((id) => ({ id })) }
  };
  const held = (playerKey: string) => rows.filter((r) => r.playerKey === playerKey && !r.revokedAt).map((r) => r.title);
  return { db: db as unknown as TitleDb, rows, writes, held, voided };
}
const at = (days: number, from = SEASON3) => new Date(from.getTime() + days * DAY);

describe("the titles and their goals", () => {
  it("has the five titles and the crown Kevin said yes to, with his goals", () => {
    expect(TITLES.map((title) => [title.en, title.fr])).toEqual([["Torchbearer", "Porte-flambeau"], ["Gatebreaker", "Brise-portes"], ["Deepwalker", "Marche-profondeurs"], ["Timetamer", "Dompte-temps"], ["Guilded Legend", "Légende Guilded"], ["Guilded Crown", "Couronne Guilded"]]);
    expect(TITLE_GOALS["60"]!.map((step) => step.points)).toEqual([400, 800, 1200, 1600, 2000]);
    expect(TITLE_GOALS["15-29"]!.map((step) => step.points)).toEqual([400, 600, 1000]);
    expect(TITLE_GOALS["30-44"]).toEqual(TITLE_GOALS["15-29"]);
    expect(TITLE_GOALS["45-59"]!.map((step) => step.points)).toEqual([400, 600, 750]);
  });
  it("can be reached in every level range of the season, and never past its best score", () => {
    for (const bracket of rules.brackets) {
      const goals = TITLE_GOALS[bracket.key];
      expect(goals, bracket.key).toBeDefined();
      expect(goals!.at(-1)!.points, bracket.key).toBeLessThanOrEqual(bracket.bestCount * 400);
    }
  });
  it("reads a score: what it reached, and what comes next above the title held", () => {
    expect(reachedTitles("60", 399)).toEqual([]);
    expect(reachedTitles("60", 800).map((step) => step.title)).toEqual(["torchbearer", "gatebreaker"]);
    expect(nextTitle("60", 800)).toEqual({ title: "deepwalker", points: 1200 });
    expect(nextTitle("60", 2000)).toBeNull();
    expect(nextTitle("60", 700, "deepwalker")).toEqual({ title: "timetamer", points: 1600 });
    expect(nextTitle("15-29", 1000)).toBeNull();
    expect(reachedTitles("unknown", 5000)).toEqual([]);
  });
  it("starts with Season 3, and never for a week or the beta", () => {
    expect(["s1", "s2", "s3", "s4", "beta", "week"].map((id) => hasTitles({ id }))).toEqual([false, false, true, true, false, false]);
  });
  it("has a painted picture for every title", () => {
    for (const title of TITLES) for (const size of [128, 256]) {
      const files = title.emblem ? [`badge-art/frames/${title.tier}-${size}.webp`, `badge-art/emblems/${title.emblem}-${size}.webp`] : ["podium-art/crown.webp"];
      for (const file of files) expect(existsSync(new URL(`../site/${file}`, import.meta.url)), file).toBe(true);
    }
    expect(readFileSync(new URL("../scripts/build-site.mjs", import.meta.url), "utf8")).toContain("podium-art/crown.webp");
  });
});

describe("writing down who earned what", () => {
  it("adds each title once, and a second pass changes nothing", async () => {
    const t = titleTable();
    expect(await awardSeasonTitles(t.db, "forever", 3, [row("Xaldin", 1250), row("Newbie", 120)], at(2))).toEqual({ earned: 3, restored: 0, removed: 0 });
    expect(t.held("xaldin|doomhowl")).toEqual(["torchbearer", "gatebreaker", "deepwalker"]);
    expect(t.rows[0]).toMatchObject({ season: 3, bracket: "60", points: 1250, place: null, runIds: ["Xaldin-1"], earnedAt: at(2) });
    const writes = t.writes.length;
    expect(await awardSeasonTitles(t.db, "forever", 3, [row("Xaldin", 1300)], at(3))).toEqual({ earned: 0, restored: 0, removed: 0 });
    expect(t.writes.length).toBe(writes);
    expect(await awardSeasonTitles(t.db, "forever", 3, [row("Xaldin", 1600)], at(4))).toMatchObject({ earned: 1 });
  });
  it("keeps a title when the score drops for any reason but a removed run", async () => {
    const t = titleTable();
    await awardSeasonTitles(t.db, "forever", 3, [row("Xaldin", 820, ["r1", "r2"])], at(2));
    expect(await awardSeasonTitles(t.db, "forever", 3, [row("Xaldin", 700, ["r1", "r2"])], at(3))).toMatchObject({ removed: 0 });
    expect(await awardSeasonTitles(t.db, "forever", 3, [], at(3))).toMatchObject({ removed: 0 });
    expect(t.held("xaldin|doomhowl")).toEqual(["torchbearer", "gatebreaker"]);
  });
  it("takes back only what a removed run carried, and gives it back once earned again", async () => {
    const t = titleTable();
    await awardSeasonTitles(t.db, "forever", 3, [row("Xaldin", 820, ["r1", "fake"])], at(2));
    t.voided.add("fake");
    expect(await awardSeasonTitles(t.db, "forever", 3, [row("Xaldin", 430, ["r1"])], at(3))).toMatchObject({ removed: 1 });
    expect(t.held("xaldin|doomhowl")).toEqual(["torchbearer"]);
    expect(await awardSeasonTitles(t.db, "forever", 3, [row("Xaldin", 810, ["r1", "r3"])], at(4))).toMatchObject({ earned: 0, restored: 1 });
    expect(t.held("xaldin|doomhowl")).toEqual(["torchbearer", "gatebreaker"]);
  });
  it("leaves out a hidden profile and a deleted player", async () => {
    const t = titleTable();
    const hidden = row("Secret", 900);
    hidden.player.hidden = true;
    await awardSeasonTitles(t.db, "forever", 3, [hidden, row("deleted-player-abc", 900)], at(2), true);
    expect(t.rows).toEqual([]);
  });
});

describe("the crown", () => {
  it("goes to the top three of level 60, with a tie sharing its place", () => {
    const places = (list: ScoreRow[]) => crowned(list).map(({ row: r, place }) => [r.player.character, place]);
    expect(places([row("A", 1900), row("B", 1800), row("C", 1700), row("D", 1600), row("E", 1999, ["e"], "15-29")])).toEqual([["A", 1], ["B", 2], ["C", 3]]);
    expect(places([row("A", 1900), row("B", 1700), row("C", 1700), row("D", 1700), row("E", 100)])).toEqual([["A", 1], ["B", 2], ["C", 2], ["D", 2]]);
    expect(places([row("A", 900)])).toEqual([["A", 1]]);
  });
  it("is given once, and only moves when a crowned score rested on a removed run", async () => {
    const t = titleTable();
    const top = [row("A", 1900), row("B", 1800), row("C", 1700), row("D", 1650)];
    await awardSeasonTitles(t.db, "forever", 3, top, at(60), true);
    const crowns = () => t.rows.filter((r) => r.title === "crown" && !r.revokedAt).map((r) => `${r.playerKey.split("|")[0]}${r.place}`).sort();
    expect(crowns()).toEqual(["a1", "b2", "c3"]);
    // A late run cannot take a crown back after the season.
    await awardSeasonTitles(t.db, "forever", 3, [row("D", 1950), ...top.slice(0, 3)], at(61), true);
    expect(crowns()).toEqual(["a1", "b2", "c3"]);
    t.voided.add("A-1");
    await awardSeasonTitles(t.db, "forever", 3, [row("A", 300, ["A-2"]), ...top.slice(1)], at(62), true);
    expect(crowns()).toEqual(["b1", "c2", "d3"]);
    expect(t.held("a|doomhowl")).toEqual([]);
  });
});

describe("the pass every quarter of an hour", () => {
  const source = (now: Date, scores: Record<string, ScoreRow[]>, calendar = CALENDAR) => {
    const asked: string[] = [];
    return { asked, seasons: async () => publicSeasons(now, calendar), scores: async (period: { id: string }) => { asked.push(period.id); return scores[period.id] ?? []; } };
  };
  it("does nothing at all before Season 3", async () => {
    const t = titleTable(), now = at(-10), from = source(now, { s2: [row("Xaldin", 1700)] });
    expect(await runSeasonTitles(t.db, from, now, new Map())).toEqual([]);
    expect([from.asked, t.rows]).toEqual([[], []]);
  });
  it("records Season 3 from its start, and Season 2 once, 72 hours after its end", async () => {
    const t = titleTable(), closed: ClosedSeasons = new Map();
    const scores = { s2: [row("Xaldin", 1700)], s3: [row("Dara", 410)] };
    const early = source(at(2), scores);
    expect((await runSeasonTitles(t.db, early, at(2), closed)).map((pass) => pass.season)).toEqual([3]);
    const late = source(at(3.1), scores);
    expect((await runSeasonTitles(t.db, late, at(3.1), closed)).map((pass) => [pass.season, pass.final, pass.earned])).toEqual([[3, false, 0], [2, true, 5]]);
    expect(t.rows.filter((r) => r.season === 2).map((r) => r.title)).toEqual(["torchbearer", "gatebreaker", "deepwalker", "timetamer", "crown"]);
    const again = source(at(3.2), scores);
    await runSeasonTitles(t.db, again, at(3.2), closed);
    expect(again.asked).toEqual(["s3"]);
    // Season 1 never had titles.
    const first = source(at(5, SEASON2), {}, CALENDAR.slice(0, 2));
    expect(await runSeasonTitles(titleTable().db, first, at(5, SEASON2), new Map())).toEqual([]);
  });
  it("looks at an ended season again when a run under one of its titles was removed", async () => {
    const t = titleTable(), closed: ClosedSeasons = new Map();
    const calendar = [...CALENDAR.slice(0, 2), window(3, SEASON3, SEASON4), window(4, SEASON4, null)], now = at(4, SEASON4);
    await runSeasonTitles(t.db, source(now, { s3: [row("Xaldin", 820, ["r1", "fake"])] }, calendar), now, closed);
    t.voided.add("fake");
    const passes = await runSeasonTitles(t.db, source(now, { s3: [row("Xaldin", 430, ["r1"])] }, calendar), now, closed);
    expect(passes.find((pass) => pass.season === 3)).toMatchObject({ final: true, removed: 1 });
    expect(t.held("xaldin|doomhowl")).toEqual(["torchbearer", "crown"]);
  });
});

describe("reading the titles for a page", () => {
  const record = (season: number, title: string, bracket = "60", playerKey = "xaldin|doomhowl", place: number | null = null): TitleRecord => ({ season, bracket, playerKey, title, points: 1, place, earnedAt: SEASON3 });
  const xaldin = { character: "Xaldin Xaldin", realm: "Doomhowl" };
  it("shows the highest title, counts a goal just reached, and keeps one the score no longer shows", () => {
    const book = titleBook([record(3, "gatebreaker"), record(3, "torchbearer"), record(3, "future-title")]);
    expect(book.current({ id: "s3" }, xaldin, "60", 100)).toBe("gatebreaker");
    expect(book.current({ id: "s3" }, xaldin, "60", 1700)).toBe("timetamer");
    expect(book.current({ id: "s3" }, xaldin, "15-29", 100)).toBeNull();
    expect(book.current({ id: "s2" }, xaldin, "60", 1700)).toBeNull();
    expect(titleBook([], false).current({ id: "s3" }, xaldin, "60", 1700)).toBeNull();
  });
  it("lists the seasons gone by, the best title of each, newest first", () => {
    const book = titleBook([record(2, "torchbearer"), record(2, "crown", "60", "xaldin|doomhowl", 2), record(3, "gatebreaker"), record(3, "torchbearer", "15-29"), record(4, "torchbearer")]);
    expect(book.past([xaldin, xaldin], 4)).toEqual([{ season: 3, bracket: "60", title: "gatebreaker", place: null }, { season: 3, bracket: "15-29", title: "torchbearer", place: null }, { season: 2, bracket: "60", title: "crown", place: 2 }]);
  });
});

// Season 2 as it runs: one curve for every dungeon, and the review hold under 40% of the target. `rules` has a 400 time per dungeon (Season 3).
const season2 = reviseRules(season2Proposal({ ...publicRules(), evidencePolicy: "current-v1" }, [], SEASON2, "current-v1").rules, { curve: { version: 1, exponent: 0.75 }, fastReview: { version: 1, share: 0.4 } });

describe("the time each score needs", () => {
  it("is the scoring's own, and earns its score, for every dungeon of both seasons", () => {
    expect([rules.topScore !== undefined, season2.topScore !== undefined]).toEqual([true, false]);
    for (const season of [rules, season2]) for (const key of Object.keys(season.routeBracket)) {
      const { times } = dungeonTimes(season, key)!, own = routeTimes(season, key)!;
      expect(times.map((time) => time.points), key).toEqual([200, 250, 300, 350, 400]);
      expect([0, 2, 3, 4].map((i) => times[i]!.seconds), key).toEqual([own.sec200, own.sec300, own.sec350, own.sec400]);
      for (const { points, seconds } of times) expect(timeRating(seconds, own.sec200, curveExponent(season), topShareOf(season.topScore, key)), `${key} ${points}`).toBeGreaterThanOrEqual(points);
    }
    expect(dungeonTimes(rules, "no-such-dungeon")).toBeNull();
  });
  it("says when 400 waits for a check: in Season 2, not in Season 3", () => {
    expect(dungeonTimes(season2, "389")!.times.map((time) => time.review)).toEqual([false, false, false, false, true]);
    expect(dungeonTimes(rules, "389")!.times.some((time) => time.review)).toBe(false);
  });
  it("marks a dungeon measured on few clears", () => {
    expect(dungeonTimes(rules, "389")!.estimate).toBe(true);
    const measured = { ...rules, topScore: { ...rules.topScore!, routes: { ...rules.topScore!.routes, "389": { share: 0.5, runs: 25 } } } };
    expect(dungeonTimes(measured, "389")!.estimate).toBe(false);
  });
});

const player = (character: string, level: number, extra: Partial<LeaderPlayer> = {}): LeaderPlayer => ({ character, realm: "Doomhowl", className: "Priest", role: "HEALER", level, minLevel: level, presentSec: 9999, ...extra });
/** One run with the whole party at the dungeon's own level; `share` of the target. */
function run(runId: string, key: string, name: string, share: number, hours: number, who = "Oni Hime", season = SEASON3): LeaderRun {
  const durationSec = Math.round(routeTargetAt(rules, key, season)! * share), endedAt = new Date(season.getTime() + hours * HOUR), level = rules.levelBands[key]!.max;
  return { runId, instanceId: Number(key.split(":")[0]), routeKey: key, difficultyId: 0, dungeonName: name, durationSec, endedAt, confirmations: 2, deaths: 0, bracket: rules.routeBracket[key]!, season: "s",
    players: [player(who, level), ...["One", "Two", "Three", "Four"].map((n) => player(`${n} ${runId}`, level, { className: "Mage", role: "DPS" }))],
    evidence: { startedAt: new Date(endedAt.getTime() - durationSec * 1000), completedBy: "final boss", encounters: [] } };
}
const RUNS = [run("rfc", "389", "Ragefire Chasm", 1, 5), run("wc", "43", "Wailing Caverns", 0.9, 9), run("rfc2", "389", "Ragefire Chasm", 1.4, 12)];

describe("a run's next step", () => {
  it("names the next score and the time it takes, and running it gives that score", () => {
    const own = RUNS[1]!, score = rateRun(own, rules).score!, step = nextStep(rules, { durationSec: own.durationSec, points: score.points }, scoreBasis(own, rules)!)!;
    expect(score.points).toBeGreaterThan(200);
    expect(step.points).toBe(250);
    expect(step.seconds + step.fasterBy).toBe(own.durationSec);
    expect(rateRun({ ...own, durationSec: step.seconds }, rules).score!.points).toBeGreaterThanOrEqual(250);
    expect(rateRun({ ...own, durationSec: step.seconds + 15 }, rules).score!.points).toBeLessThan(250);
  });
  it("reaches 400 at the dungeon's own 400 time", () => {
    const own = run("near", "389", "Ragefire Chasm", 0.62, 3), score = rateRun(own, rules).score!, step = nextStep(rules, { durationSec: own.durationSec, points: score.points }, scoreBasis(own, rules)!)!;
    expect([score.points >= 350 && score.points < 400, step.points, step.seconds]).toEqual([true, 400, routeTimes(rules, "389")!.sec400]);
  });
  it("has none at 400 or for a run with a level penalty", () => {
    const basis = scoreBasis(RUNS[0]!, rules)!;
    expect(nextStep(rules, { durationSec: 600, points: 400 }, basis)).toBeNull();
    expect(nextStep(rules, { durationSec: 600, points: 180 }, { ...basis, penaltyPercent: 10 })).toBeNull();
  });
});

describe("the pages and the app's data", () => {
  const NOW = new Date(SEASON3.getTime() + 2 * DAY);
  const titles: TitleRecord[] = [{ season: 2, bracket: "60", playerKey: "oni hime|doomhowl", title: "timetamer", points: 1650, place: null, earnedAt: SEASON3 }];
  const site = (over: Partial<LeaderboardStore> = {}, now = NOW, runs = RUNS) => {
    const inside = (from: Date | null, to: Date | null) => runs.filter((r) => (!from || r.endedAt >= from) && (!to || r.endedAt < to));
    const store: LeaderboardStore = {
      async run(id) { return runs.find((r) => r.runId === id) ?? null; }, async runs({ from, to }) { return inside(from, to); },
      async characterRuns(name) { return runs.filter((r) => r.players.some((p) => p.character.toLowerCase() === name.toLowerCase())); },
      async guilds() { return []; }, async guildRuns() { return []; }, async guildRoster() { return []; }, async titles() { return titles; }, ...over
    };
    const pages = createLeaderboardPages({ store, personal: null, now: () => now, calendar: async () => CALENDAR });
    const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => now });
    return async (path: string) => { const url = new URL(path, "https://guildedwow.com"); const answer = await app.respond({ method: "GET", path: url.pathname, query: url.searchParams, headers: {} }) as WebResponse; expect(answer.status, path).toBe(200); return answer.body as string; };
  };

  it("shows a player's title, what the next one needs and the titles of earlier seasons, in both languages", async () => {
    const get = site();
    const en = await get("/leaderboards/character/Oni%20Hime-Doomhowl?lang=en");
    expect(en).toMatch(/Title · Levels 15[^]*Torchbearer[^]*<b>Gatebreaker<\/b> at 600: \d+ more points/);
    expect(en).toMatch(/Timetamer<\/span>, Season 2/);
    const fr = await get("/leaderboards/character/Oni%20Hime-Doomhowl?lang=fr");
    expect(fr).toMatch(/Titre · Niveaux 15[^]*Porte-flambeau[^]*<b>Brise-portes<\/b> à 600\u00a0: encore \d+ points/);
    expect(fr).toMatch(/Dompte-temps<\/span>, Saison 2/);
  });
  it("puts the badge beside the name in the player ranking and the run's group", async () => {
    const get = site();
    expect(await get("/leaderboards/characters/?bracket=15-29&lang=en")).toMatch(/Oni Hime<\/a><span class="tt-badge"[^>]*aria-label="Torchbearer"/);
    const page = await get("/leaderboards/run/wc?lang=fr");
    expect(page).toMatch(/Oni Hime<\/a>[^]*?aria-label="Porte-flambeau"/);
    expect(page.match(/aria-label="Porte-flambeau"/g)).toHaveLength(1);
  });
  it("says what a higher score takes on the dungeon's page and on a run", async () => {
    const get = site();
    const en = await get("/leaderboards/dungeons/?dungeon=389&lang=en");
    expect(en).toContain("How do I get a higher score?");
    expect(en.match(/<ol>[^]*?<\/ol>/)![0].match(/<li>/g)).toHaveLength(5);
    expect(await get("/leaderboards/dungeons/?dungeon=389&lang=fr")).toContain("Comment avoir un meilleur score?");
    expect(await get("/leaderboards/run/wc?lang=en")).toMatch(/Next step: 250\.<\/b> Finish \d+:\d\d faster, in \d+:\d\d, with the same levels and bosses\./);
    expect(await get("/leaderboards/run/wc?lang=fr")).toMatch(/Prochaine étape : 250\.<\/b> Termine \d+:\d\d plus vite/);
    expect(await get("/leaderboards/dungeons/?dungeon=389&season=all&lang=en")).not.toContain("How do I get a higher score?");
  });
  it("explains the titles on the scoring page from Season 3 on, and shows none before", async () => {
    const en = await site()("/leaderboards/scoring/?lang=en");
    expect(en).toContain('id="titles"');
    expect(en).toMatch(/Timetamer<\/span><span class="muted">Level 60:\u00a0<b>1,600<\/b>/);
    expect(en).toMatch(/Deepwalker<\/span><span class="muted">Level 60:\u00a0<b>1,200<\/b><br>Levels 45 to 59:\u00a0<b>750<\/b><br>Levels 15 to 44:\u00a0<b>1,000<\/b>/);
    const before = site({ async titles() { return []; } }, new Date(SEASON3.getTime() - 5 * DAY), [run("old", "389", "Ragefire Chasm", 0.5, 30, "Oni Hime", SEASON2), run("old2", "43", "Wailing Caverns", 0.5, 31, "Oni Hime", SEASON2)]);
    expect(await before("/leaderboards/scoring/?lang=en")).not.toContain('id="titles"');
    expect(await before("/leaderboards/character/Oni%20Hime-Doomhowl?lang=en")).not.toContain("class=\"ptitle");
    expect(await before("/leaderboards/characters/?bracket=15-29&lang=en")).not.toContain("tt-badge\"");
  });
  it("still shows every page when the titles cannot be read", async () => {
    const get = site({ async titles() { throw new Error("no such table"); } });
    expect(await get("/leaderboards/character/Oni%20Hime-Doomhowl?lang=en")).toContain("Torchbearer");
    expect(await get("/leaderboards/characters/?bracket=15-29&lang=en")).toContain("Oni Hime");
  });
  it("gives the phone app the same titles, times and next steps, as extra fields only", async () => {
    const get = site();
    const boards = JSON.parse(await get("/leaderboards/boards.json?player=Oni%20Hime&detail=1")) as { player: { brackets: { key: string; title: unknown; nextTitle: unknown }[] }; brackets: { key: string; characters: { name: string; title: unknown }[] }[] };
    expect(boards.player.brackets[0]).toMatchObject({ key: "15-29", title: { key: "torchbearer", name: "Torchbearer" }, nextTitle: { key: "gatebreaker", name: "Gatebreaker", points: 600 } });
    expect(boards.brackets.find((b) => b.key === "15-29")!.characters.map((c) => [c.name, c.title])).toContainEqual(["Oni Hime", { key: "torchbearer", name: "Torchbearer" }]);
    const dungeon = JSON.parse(await get("/leaderboards/dungeon-runs.json?dungeon=43&lang=fr")) as { times: { points: number; seconds: number }[]; runs: { notes: string[] }[] };
    expect(dungeon.times.map((time) => time.points)).toEqual([200, 250, 300, 350, 400]);
    expect(dungeon.runs[0]!.notes.at(-1)).toMatch(/^Prochaine étape : 250\. Termine /);
    const scoring = JSON.parse(await get("/leaderboards/scoring.json?lang=en")) as { titles: { key: string; goals: { bracket: string; points: number }[] }[] };
    expect(scoring.titles.map((title) => title.key)).toEqual(TITLES.map((title) => title.key));
    expect(scoring.titles[3]!.goals).toEqual([{ bracket: "Level 60", points: 1600 }]);
  });
});

describe("Delete my data", () => {
  it("takes the member's titles with it and nobody else's", async () => {
    const t = titleTable();
    await awardSeasonTitles(t.db, "forever", 3, [row("Kev Caron", 450), row("Kev Caron", 450, ["x"], "60", "Whitemane"), row("Kev", 450), row("Xaldin", 450)], at(2));
    expect(await deleteDungeonTitles(t.db as never, [{ name: "Kev Caron", realm: "Doomhowl", unique: true }, { name: "Xaldin Xaldin", realm: "Doomhowl", unique: true }])).toBe(2);
    expect(t.rows.map((r) => r.playerKey)).toEqual(["kev caron|whitemane", "kev|doomhowl"]);
    expect(await deleteDungeonTitles(t.db as never, [])).toBe(0);
  });
});
