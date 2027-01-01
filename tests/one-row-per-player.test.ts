import { describe, expect, it } from "vitest";
import { ONE_ROW_APPROVED, validBracketedRules } from "../src/services/dungeon-november-rules.js";
import { season2Proposal } from "../src/services/dungeon-season2.js";
import { isCharacter, ONE_REALM, oneRowFrom, realmSpellings, saysNoRealm } from "../src/services/one-row.js";
import { joinImpact, joinImpactLines } from "../src/services/one-row-impact.js";
import { publicAddonBoard } from "../src/services/public-addon-board.js";
import { publicCardScore } from "../src/services/card-public-scores.js";
import { freezeSeasonRules, officialWindows, type OfficialRow } from "../src/services/official-seasons.js";
import { createLeaderboardPages, prismaLeaderboardStore, rankCharacters, type LeaderboardStore, type LeaderPlayer, type LeaderRun } from "../src/services/public-leaderboard.js";
import { normalizeLeaderRuns } from "../src/services/public-run-merge.js";
import { createWebApp, type WebResponse } from "../src/services/web-app.js";
import { addedRules, characterScores, publicRules, snapshotRules, type PublicPeriod } from "../src/services/public-score.js";
import { memoryWebStore } from "./helpers/memory-web-store.js";

// ROADMAP WS18 (Kevin, 1 January 2027: "Yes, all six"): from Season 3 on, a player stored as "Forever" and as "WoW Forever" is one row.
// Season 2 stays exactly as it is.

const SEASON2 = new Date("2026-12-09T23:00:00Z"), SEASON3 = new Date("2027-01-27T23:00:00Z"), HOUR = 3_600_000;
const rules = publicRules();
const player = (character: string, realm: string, extra: Partial<LeaderPlayer> = {}): LeaderPlayer =>
  ({ character, realm, className: "Priest", role: "HEALER", level: 18, minLevel: 18, presentSec: 2400, ...extra });
const crew = (runId: string) => ["One", "Two", "Three", "Four"].map((n) => player(`${n} ${runId}`, ONE_REALM, { className: "Mage", role: "DAMAGER" }));
function run(runId: string, hours: number, who: LeaderPlayer[], instanceId: number, durationSec: number, season = SEASON3): LeaderRun {
  const endedAt = new Date(season.getTime() + hours * HOUR);
  return { runId, instanceId, routeKey: String(instanceId), difficultyId: 0, dungeonName: instanceId === 389 ? "Ragefire Chasm" : "Wailing Caverns", durationSec,
    endedAt, confirmations: 1, deaths: null, bracket: "15-29", season: "s", players: [...who, ...crew(runId)],
    evidence: { startedAt: new Date(endedAt.getTime() - durationSec * 1000), completedBy: "final boss", encounters: [] } };
}
// One player, two clients: Ragefire Chasm under one spelling, Wailing Caverns and a slower Ragefire Chasm under the other.
const runs = (season: Date) => [run("a", 5, [player("Oni Hime", "Forever")], 389, 1200, season), run("b", 10, [player("Oni Hime", "WoW Forever")], 43, 2400, season),
  run("c", 15, [player("Oni Hime", "WoW Forever")], 389, 1500, season)];
const oni = (list: LeaderRun[]) => characterScores(list, rules).filter((row) => row.player.character === "Oni Hime");

describe("which realms say nothing", () => {
  it("joins the spellings of a realm that says nothing and no other", () => {
    for (const realm of ["", "Forever", "WoW Forever", "wow forever", "Classic Beta PvP", "CAMWOW"]) expect(saysNoRealm(realm), realm).toBe(true);
    for (const realm of ["CAMWOW US2 Realm 4 PvP", "CAMWOWEU1 Realm 2 RP", "Whitemane", "Twink"]) expect(saysNoRealm(realm), realm).toBe(false);
    expect(realmSpellings("Forever")).toEqual(["Forever", "WoW Forever", ""]);
    expect(realmSpellings("Whitemane")).toEqual(["Whitemane"]);
    expect(realmSpellings(null)).toEqual([null]);
  });
});

