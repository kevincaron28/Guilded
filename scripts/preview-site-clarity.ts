// Preview only, never merged: draws the leaderboard pages of this branch from the public numbers the live site shows today, and takes
// pictures of them and of today's live pages. Reads public pages only, stores no player data in the repository.
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createLeaderboardPages, withLostLetters, type LeaderRun, type LeaderPlayer, type LeaderboardStore, type PublicGuild } from "../src/services/public-leaderboard.js";
import { clearLeaderboardCaches } from "../src/services/public-leaderboard.js";
import { createWebApp, type WebRoute } from "../src/services/web-app.js";
import { memoryWebStore } from "../tests/helpers/memory-web-store.js";
import { ROUTE_BOSSES } from "../src/services/dungeon-bosses.js";
import { publicRules, rateRun, snapshotRules } from "../src/services/public-score.js";
import { season2Proposal, SCORING_V2 } from "../src/services/dungeon-season2.js";
import { BOSS_SCORING_V2 } from "../src/services/dungeon-boss-scoring.js";
import { localDungeonName } from "../src/services/dungeon-names.js";
import { levelBoardBody, withShownNames, type LevelRow } from "../src/services/public-levels.js";
import { buildRaidBoard, raidBoardBody, singleRaidBody, type BoardGuild, type BoardKill } from "../src/services/raid-progress.js";
import { lostLetterBook } from "../src/services/lost-letters.js";
import type { GuildPageView } from "../src/services/guild-page.js";
import { roleBoardBody, withShownNames as shownGrades } from "../src/services/role-board-web.js";
import { setSeasonCalendar } from "../src/services/season-calendar.js";
import type { OfficialWindow } from "../src/services/official-seasons.js";

const LIVE = "https://guildedwow.com";
const OUT = "preview-out";
mkdirSync(OUT, { recursive: true });
const NOW = new Date();
const S2 = new Date("2026-12-09T23:00:00Z");
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
async function text(path: string): Promise<string> {
  for (let i = 0; i < 3; i++) {
    const res = await fetch(LIVE + path, { headers: { "user-agent": "Mozilla/5.0 (preview build check)" }, redirect: "follow" }).catch(() => null);
    if (res?.ok) return res.text();
    if (res && res.status < 500) { console.log("live", res.status, path); return ""; }
    await wait(1500);
  }
  console.log("live failed", path); return "";
}
const json = async <T>(path: string): Promise<T | null> => { const body = await text(path); try { return JSON.parse(body) as T; } catch { console.log("no json", path, body.slice(0, 80)); return null; } };
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
const seconds = (clock: string) => clock.split(":").reduce((sum, part) => sum * 60 + Number(part), 0);

