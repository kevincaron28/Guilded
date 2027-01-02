import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CardCanvas } from "../src/services/card-kit.js";
import { provisionalSeasonRules } from "../src/services/dungeon-bracket-season.js";
import type { BracketedRules } from "../src/services/dungeon-november-rules.js";
import { SCORING_V2, season2Proposal } from "../src/services/dungeon-season2.js";
import type { OfficialWindow } from "../src/services/official-seasons.js";
import { createLeaderboardPages, type LeaderboardStore, type LeaderRun } from "../src/services/public-leaderboard.js";
import { paceNote, paceWords } from "../src/services/score-explain.js";
import { createWebApp } from "../src/services/web-app.js";
import { memoryWebStore } from "./helpers/memory-web-store.js";

// Kevin, 1 January 2027: a run's picture said "1:31 slower" beside a page that said "0:48 slower". The picture took the dungeon's own target, the
// page the run's (the party's levels move it). Both read one figure now; these tests draw the real picture and read the real page.
const START = new Date("2026-12-09T23:00:00Z"), NOW = new Date("2027-01-02T00:00:00Z"), ENDED = new Date("2027-01-01T12:00:00Z");
const BOSSES = ["Nerub'enkan", "Baroness Anastari", "Maleki the Pallid", "Magistrate Barthilas", "Ramstein the Gorger", "Baron Rivendare"];
const rulesWith = (bossScoring: BracketedRules["bossScoring"] | null) => season2Proposal(provisionalSeasonRules().rules, [], START, "current-v1", SCORING_V2, bossScoring).rules;
const RULES = rulesWith({ version: 2 }), KEY = "329:service", TARGET = RULES.targets[KEY]!, LEVEL = RULES.levelBands[KEY]!.max;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const seconds = (text: string) => { const [m, s] = text.split(":").map(Number); return m! * 60 + s!; };

let drawn: string[] = [];
beforeAll(() => {
  const finish = CardCanvas.prototype.finish;
  vi.spyOn(CardCanvas.prototype, "finish").mockImplementation(async function (this: CardCanvas, layers) { const done = await finish.call(this, layers); drawn.push(...done.report.map((entry) => entry.text)); return done; });
});
afterEach(() => { drawn = []; });
afterAll(() => { vi.restoreAllMocks(); });

const makeRun = (durationSec: number, levels: number[], killed = BOSSES, over: Partial<LeaderRun> = {}): LeaderRun => {
  const startedAt = new Date(ENDED.getTime() - durationSec * 1000);
  return { runId: "r1", instanceId: 329, dungeonName: "Stratholme", durationSec, endedAt: ENDED, deaths: 0, bracket: String(LEVEL), season: "s2", confirmations: 2, routeKey: KEY, difficultyId: 0,
    evidence: { startedAt, receivedAt: ENDED, completedBy: "final boss", encounters: killed.map((name) => ({ name, success: true, at: ENDED.getTime() / 1000 })) },
    players: levels.map((level, i) => ({ character: `Player ${"ABCDE"[i]}`, realm: "Forever", className: "Mage", role: "DPS", level, minLevel: level, presentSec: durationSec })), ...over } as unknown as LeaderRun;
};
/** What the page says beside the score, and the line the picture draws beside the time. */
async function both(run: LeaderRun, lang: "en" | "fr", rules = RULES) {
  const calendar: OfficialWindow[] = [{ number: 2, name: "Season 2", start: START, end: null, rules: { format: 1, frozenAt: START.toISOString(), additions: [], rules } }];
  const store = { run: async () => run, runs: async () => [run], characterRuns: async () => [], guilds: async () => [], guildRuns: async () => [], guildRoster: async () => [] } as unknown as LeaderboardStore;
  const pages = createLeaderboardPages({ store, personal: null, now: () => NOW, cacheMs: 0, calendar: async () => calendar });
  const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => NOW });
  const get = (path: string) => app.respond({ method: "GET", path, query: new URLSearchParams(lang === "fr" ? "lang=fr" : ""), headers: {} });
  const body = String((await get("/leaderboards/run/r1"))!.body);
  drawn = [];
  expect((await get("/leaderboards/run/r1/card.png"))!.status).toBe(200);
  const box = /<div class="score-box">.*?<\/div><\/div>|<div class="score-box">.*?<\/p><\/div>/s.exec(body)![0];
  return { words: /<span class="why"><b>(.*?)<\/b>/.exec(box)![1]!, points: /<span class="big[^"]*">(.*?)<\/span>/.exec(box)![1]!, tile: /(?:target|cible) (\d+:\d\d)</.exec(body)?.[1],
    note: drawn.find((text) => /^(Target|Cible|No target|Pas encore)/.test(text))!, text: drawn.join(" | ") };
}
const at = (...levels: number[]) => levels.map((offset) => LEVEL + offset);