describe("one row per player from Season 3 on", () => {
  it("adds up the best run of each dungeon from both rows, once", () => {
    const today = oni(normalizeLeaderRuns(runs(SEASON3)));
    expect(today).toHaveLength(2);
    const joined = oni(normalizeLeaderRuns(runs(SEASON3), SEASON3));
    expect(joined).toHaveLength(1);
    expect(joined[0]!.player.realm).toBe(ONE_REALM);
    expect(joined[0]!.routes.map((r) => r.run.runId).sort()).toEqual(["a", "b"]);
    expect(joined[0]!.points).toBe(joined[0]!.routes.reduce((sum, r) => sum + r.points, 0));
    expect(joined[0]!.points).toBeGreaterThan(today[0]!.points);
    expect(rankCharacters(normalizeLeaderRuns(runs(SEASON3), SEASON3), { className: null, role: null, confirmed: false, realm: "Forever" }).some((row) => row.player.character === "Oni Hime")).toBe(true);
  });
  it("leaves every run of Season 2 as it was, to the last field", () => {
    const old = runs(SEASON2);
    expect(normalizeLeaderRuns(old, SEASON3)).toEqual(normalizeLeaderRuns(old));
    expect(oni(normalizeLeaderRuns(old, SEASON3))).toHaveLength(2);
  });
  it("keeps two people with one name apart: another class, or a realm that names its server", () => {
    const mage = [run("a", 5, [player("Oni Hime", "Forever")], 389, 1200), run("b", 10, [player("Oni Hime", "WoW Forever", { className: "Mage" })], 43, 2400)];
    expect(oni(normalizeLeaderRuns(mage, SEASON3))).toHaveLength(2);
    const europe = [run("a", 5, [player("Oni Hime", "Forever")], 389, 1200), run("b", 10, [player("Oni Hime", "CAMWOWEU1 Realm 2 PvP")], 43, 2400)];
    expect(oni(normalizeLeaderRuns(europe, SEASON3))).toHaveLength(2);
  });
  it("lists a player once in a party that holds both spellings", () => {
    const [only] = normalizeLeaderRuns([run("a", 5, [player("Oni Hime", "Forever"), player("Oni Hime", "WoW Forever")], 389, 1200)], SEASON3);
    expect(only!.players.filter((p) => p.character === "Oni Hime")).toHaveLength(1);
  });
  it("never joins a player who hid their profile", () => {
    const [only] = normalizeLeaderRuns([run("a", 5, [player("~hidden-a-0", "", { hidden: true })], 389, 1200)], SEASON3);
    expect(only!.players.find((p) => p.hidden)).toMatchObject({ realm: "" });
    expect(only!.players.find((p) => p.hidden)!.oneRow).toBeUndefined();
  });
});

