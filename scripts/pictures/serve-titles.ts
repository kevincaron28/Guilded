// Pictures only, never merged: the real leaderboard pages on sample players, in a made-up Season 3, beside the built website.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { createBracketedDungeonRules, reviseRules, routeTargetAt } from "../../src/services/dungeon-november-rules.js";
import { season2Proposal } from "../../src/services/dungeon-season2.js";
import { createLeaderboardPages, type LeaderPlayer, type LeaderRun } from "../../src/services/public-leaderboard.js";
import { publicRules, characterScores } from "../../src/services/public-score.js";
import { createWebApp } from "../../src/services/web-app.js";
import { memoryWebStore } from "../../tests/helpers/memory-web-store.js";
void createBracketedDungeonRules;
const S1 = new Date("2026-11-04T23:00:00Z"), S2 = new Date("2026-12-09T23:00:00Z"), S3 = new Date("2027-01-27T23:00:00Z"), NOW = new Date("2027-02-20T20:00:00Z");
// The Season 3 proposal of 1 January: [typical time, 400 time].
const times: Record<string, [number, number]> = { "230": [4800, 1920], "229:lower": [2700, 1650], "229:upper": [2820, 1860], "429:east": [1620, 1110], "429:west": [2400, 1590], "429:north": [2400, 1380], "289": [2700, 1350], "329:main": [2220, 1380], "329:service": [2040, 1440] };
const targets = Object.fromEntries(Object.entries(times).map(([key, [typical]]) => [key, typical]));
const proposal = season2Proposal({ ...publicRules(), evidencePolicy: "current-v1" }, [], S3, "current-v1").rules;
const open = { ...proposal } as Partial<typeof proposal> & typeof proposal; delete (open as { evidencePolicy?: unknown }).evidencePolicy;
open.topScore = { version: 1, share: 0.6, hold: 0.85, routes: Object.fromEntries(Object.entries(times).map(([key, [typical, top]]) => [key, { share: top / typical, runs: key === "230" ? 19 : 25 }])) };
const rules = reviseRules(open, { curve: { version: 1, exponent: 0.75 }, fastReview: { version: 1, share: 0.4 },
  recalibrations: Object.entries(targets).map(([dungeonKey, targetSec]) => ({ dungeonKey, targetSec, from: S3.toISOString(), runs: 20 })) });
const names: Record<string, string> = { "230": "Blackrock Depths", "229:lower": "Lower Blackrock Spire", "229:upper": "Upper Blackrock Spire", "429:east": "Dire Maul", "429:west": "Dire Maul", "429:north": "Dire Maul", "289": "Scholomance", "329:main": "Stratholme", "329:service": "Stratholme" };
const people: [string, string, string][] = [["Brannoc Ashvale", "Warrior", "TANK"], ["Lirael Dawnmere", "Priest", "HEALER"], ["Torvik Coalbeard", "Hunter", "DPS"], ["Sylvane Duskwind", "Mage", "DPS"], ["Maeve Thistledown", "Rogue", "DPS"],
  ["Gorrim Stonehand", "Paladin", "TANK"], ["Ysolde Frostmere", "Druid", "HEALER"], ["Kaelen Brightforge", "Warlock", "DPS"], ["Nessa Wildbriar", "Shaman", "HEALER"], ["Dorn Hollowpeak", "Warrior", "DPS"],
  ["Perrin Saltmarsh", "Hunter", "DPS"], ["Isaura Nightbloom", "Priest", "DPS"]];
const keys = Object.keys(targets);
let n = 0;
const runs: LeaderRun[] = [];
const player = ([character, className, role]: [string, string, string]): LeaderPlayer => ({ character, realm: "", className, role, level: 60, minLevel: 60, presentSec: 9999 });
function add(party: number[], key: string, share: number, hours: number) {
  const durationSec = Math.round(routeTargetAt(rules, key, S3)! * share) + 7;
  runs.push({ runId: `sample${++n}`, instanceId: Number(key.split(":")[0]), routeKey: key, difficultyId: rules.levelBands[key]!.difficultyId as number, dungeonName: names[key]!, durationSec, endedAt: new Date(S3.getTime() + hours * 3_600_000), confirmations: 2, deaths: n % 4, bracket: "60", season: "s", players: party.map((i) => player(people[i]!)), evidence: null });
}
keys.forEach((key, i) => add([0, 1, 2, 3, 4], key, [0.8, 0.9, 0.85, 1.02, 0.9, 0.95, 0.72, 0.83, 0.98][i]!, 20 + i * 30));
keys.slice(0, 7).forEach((key, i) => add([5, 6, 7, 3, 9], key, 0.9 + i * 0.05, 30 + i * 30));
keys.slice(3, 7).forEach((key, i) => add([5, 8, 10, 11, 9], key, 1.05 + i * 0.1, 300 + i * 20));
add([10, 11, 8, 7, 5], "289", 0.498, 500); add([10, 8, 2, 11, 5], "229:lower", 1.2, 520);
const calendar = async () => [{ number: 1, name: "Season 1", start: S1, end: S2, rules: null }, { number: 2, name: "Season 2", start: S2, end: S3, rules: null }, { number: 3, name: "Season 3", start: S3, end: null, rules: { format: 1 as const, frozenAt: S3.toISOString(), rules, additions: [] } }];
const pages = createLeaderboardPages({ personal: null, now: () => NOW, calendar, store: {
  async run(id) { return runs.find((r) => r.runId === id) ?? null; }, async runs({ from, to }) { return runs.filter((r) => (!from || r.endedAt >= from) && (!to || r.endedAt < to)); },
  async characterRuns(name) { return runs.filter((r) => r.players.some((p) => p.character.toLowerCase() === name.toLowerCase())); }, async guilds() { return []; }, async guildRuns() { return []; }, async guildRoster() { return []; },
  async titles() { return [{ season: 2, bracket: "60", playerKey: "ysolde frostmere|", title: "gatebreaker", points: 910, place: null, earnedAt: S3 }, { season: 2, bracket: "60", playerKey: "ysolde frostmere|", title: "crown", points: 910, place: 3, earnedAt: S3 }]; } } });
const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => NOW });
for (const row of characterScores(runs, rules)) console.log("SCORE", row.bracket, row.points, row.player.character);
const root = resolve("dist/site"), mime: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
createServer(async (request, response) => {
  const url = new URL(request.url!, "http://127.0.0.1:8899");
  try {
    if (url.pathname.startsWith("/leaderboards")) {
      const answer = await app.respond({ method: "GET", path: url.pathname, query: url.searchParams, headers: {} });
      response.writeHead(answer.status, answer.headers as Record<string, string>); response.end(answer.binaryBody ?? answer.body); return;
    }
    const file = resolve(root, `.${decodeURIComponent(url.pathname)}`);
    if (!file.startsWith(root + sep)) throw new Error("outside");
    const content = await readFile(file); response.writeHead(200, { "content-type": mime[extname(file)] ?? "application/octet-stream" }); response.end(content);
  } catch (error) { console.log("MISSING", url.pathname, error instanceof Error ? error.message.slice(0, 80) : ""); response.writeHead(404); response.end(); }
}).listen(8899, "127.0.0.1", () => console.log("ready"));