describe("the run picture's target", () => {
  const cases: [string, number, number[], number][] = [
    // name, seconds over the run's own target, party levels, the target's factor
    ["a full-level party over the target", 91, at(0, 0, 0, 0, 0), 1],
    ["a full-level party under the target", -400, at(0, 0, 0, 0, 0), 1],
    ["a party with one player a level under", 48, at(0, 0, -1, 0, 0), 1.02],
    ["mixed levels, two under", -65, at(0, -2, -1, 0, 0), 1.04],
    ["a run right on its target", 0, at(0, 0, -1, 0, 0), 1.02]
  ];
  for (const lang of ["en", "fr"] as const) it.each(cases)(`is the page's, and the figures add up: %s (${lang})`, async (_name, over, levels, factor) => {
    const target = Math.round(TARGET * factor), run = makeRun(target + over, levels);
    const { words, note, tile, points, text } = await both(run, lang);
    expect(note.startsWith(`${lang === "fr" ? "Cible" : "Target"} ${clock(target)} · `)).toBe(true);
    expect(tile).toBe(clock(target));
    const gap = /(\d+:\d\d) (?:slower|faster|plus lent|plus vite)$/.exec(note)?.[1];
    expect(gap ? seconds(gap) : 0).toBe(Math.abs(run.durationSec - target));
    expect(/^(\d+:\d\d) /.exec(words)?.[1]).toBe(gap);
    expect(/faster|plus vite/.test(note)).toBe(/faster|plus vite/.test(words));
    expect(text).toContain(`${points} (200 =`);
    expect(text).toContain(clock(run.durationSec));
    expect(text).not.toContain("…");
  }, 20_000);

  it("follows a party above the dungeon's levels too: a shorter target", async () => {
    const band = RULES.levelBands["36"]!, target = Math.round(RULES.targets["36"]! * 0.94);
    const levels = [band.max + 3, band.max, band.max, band.max, band.max];
    const { words, note } = await both(makeRun(target - 75, levels, [], { instanceId: 36, dungeonName: "The Deadmines", routeKey: "36", bracket: null,
      evidence: { ...makeRun(target - 75, levels, []).evidence!, encounters: [{ name: "Edwin VanCleef", success: true }] } } as Partial<LeaderRun>), "en", rulesWith(null));
    expect(note).toBe(`Target ${clock(target)} · 1:15 faster`);
    expect(words).toBe("1:15 faster than the target");
  }, 20_000);

  it.each(["en", "fr"] as const)("names the time a run with skipped bosses counts as, so the figures still add up (%s)", async (lang) => {
    const { words, note, text } = await both(makeRun(TARGET - 300, at(0, 0, 0, 0, 0), BOSSES.slice(2)), lang);
    // The real clear time stays the card's big number; the counted one comes beside it, with its reason.
    expect(text).toContain(clock(TARGET - 300));
    expect(text).not.toContain("…");
    const [target, counted, gap] = [...note.matchAll(/\d+:\d\d/g)].map((match) => seconds(match[0])) as [number, number, number];
    expect(target).toBe(TARGET);
    expect(counted).toBeGreaterThan(TARGET - 300);
    const added = clock(counted - (TARGET - 300));
    expect(text).toContain(lang === "fr" ? `Boss 4/6 (2 sautés, +${added})` : `Bosses 4/6 (2 skipped, +${added})`);
    expect(gap).toBe(Math.abs(counted - target));
    expect(words.startsWith(`${clock(gap)} `)).toBe(true);
  }, 20_000);

  it("follows a season that matches the target to the bosses killed", async () => {
    const run = makeRun(TARGET - 300, at(0, 0, -1, 0, 0), BOSSES.slice(1));
    const { words, note, text } = await both(run, "en", rulesWith({ version: 3, share: 0.5, more: 0.75 }));
    // Nothing is added to the time there, so nothing says so.
    expect(text).toMatch(/Bosses 5\/6(?! \()/);
    const [target, gap] = [...note.matchAll(/\d+:\d\d/g)].map((match) => seconds(match[0])) as [number, number];
    expect(target).toBeLessThan(Math.round(TARGET * 1.02));
    expect(gap).toBe(Math.abs(run.durationSec - target));
    expect(words.startsWith(`${clock(gap)} `)).toBe(true);
  }, 20_000);

  it.each([["en", "No target for this route yet"], ["fr", "Pas encore de cible pour ce parcours"]] as const)("says so when the run has no target (%s)", async (lang, expected) => {
    const { note, points, tile } = await both(makeRun(1500, at(0, 0, 0, 0, 0), BOSSES, { instanceId: 999001, dungeonName: "Some New Dungeon", routeKey: null } as Partial<LeaderRun>), lang);
    expect([note, points, tile]).toEqual([expected, "–", undefined]);
  }, 20_000);

  it("words: the real Stratholme run, and a gap of nothing", () => {
    const en = (text: string) => text;
    expect(paceNote(en, { targetSec: 2203, countedSec: 2251 }, 2251)).toBe("Target 36:43 · 0:48 slower");
    expect(paceWords(en, { targetSec: 2203, countedSec: 2251 })).toBe("0:48 slower than the target");
    expect(paceNote(en, { targetSec: 2203, countedSec: 2203 }, 2203)).toBe("Target 36:43 · right on it");
    // The real Main Gate run of 29 December 2026 without Malor: cleared in 26:19, counted as 42:59 by its page.
    expect(paceNote(en, { targetSec: 3000, countedSec: 2579 }, 1579)).toBe("Target 50:00 · counts as 42:59 · 7:01 faster");
  });
});