describe("the season that switches it on", () => {
  const next = season2Proposal({ ...rules, evidencePolicy: "current-v1" as const }, [], SEASON3, "current-v1", undefined, undefined, true).rules;
  it("stays off until Kevin says yes, whether an officer starts the season or the calendar does", async () => {
    expect(ONE_ROW_APPROVED).toBe(false);
    const off = season2Proposal({ ...rules, evidencePolicy: "current-v1" as const }, [], SEASON3, "current-v1").rules;
    expect(off).not.toHaveProperty("onePlayer");
    const saved = async (oneRow?: boolean) => {
      const row = { id: "s3", name: "Season 3", number: 3, rules: null };
      let data: unknown;
      const tx = { officialSeason: { findFirst: async () => row, update: async (query: { data: { rules: unknown } }) => { data = query.data.rules; return row; } }, $executeRaw: async () => 1 };
      await freezeSeasonRules({ officialSeason: tx.officialSeason, $transaction: async (action: (value: typeof tx) => Promise<unknown>) => action(tx) } as never, SEASON3, undefined, oneRow);
      return (data as { rules: { onePlayer?: 1 } }).rules;
    };
    expect(await saved()).not.toHaveProperty("onePlayer");
    expect((await saved(true)).onePlayer).toBe(1);
    expect(oneRowFrom([{ start: SEASON3, rules: snapshotRules(off, SEASON3) }])).toBeNull();
  });
  it("is Season 3 by its rules, never Season 2", () => {
    expect(season2Proposal({ ...rules, evidencePolicy: "current-v1" as const }, [], SEASON2, "current-v1", undefined, undefined, true).rules).not.toHaveProperty("onePlayer");
    expect(next.onePlayer).toBe(1);
    expect(validBracketedRules(next)).toBe(true);
    const windows = [{ start: SEASON2, rules: snapshotRules(rules, SEASON2) }, { start: SEASON3, rules: snapshotRules(next, SEASON3) }];
    expect(oneRowFrom(windows)).toEqual(SEASON3);
    expect(oneRowFrom(windows.slice(0, 1))).toBeNull();
  });
  it("keeps the rule when the running season gains a route, and never adds it to one without it", () => {
    const fewer = { ...next, routes: next.routes.slice(1) };
    expect(addedRules(fewer, next)?.rules?.onePlayer).toBe(1);
    const without = { ...fewer, onePlayer: undefined };
    expect(addedRules(without as never, next)?.rules?.onePlayer).toBeUndefined();
  });
});