const byName = new Map(ROUTE_BOSSES.map((route) => [localDungeonName({ instanceId: route.instanceId, routeKey: route.key, dungeonName: route.name } as never, "en"), route]));
const targets = new Map<string, number>();
function readRun(id: string, html: string): { run: LeaderRun; score: number | null } | null {
  const name = plain(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? "");
  const route = byName.get(name);
  const tile = (key: string) => plain(new RegExp(`<div class="k">${key}</div><div class="v">([\\s\\S]*?)</div>`).exec(html)?.[1] ?? "");
  const clock = tile("Time");
  if (!route || !/^\d+(:\d\d)+$/.test(clock)) { console.log("skip run", name, clock); return null; }
  const goal = /target (\d+(?::\d\d)+)/.exec(html)?.[1]; if (goal) targets.set(route.key, seconds(goal));
  const durationSec = seconds(clock);
  const iso = /"datePublished":"([^"]+)"/.exec(html)?.[1];
  const day = /(\d{4}-\d\d-\d\d) UTC/.exec(html)?.[1];
  const endedAt = new Date(iso ?? `${day}T12:00:00Z`);
  const party = /<h2>Party[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/.exec(html)?.[1] ?? "";
  const players = [...party.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((row) => {
    const cells = [...row[1]!.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((cell) => cell[1]!);
    const named = /<(?:a|span) class="char[^>]*>([\s\S]*?)<\/(?:a|span)>/.exec(cells[0]!);
    const realm = /<span class="tag">([\s\S]*?)<\/span>/.exec(cells[0]!)?.[1];
    const role = plain(cells[2] ?? "").toUpperCase();
    const level = Number(plain(cells[3] ?? "")) || 60;
    return { character: plain(named?.[1] ?? cells[0]!), realm: realm ? plain(realm) : "", className: plain(cells[1] ?? "") || null, role: role || null, level, minLevel: level, presentSec: durationSec,
      ...(/<a class="char/.test(cells[0]!) && !/^unknown$/i.test(plain(named?.[1] ?? cells[0]!)) ? {} : { hidden: true }) } as unknown as LeaderPlayer;
  });
  const killed = Number(tile("Bosses").split("/")[0]) || 0;
  const needed = route.bosses.filter((boss) => !boss.optional), last = needed.filter((boss) => boss.final), rest = needed.filter((boss) => !boss.final);
  const kills = killed ? [...rest.slice(0, Math.max(0, killed - last.length)), ...last] : needed;
  const deaths = tile("Deaths");
  return { score: Number(tile("Score")) || null, run: {
    runId: id, instanceId: route.instanceId, routeKey: route.key, difficultyId: 0, dungeonName: name, durationSec, endedAt, confirmations: 2, deaths: /^\d+$/.test(deaths) ? Number(deaths) : null,
    bracket: null, season: "S2", players, evidence: { startedAt: new Date(endedAt.getTime() - durationSec * 1000), completedBy: "final boss", encounters: kills.map((boss) => ({ id: boss.ids[0], name: boss.name, success: true, at: Math.round(endedAt.getTime() / 1000) })) }
  } as unknown as LeaderRun };
}
const runLinks = (html: string) => [...html.matchAll(/\/leaderboards\/run\/([A-Za-z0-9_-]+)/g)].map((match) => match[1]!);

interface Boards { dungeons: { fastest: { runId: string }[] }[]; brackets: { key: string; characters: { name: string; realm: string | null; guild: string | null }[]; guilds: { id: string; name: string; slug: string | null }[] }[] }
const boards = (await json<Boards>("/leaderboards/boards.json?dungeons=1&limit=50"))!;
const top = boards.brackets.find((bracket) => bracket.key === "60")!.characters;
const pathOf = (c: { name: string; realm: string | null }) => `/leaderboards/character/${encodeURIComponent(c.realm ? `${c.name}-${c.realm}` : c.name)}`;
const ids = new Set<string>();
for (const c of top.slice(0, 8)) { for (const row of (await text(pathOf(c))).matchAll(/<tr><td>(\d{4}-\d\d-\d\d)<\/td>([\s\S]*?)<\/tr>/g)) if (row[1]! >= "2026-12-10") for (const id of runLinks(row[2]!)) ids.add(id); await wait(150); }
for (const d of boards.dungeons) for (const run of d.fastest) ids.add(run.runId);
for (const page of ["/leaderboards/", "/leaderboards/dungeons/"]) for (const id of runLinks(await text(page))) ids.add(id);
console.log("runs to read", ids.size);
const read: { run: LeaderRun; score: number | null }[] = [];
const queue = [...ids].slice(0, 150);
await Promise.all([0, 1, 2].map(async () => { for (let id = queue.shift(); id; id = queue.shift()) { const got = readRun(id, await text(`/leaderboards/run/${id}`)); if (got) read.push(got); await wait(120); } }));
// A Season 2 run the live page gives no score (still held or refused) is left out, as the live rankings do.
const runs = read.filter((row) => row.run.endedAt < S2 || row.score !== null).map((row) => row.run).sort((a, b) => b.endedAt.getTime() - a.endedAt.getTime());

const season2 = season2Proposal({ ...publicRules(), evidencePolicy: "current-v1" }, [], S2, "current-v1", SCORING_V2, BOSS_SCORING_V2).rules;
(season2 as { curve?: unknown }).curve = { version: 1, exponent: 0.75 };
for (const route of season2.routes) { const live = targets.get(route.dungeonKey); if (live) route.targetSec = live; }
const calendar: OfficialWindow[] = [{ number: 1, name: "Season 1", start: new Date("2026-11-04T23:00:00Z"), end: S2 }, { number: 2, name: "Season 2", start: S2, end: null, rules: snapshotRules(season2, S2) }];
// The scores this branch works out from what the live run pages say, against the scores those pages print.
const compared = read.filter((row) => row.run.endedAt >= S2 && row.score !== null).map((row) => ({ live: row.score!, here: rateRun(row.run, season2).score?.points ?? null, name: row.run.dungeonName, id: row.run.runId }));
const same = compared.filter((row) => row.here !== null && Math.abs(row.here - row.live) <= 1);
const report: Record<string, unknown> = { at: NOW.toISOString(), runsRead: read.length, season2Scored: compared.length, sameScore: same.length, different: compared.filter((row) => !same.includes(row)).slice(0, 40).map(({ live, here, name }) => ({ live, here, name })) };
console.log(JSON.stringify(report, null, 1));

const people = boards.brackets.flatMap((bracket) => bracket.characters);
const guildList = new Map<string, PublicGuild>(boards.brackets.flatMap((bracket) => bracket.guilds).map((guild) => [guild.name, { id: guild.id, name: guild.name, slug: guild.slug, indexable: true } as PublicGuild]));
const rosterOf = (id: string) => people.filter((p) => p.guild && guildList.get(p.guild)?.id === id).map((p) => p.name.toLowerCase());
interface Duels { players: { name: string; realm: string; className: string | null; level: number | null; guild: string | null }[]; recent: { at: string; winner: string; winnerRealm: string; loser: string; loserRealm: string; fled: boolean }[] }
const duels = await json<Duels>("/leaderboards/duels.json");
interface Pvp { week: number; world: { players: { name: string; realm: string; className: string | null; level: number | null; guild: string | null; kills: number; deaths: number; defends: number; helped: number }[] }; battlegrounds: { players: { name: string; realm: string; className: string | null; level: number | null; guild: string | null; wins: number; losses: number; draws: number }[] } }
const pvp = await json<Pvp>("/leaderboards/pvp.json");
const guildId = (name: string | null) => name ? guildList.get(name)?.id ?? name : "none";
for (const p of [...(pvp?.world.players ?? []), ...(pvp?.battlegrounds.players ?? [])]) if (p.guild && !guildList.has(p.guild)) guildList.set(p.guild, { id: p.guild, name: p.guild, slug: p.guild.toLowerCase().replace(/[^a-z0-9]+/g, "-"), indexable: true } as PublicGuild);
const pvpWho = (p: { name: string; realm: string; className: string | null; level: number | null; guild: string | null }) => ({ key: `${p.name}-${p.realm}`.toLowerCase(), name: p.name, short: p.name.split(" ")[0]!, realm: p.realm, className: p.className, level: p.level, guildId: guildId(p.guild) });

const book = lostLetterBook(["N\u00f8 \u00d0\u00f8ubt"]);
const shownRuns = withLostLetters(runs, book);
const qg = [...guildList.values()].find((g) => /bec gold/i.test(g.name))!;
qg.slug = "quebec-gold"; (qg as { publicSlug?: string }).publicSlug = "quebec-gold";
// What the guild's officers published, as its public page shows it today (31 December 2026).
const officers: GuildPageView = { slug: "quebec-gold", name: "Quebec Gold", language: "fr", indexable: true, edition: "forever", sections: ["cores", "loot", "rosters", "recruitment"],
  intro: "Communaut\u00e9 francophone sur WoW Forever, c\u00f4t\u00e9 Horde, royaume PvP. On joue en fran\u00e7ais, \u00e0 l'heure de Montr\u00e9al, avec deux cores de raid : Les Pulliticiens et Les Aggros Anonyme.",
  cores: [{ name: "Pull Before Ready", description: "Progression", realm: null, schedule: "mercredi 19h00", schedules: { en: "Wednesday 19:00", fr: "mercredi 19h00" }, timezone: "America/Toronto", lootMode: "MS_OS_PLUS1", decayPercent: 0.1, minEp: 0,
    roster: [["Farf Onsenfou", "Druid", "TANK"], ["Hulke Hogan", "Druid", "TANK"], ["Lebowski Holyroller", "Paladin", "HEALER"], ["Mister Haragot", "Priest", "HEALER"], ["Daisuke Freecss", "Hunter", "DPS"], ["El Pirata", "Warlock", "DPS"], ["Nekthrax Doomfist", "Warrior", "DPS"], ["Vaquero Gordo", "Hunter", "DPS"], ["Xaldina Xaldin", "Priest", "DPS"], ["Zibish Brainles", "Warlock", "DPS"]].map(([name, className, role]) => ({ name: name!, className: className!, role: role as "TANK", bench: false, trial: false })) }],
  recruitment: { inviteUrl: "https://discord.gg/PCs8BeE8bg", text: "Quebec Gold recrute pour ses cores de raid. Pr\u00e9sentez-vous sur notre Discord avec votre classe, votre r\u00f4le pr\u00e9f\u00e9r\u00e9 et vos disponibilit\u00e9s (heure de Montr\u00e9al) : l'\u00e9quipe vous orientera vers le core qui vous convient. Confirmez votre place avec l'\u00e9quipe avant de r\u00e9server vos soir\u00e9es." },
  armory: { fetchedAt: NOW, memberCount: 531, faction: "HORDE", achievementPoints: null, linked: 0, rows: levelsFirst() },
  recap: { weekStart: "2026-12-22T14:00:00.000Z", weekEnd: "2026-12-29T14:00:00.000Z", figures: { raids: 1, previousRaids: 0, bossKills: 5, previousBossKills: 0, dungeonClears: 294, previousDungeonClears: 273, newSixties: 26, newMembers: 45, duels: 0, battlegrounds: 0, battlegroundsWon: 0 },
    raids: [{ name: "Barrow Deeps", size: 10, total: 8, killed: 5, kills: [["Chillhowl", 223], ["Khalith the Dreadspinner", 272], ["Amethrax", 279], ["Well of Sorrow", 279], ["Elder Tangleclaw", 244]].map(([boss, durationSec]) => ({ boss: boss as string, first: true, durationSec: durationSec as number })), tries: [{ boss: "Ravus and Darlissa", wipes: 7, bestPct: null }] }],
    fastest: [{ dungeon: "Alcaz Prison", durationSec: 1605, players: ["Le Borgne", "Khrossant Fenume", "Vito Doinkrolla", "Water Juggalo", "Yequals Mxplusb"] }], records: [{ kind: "clear", dungeon: "Dire Maul: North", boss: null, valueSec: 1736, previousSec: 2712 }], sixties: [] } };
function levelsFirst(): NonNullable<GuildPageView["armory"]>["rows"] { return people.filter((p) => p.guild === qg.name).slice(0, 45).map((p, i) => ({ name: p.name, level: 60, className: (p as { className?: string }).className ?? null, rank: i ? 3 : 0, rankLabel: i ? "Member" : "Guild Master", source: "addon" as const })); }
const store: LeaderboardStore = {
  async run(id) { return shownRuns.find((run) => run.runId === id) ?? null; },
  async runs(query) { return shownRuns.filter((run) => (!query.from || run.endedAt >= query.from) && (!query.to || run.endedAt < query.to) && (!query.instanceId || run.instanceId === query.instanceId)); },
  async characterRuns(character) { return shownRuns.filter((run) => run.players.some((p) => p.character.toLowerCase() === character.toLowerCase())); },
  async guilds() { return [...guildList.values()]; },
  async guildRuns(id) { const roster = new Set(rosterOf(id)); return shownRuns.filter((run) => run.players.some((p) => roster.has(p.character.toLowerCase()))); },
  async guildRoster(id) { return rosterOf(id); },
  async guildStats() { return [{ guildId: qg.id, faction: "HORDE", realm: "WoW Forever", members: 192, linked: 106, levelled: 190, at60: 34, levelSum: 5833, duels: 0 }]; },
  async guildProfile(id) { return id !== qg.id ? { intro: null, inviteUrl: null, armory: null, raids: [] } : { intro: officers.intro, inviteUrl: officers.recruitment!.inviteUrl, raids: [{ instanceName: "Barrow Deeps", bosses: 5, known: 8, rank: 2, of: 2, fullClearAt: null }],
    armory: { memberCount: 531, at60: 88, achievementPoints: null, fetchedAt: NOW, classes: [["Hunter", 77], ["Paladin", 75], ["Warrior", 69], ["Druid", 67], ["Rogue", 58], ["Mage", 51], ["Shaman", 49], ["Warlock", 43], ["Priest", 42]].map(([className, count]) => ({ className: className as string, count: count as number })) } }; },
  globalDuelRows: async () => (duels?.recent ?? []).map((d) => { const of = (name: string) => duels!.players.find((p) => p.name === name); return {
    winnerKey: `${d.winner}-${d.winnerRealm}`.toLowerCase(), loserKey: `${d.loser}-${d.loserRealm}`.toLowerCase(), winner: d.winner, loser: d.loser, winnerRealm: d.winnerRealm, loserRealm: d.loserRealm, winnerClass: of(d.winner)?.className ?? null, loserClass: of(d.loser)?.className ?? null,
    winnerLevel: of(d.winner)?.level ?? null, loserLevel: of(d.loser)?.level ?? null, winnerGuild: of(d.winner)?.guild ?? null, loserGuild: of(d.loser)?.guild ?? null, endedAt: new Date(d.at), reason: d.fled ? "retreat" : "knockout", zone: null, durationSec: 30, reporters: ["a", "b"], confirmed: true }; }) as never,
  pvp: async () => ({ weekKey: pvp?.week ?? 0, week: (pvp?.world.players ?? []).map((p) => ({ ...pvpWho(p), kills: p.kills, deaths: p.deaths, defends: p.defends, helped: p.helped })), total: [],
    games: (pvp?.battlegrounds.players ?? []).flatMap((p, n) => [...Array(p.wins).fill("win"), ...Array(p.losses).fill("loss"), ...Array(p.draws).fill("draw")].map((outcome: string, i) => ({ ...pvpWho(p), mode: "casual", bracket: "60", mapId: 489, outcome, endedAt: new Date(NOW.getTime() - 3_600_000 * (i + 1)), matchKey: `${n}-${i}` }))), calls: [] }) as never
};
interface Levels { characters: { name: string; realm: string | null; level: number; class: string | null; guild: string; guildSlug: string | null; source: LevelRow["source"]; reached60At?: string }[] }
const levels = await json<Levels>("/leaderboards/levels.json");
const levelRows: LevelRow[] = (levels?.characters ?? []).map((c) => ({ name: c.name, realm: c.realm ?? "", level: c.level, className: c.class, guild: { id: c.guildSlug ?? c.guild, name: c.guild, slug: c.guildSlug } as LevelRow["guild"], source: c.source, ...(c.reached60At ? { reachedAt: new Date(c.reached60At) } : {}) }));
interface Raids { raids: { instanceId: number; instance: string; knownBosses: number; guilds: { name: string; slug: string | null; faction: string | null; kills: { encounterId: number; boss: string; killedAt: string; durationSec: number | null }[] }[] }[] }
const raids = await json<Raids>("/leaderboards/raids.json");
const raidGuilds = new Map<string, BoardGuild>((raids?.raids ?? []).flatMap((raid) => raid.guilds).map((g) => [g.slug ?? g.name, { id: g.slug ?? g.name, name: g.name, slug: g.slug, faction: g.faction }]));
const kills: BoardKill[] = (raids?.raids ?? []).flatMap((raid) => raid.guilds.flatMap((g) => g.kills.map((kill) => ({ guildId: g.slug ?? g.name, instanceId: raid.instanceId, instanceName: raid.instance, encounterId: kill.encounterId, bossName: kill.boss, difficultyId: 3, difficultyName: null, killedAt: new Date(kill.killedAt), durationSec: kill.durationSec }))));
const raidBoard = buildRaidBoard(kills, raidGuilds, new Map((raids?.raids ?? []).map((raid) => [raid.instanceId, raid.knownBosses])));
interface Roles { players: { name: string; class: string | null; guild: string | null; grade: number; best: number; dungeons: number; runs: number }[] }
const roles = Object.fromEntries(await Promise.all((["tank", "healer", "dps"] as const).map(async (role) => [role, (await json<Roles>(`/leaderboards/roles.json?role=${role}`))?.players ?? []])));

const small: WebRoute = async (ctx, kit) => {
  const path = ctx.request.path;
  if (path === "/leaderboards/levels/") return kit.page(200, "Race to 60", levelBoardBody({ rows: withShownNames(levelRows, book), builtAt: NOW }, ctx, { className: ctx.request.query.get("class"), guild: null, q: ctx.request.query.get("q") }));
  if (path === "/leaderboards/raids/") return kit.page(200, "Raids", raidBoardBody(raidBoard, { ...ctx, now: NOW } as never, ctx.request.query.get("q") ?? ""));
  const raid = raidBoard.raids.find((board) => path === `/leaderboards/raids/${board.instanceId}/`);
  if (raid) return kit.page(200, "Raid", singleRaidBody(raid, { ...ctx, now: NOW } as never));
  if (path === "/leaderboards/roles/") { const role = (ctx.request.query.get("role") ?? "tank") as "tank"; return kit.page(200, "Role grades", roleBoardBody(shownGrades({ role: role.toUpperCase() as "TANK", since: S2, graded: 0, rows: (roles[role] as Roles["players"]).map((p) => ({ character: p.name, className: p.class, guild: p.guild, grade: p.grade, best: p.best, dungeons: p.dungeons, runs: p.runs })) } as never, book), ctx)); }
  return null;
};
clearLeaderboardCaches();
setSeasonCalendar(calendar);
const pages = createLeaderboardPages({ store, personal: null, now: () => NOW, calendar: async () => calendar, guildSections: async () => officers });
const app = createWebApp({ store: memoryWebStore().store, auth: { clientId: "1", clientSecret: "x", siteUrl: LIVE, sessionSecret: "s".repeat(40) }, allows: () => true, postApplication: async () => null, routes: [small, pages.route], now: () => NOW, fetch });
const root = resolve("dist/site");
const mime: Record<string, string> = { ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".ttf": "font/ttf", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
const server = createServer((request, response) => { void (async () => {
  const url = new URL(request.url!, "http://localhost:8811");
  const file = resolve(root, "." + decodeURIComponent(url.pathname));
  if (mime[extname(file)] && file.startsWith(root) && existsSync(file)) { response.writeHead(200, { "content-type": mime[extname(file)]! }); response.end(readFileSync(file)); return; }
  if (url.pathname.endsWith("/summary.json")) { response.writeHead(200, { "content-type": "application/json" }); response.end(await text("/leaderboards/summary.json?lang=" + (url.searchParams.get("lang") ?? "en"))); return; }
  const page = [url.pathname, url.pathname.replace(/^\/fr(?=\/)/, "")].flatMap((p) => p.endsWith("/") ? [p + "index.html"] : [p]).map((p) => resolve(root, "." + p)).find((p) => p.endsWith(".html") && existsSync(p));
  if (page) { response.writeHead(200, { "content-type": "text/html; charset=utf-8" }); response.end(readFileSync(page)); return; }
  const path = url.pathname.replace(/^\/fr(?=\/)/, "").replace(/^\/forever(?=\/)/, "");
  if (url.pathname.startsWith("/fr/")) url.searchParams.set("lang", "fr");
  const res = await app.respond({ method: "GET", path, query: url.searchParams, headers: { host: "localhost" } });
  response.writeHead(res?.status ?? 404, { "content-type": res?.headers["content-type"] ?? "text/html; charset=utf-8" }); response.end((res as { binaryBody?: Uint8Array } | null)?.binaryBody ?? res?.body ?? "");
})().catch((error) => { console.log("page error", request.url, error); response.writeHead(500); response.end("error"); }); });
await new Promise<void>((done) => server.listen(8811, "127.0.0.1", () => done()));


const cutRole = (["dps", "tank", "healer"] as const).find((role) => roles[role].some((p) => /^N\u00f8 /.test(p.name))) ?? "dps";
const cutRun = runs.find((run) => run.players.some((p) => /^N\u00f8 /.test(p.character)))?.runId;
report["cutNames"] = { role: cutRole, inRoles: Object.values(roles).flat().filter((p) => /^N\u00f8 /.test(p.name)).map((p) => p.name), run: cutRun, inRuns: [...new Set(runs.flatMap((run) => run.players.map((p) => p.character)).filter((n) => /^N\u00f8 /.test(n)))] };
// [name, address in English, address in French, what the picture is centred on (a selector or a text), live address when it differs]
type Shot = { name: string; en: string; fr: string; at?: string; live?: { en: string; fr: string } };
const list: Shot[] = [
  { name: "home", en: "/", fr: "/fr/", at: "#live" },
  { name: "about", en: "/about/", fr: "/fr/about/", at: "text=/How the site is paid for|Comment le site est/" },
  { name: "terms", en: "/terms/", fr: "/fr/terms/", at: "text=/How the site is paid for|Comment le site est/" },
  { name: "privacy", en: "/docs/PRIVACY.html", fr: "/docs/PRIVACY.html", at: "text=/^(Advertising and cookies)$/" },
  { name: "privacy-fr", en: "/docs/PRIVACY.html", fr: "/docs/PRIVACY.html", at: "text=/^(Publicit\u00e9 et t\u00e9moins)$/" },
  { name: "card", en: "/features/", fr: "/fr/features/", at: "figure:has(img[src*='discord/dungeon-run-'])" },
  { name: "guide-card", en: "/guide/dungeons/", fr: "/fr/guide/dungeons/", at: "figure:has(img[src*='discord/dungeon-run-'])" },
  { name: "hub", en: "/forever/", fr: "/fr/forever/", at: ".live-strip" },
  { name: "guild", en: "/leaderboards/guild/quebec-gold", fr: "/leaderboards/guild/quebec-gold?lang=fr" },
  { name: "guild-g", en: "/leaderboards/guild/quebec-gold", fr: "/leaderboards/guild/quebec-gold?lang=fr", live: { en: "/g/quebec-gold/", fr: "/g/quebec-gold/" } },
  { name: "guild-counts", en: "/leaderboards/guild/quebec-gold", fr: "/leaderboards/guild/quebec-gold?lang=fr", at: "text=/^(Members on Guilded|Membres sur Guilded|Members|Membres)$/" },
  { name: "guild-roster", en: "/leaderboards/guild/quebec-gold", fr: "/leaderboards/guild/quebec-gold?lang=fr", at: "h2:text-matches('^(Roster|Effectif)$')" },
  { name: "guild-raid", en: "/leaderboards/guild/quebec-gold", fr: "/leaderboards/guild/quebec-gold?lang=fr", at: "h2:text-matches('^(Raid cores and times|Cores de raid et horaires)$')" },
  { name: "duels", en: "/leaderboards/duels/", fr: "/leaderboards/duels/?lang=fr" },
  { name: "levels", en: "/leaderboards/levels/", fr: "/leaderboards/levels/?lang=fr" },
  { name: "levels-cut", en: "/leaderboards/levels/?q=N%C3%B8", fr: "/leaderboards/levels/?q=N%C3%B8&lang=fr" },
  { name: "roles", en: `/leaderboards/roles/?role=${cutRole}`, fr: `/leaderboards/roles/?role=${cutRole}&lang=fr`, at: "text=/^N\u00f8 /" },
  ...(cutRun ? [{ name: "run", en: `/leaderboards/run/${cutRun}`, fr: `/leaderboards/run/${cutRun}?lang=fr`, at: "text=/^N\u00f8 /" }] : []),
  { name: "directory", en: "/leaderboards/guilds/?sort=members", fr: "/leaderboards/guilds/?sort=members&lang=fr" }
];
const browser = await chromium.launch();
const checks: Record<string, unknown>[] = [];
async function shoot(base: string, tag: "new" | "live", langs: ("en" | "fr")[]) {
  await Promise.all([390, 1280].flatMap((width) => langs.map(async (lang) => {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: width === 390 ? 2 : 1, locale: lang === "fr" ? "fr-CA" : "en-US" });
    await context.addInitScript("globalThis.__name = (f) => f");
    const page = await context.newPage(); const errors: string[] = []; page.on("pageerror", (error) => errors.push(String(error)));
    for (const shot of list) {
      const path = tag === "live" && shot.live ? shot.live[lang] : shot[lang];
      try {
        const res = await page.goto(base + path, { waitUntil: "load", timeout: 30_000 }); await page.waitForTimeout(tag === "live" ? 900 : 500);
        const facts = await page.evaluate(() => { const wide = [...document.querySelectorAll("main *")].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !el.closest(".table-wrap,.hub-tabs,svg,.visually-hidden,.skip"); }).slice(0, 4).map((el) => el.tagName + "." + el.className);
          return { lang: document.documentElement.lang, title: document.title, overflow: document.documentElement.scrollWidth - innerWidth, height: document.documentElement.scrollHeight, wide, noindex: !!document.querySelector('meta[name=robots][content*=noindex]') }; });
        const file = `${OUT}/${tag}-${shot.name}-${lang}-${width}`;
        let top = 0, found = true;
        if (shot.at) { const spot = page.locator(shot.at + " >> visible=true").first(); found = await spot.count() > 0; if (found) { const box = await spot.boundingBox(); top = Math.max(0, (box?.y ?? 0) + await page.evaluate(() => scrollY) - 40); } }
        const height = shot.at ? (width === 390 ? 900 : 620) : (width === 390 ? 2600 : 1900);
        await page.screenshot({ path: `${file}.jpg`, type: "jpeg", quality: 78, fullPage: true, clip: { x: 0, y: top, width, height: Math.max(200, Math.min(height, facts.height - top)) } });
        if (shot.name === "guild" && tag === "new") await page.screenshot({ path: `${file}-long.jpg`, type: "jpeg", quality: 55, fullPage: true, clip: { x: 0, y: 0, width, height: Math.min(facts.height, width === 390 ? 9000 : 6500) } });
        checks.push({ tag, name: shot.name, width, asked: lang, status: res?.status(), url: page.url().replace(base, ""), found, errors: errors.splice(0), ...facts });
      } catch (error) { checks.push({ tag, name: shot.name, asked: lang, width, failed: String(error).slice(0, 300) }); }
    }
    await context.close();
  })));
}
await Promise.all([shoot("http://127.0.0.1:8811", "new", ["en", "fr"]), shoot(LIVE, "live", ["en"])]);
report["checks"] = checks;
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
await browser.close(); server.close(); process.exit(0);