describe("the pages and the addon", () => {
  const stored = [...runs(SEASON2).map((r) => ({ ...r, runId: `old-${r.runId}` })), ...runs(SEASON3)];
  const row = (r: LeaderRun) => ({ ...r, id: r.runId, challenge: null, gameEdition: "forever", status: "ACCEPTED", startedAt: new Date(r.endedAt.getTime() - r.durationSec * 1000), evidenceVersion: 1, completedBy: "final boss", encounters: [], integrity: null,
    evidenceReceivedAt: null, reviewedAt: null, players: r.players.map((p) => ({ displayName: null, minLevel: null, guild: null, ...p })) });
  const next = season2Proposal({ ...rules, evidencePolicy: "current-v1" as const }, [], SEASON3, "current-v1", undefined, undefined, true).rules;
  const database = (on: boolean) => ({
    officialSeason: { findMany: async () => [{ number: 2, name: "Season 2", startsAt: SEASON2, rules: null }, { number: 3, name: "Season 3", startsAt: SEASON3, rules: on ? JSON.parse(JSON.stringify(snapshotRules(next, SEASON3))) : null }] },
    publicRun: { findMany: async (query: { where: { endedAt?: { gte?: Date; lt?: Date }; players?: { some: { realm?: { equals?: string; in?: string[] } } } } }) => {
      const asked = query.where.players?.some.realm, realms = asked ? asked.in ?? [asked.equals!] : null;
      const { gte, lt } = query.where.endedAt ?? {};
      return stored.filter((r) => (!gte || r.endedAt >= gte) && (!lt || r.endedAt < lt)).filter((r) => !realms || r.players.some((p) => p.character === "Oni Hime" && realms.some((realm) => realm.toLowerCase() === p.realm.toLowerCase()))).map(row);
    } }
  });
  it("finds every Season 3 run under either old address, and each Season 2 row's own runs only", async () => {
    const store = prismaLeaderboardStore(database(true) as never);
    const ids = async (realm: string | null) => (await store.characterRuns("Oni Hime", realm)).map((r) => r.runId).sort();
    expect(await ids("Forever")).toEqual(["a", "b", "c", "old-a"]);
    expect(await ids("WoW Forever")).toEqual(["a", "b", "c", "old-b", "old-c"]);
    const before = prismaLeaderboardStore(database(false) as never);
    expect((await before.characterRuns("Oni Hime", "Forever")).map((r) => r.runId).sort()).toEqual(["a", "old-a"]);
  });
  it("gives the addon and the run card the one row's score under either spelling", async () => {
    const store = prismaLeaderboardStore(database(true) as never);
    const now = new Date(SEASON3.getTime() + 20 * HOUR);
    const period: PublicPeriod = { id: "x3", label: "Season 3", labelFr: "Saison 3", from: SEASON3, to: null };
    const [joined] = oni(normalizeLeaderRuns(runs(SEASON3), SEASON3));
    for (const realm of ["Forever", "WoW Forever"]) {
      const me = { character: "Oni Hime", realm }, list = await store.characterRuns("Oni Hime", realm);
      expect(publicAddonBoard(list, me, [period], now)!.rows.find((r) => r.bracket === joined!.bracket)!.points).toBe(joined!.points);
      expect(publicCardScore(list, "a", me, null, [period])!.total).toBe(joined!.points);
    }
    expect(isCharacter(player("Oni Hime", "WoW Forever"), { character: "Oni Hime", realm: "Forever" })).toBe(false);
  });
  it("shows one row on the players page and the same Season 3 score under either address, and Season 2's own score under each", async () => {
    const now = () => new Date(SEASON3.getTime() + 20 * HOUR);
    const store: LeaderboardStore = { ...prismaLeaderboardStore(database(true) as never), async guilds() { return []; }, async characterWowId() { return null; }, async characterGrades() { return []; }, async globalDuelRows() { return []; } };
    const windows = officialWindows(await (database(true) as unknown as { officialSeason: { findMany(): Promise<OfficialRow[]> } }).officialSeason.findMany());
    const pages = createLeaderboardPages({ store, personal: {} as never, now, calendar: async () => windows });
    const app = createWebApp({ store: memoryWebStore().store, auth: { clientId: "1", clientSecret: "x", siteUrl: "https://x.test", sessionSecret: "s".repeat(40) }, allows: () => true, postApplication: async () => null,
      routes: [pages.route], meSections: [], now, fetch: fetch });
    const get = async (target: string) => { const url = new URL(target, "https://x.test"); return String(((await app.respond({ method: "GET", path: url.pathname, query: url.searchParams, headers: {} })) as WebResponse).body); };
    const rows = (body: string) => [...body.matchAll(/leaderboards\/character\/(Oni%20Hime[^"?]*)/g)].map((m) => decodeURIComponent(m[1]!));
    expect(new Set(rows(await get("/leaderboards/characters/?season=s3&bracket=15-29")))).toEqual(new Set(["Oni Hime-WoW Forever"]));
    expect(new Set(rows(await get("/leaderboards/characters/?season=s2&bracket=15-29")))).toEqual(new Set(["Oni Hime-Forever", "Oni Hime-WoW Forever"]));
    const [joined] = oni(normalizeLeaderRuns(runs(SEASON3), SEASON3)), before = oni(normalizeLeaderRuns(runs(SEASON2)));
    for (const row of before) {
      const body = await get(`/leaderboards/character/${encodeURIComponent(`Oni Hime-${row.player.realm}`)}`);
      expect(body).toContain(String(joined!.points));
      expect(body).toContain(String(row.points));
    }
  });
});

describe("the read-only list", () => {
  it("says who is joined and how the score and the place move", () => {
    const other = run("d", 20, [player("Xaldina Xaldin", ONE_REALM)], 389, 1000);
    const impact = joinImpact([...runs(SEASON3), other], rules, SEASON3);
    expect(impact.joined).toHaveLength(1);
    expect(impact.joined[0]).toMatchObject({ character: "Oni Hime", rank: 1 });
    expect(impact.joined[0]!.rows.map((r) => r.realm).sort()).toEqual(["Forever", "WoW Forever"]);
    expect(impact.rowsBefore - impact.rowsAfter).toBe(1);
    expect(joinImpactLines(impact).join("\n")).toContain("1 players become one row");
  });
});
