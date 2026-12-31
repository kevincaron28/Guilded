// Preview only, never merged: draws the leaderboard pages of this branch from the public numbers the live site shows today, and takes
// pictures of them and of today's live pages. Reads public pages only, stores no player data in the repository.
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { createLeaderboardPages, type LeaderRun, type LeaderPlayer, type LeaderboardStore, type PublicGuild } from "../src/services/public-leaderboard.js";
import { clearLeaderboardCaches } from "../src/services/public-leaderboard.js";
import { createWebApp, type WebRoute } from "../src/services/web-app.js";
import { memoryWebStore } from "../tests/helpers/memory-web-store.js";
import { ROUTE_BOSSES } from "../src/services/dungeon-bosses.js";
import { publicRules, rateRun, snapshotRules } from "../src/services/public-score.js";
import { season2Proposal, SCORING_V2 } from "../src/services/dungeon-season2.js";
import { BOSS_SCORING_V2 } from "../src/services/dungeon-boss-scoring.js";
import { localDungeonName } from "../src/services/dungeon-names.js";
import { levelBoardBody, type LevelRow } from "../src/services/public-levels.js";
import { buildRaidBoard, raidBoardBody, singleRaidBody, type BoardGuild, type BoardKill } from "../src/services/raid-progress.js";
import { roleBoardBody } from "../src/services/role-board-web.js";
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
for (const c of top.slice(0, 22)) { for (const row of (await text(pathOf(c))).matchAll(/<tr><td>(\d{4}-\d\d-\d\d)<\/td>([\s\S]*?)<\/tr>/g)) if (row[1]! >= "2026-12-10") for (const id of runLinks(row[2]!)) ids.add(id); await wait(150); }
for (const d of boards.dungeons) for (const run of d.fastest) ids.add(run.runId);
for (const page of ["/leaderboards/", "/leaderboards/dungeons/"]) for (const id of runLinks(await text(page))) ids.add(id);
console.log("runs to read", ids.size);
const read: { run: LeaderRun; score: number | null }[] = [];
const queue = [...ids].slice(0, 400);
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

const store: LeaderboardStore = {
  async run(id) { return runs.find((run) => run.runId === id) ?? null; },
  async runs(query) { return runs.filter((run) => (!query.from || run.endedAt >= query.from) && (!query.to || run.endedAt < query.to) && (!query.instanceId || run.instanceId === query.instanceId)); },
  async characterRuns(character) { return runs.filter((run) => run.players.some((p) => p.character.toLowerCase() === character.toLowerCase())); },
  async guilds() { return [...guildList.values()]; },
  async guildRuns(id) { const roster = new Set(rosterOf(id)); return runs.filter((run) => run.players.some((p) => roster.has(p.character.toLowerCase()))); },
  async guildRoster(id) { return rosterOf(id); },
  async guildStats() { return []; },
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
  if (path === "/leaderboards/levels/") return kit.page(200, "Race to 60", levelBoardBody({ rows: levelRows, builtAt: NOW }, ctx, { className: ctx.request.query.get("class"), guild: null }));
  if (path === "/leaderboards/raids/") return kit.page(200, "Raids", raidBoardBody(raidBoard, { ...ctx, now: NOW } as never, ctx.request.query.get("q") ?? ""));
  const raid = raidBoard.raids.find((board) => path === `/leaderboards/raids/${board.instanceId}/`);
  if (raid) return kit.page(200, "Raid", singleRaidBody(raid, { ...ctx, now: NOW } as never));
  if (path === "/leaderboards/roles/") { const role = (ctx.request.query.get("role") ?? "tank") as "tank"; return kit.page(200, "Role grades", roleBoardBody({ role: role.toUpperCase() as "TANK", since: S2, graded: 0, rows: (roles[role] as Roles["players"]).map((p) => ({ character: p.name, className: p.class, guild: p.guild, grade: p.grade, best: p.best, dungeons: p.dungeons, runs: p.runs })) }, ctx)); }
  return null;
};
clearLeaderboardCaches();
const pages = createLeaderboardPages({ store, personal: null, now: () => NOW, calendar: async () => calendar });
const app = createWebApp({ store: memoryWebStore().store, auth: { clientId: "1", clientSecret: "x", siteUrl: LIVE, sessionSecret: "s".repeat(40) }, allows: () => true, postApplication: async () => null, routes: [small, pages.route], now: () => NOW, fetch });
const root = resolve("dist/site");
const mime: Record<string, string> = { ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".ttf": "font/ttf", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
const server = createServer((request, response) => { void (async () => {
  const url = new URL(request.url!, "http://localhost:8811");
  const file = resolve(root, "." + decodeURIComponent(url.pathname));
  if (mime[extname(file)] && file.startsWith(root) && existsSync(file)) { response.writeHead(200, { "content-type": mime[extname(file)]! }); response.end(readFileSync(file)); return; }
  const path = url.pathname.replace(/^\/fr(?=\/)/, "").replace(/^\/forever(?=\/)/, "");
  if (url.pathname.startsWith("/fr/")) url.searchParams.set("lang", "fr");
  const res = await app.respond({ method: "GET", path, query: url.searchParams, headers: { host: "localhost" } });
  response.writeHead(res?.status ?? 404, { "content-type": res?.headers["content-type"] ?? "text/html; charset=utf-8" }); response.end((res as { binaryBody?: Uint8Array } | null)?.binaryBody ?? res?.body ?? "");
})().catch((error) => { console.log("page error", request.url, error); response.writeHead(500); response.end("error"); }); });
await new Promise<void>((done) => server.listen(8811, "127.0.0.1", () => done()));

// ---- the phone app (its web build), before and after, fed by this branch's own answers -----------------------------------------
const liveOnly = /^\/leaderboards\/(raids|levels|roles|summary|pvp|duels)\.json$|^\/leaderboards\/character\/[^/]+\/(sheet\.json|figure\.webp)$|^\/leaderboards\/icon\/|^\/players\/search\.json$|^\/g\//;
function appServer(dir: string, port: number) {
  const base = resolve(dir);
  return new Promise<ReturnType<typeof createServer>>((done) => { const app2 = createServer((request, response) => { void (async () => {
    const url = new URL(request.url!, `http://127.0.0.1:${port}`);
    if (url.pathname.startsWith("/webapp")) {
      const rest = url.pathname.replace(/^\/webapp\/?/, ""); let file = resolve(base, rest || "index.html"); if (!file.startsWith(base) || !existsSync(file)) file = resolve(base, "index.html");
      const types: Record<string, string> = { ...mime, ".html": "text/html; charset=utf-8", ".wasm": "application/wasm", ".json": "application/json" };
      response.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }); response.end(readFileSync(file)); return;
    }
    if (/^\/g\/[a-z0-9-]+\/guild\.json$/.test(url.pathname)) { // sample cores: the live website answers 404 here until its front door passes this address
      const core = { name: "Core One", description: null, realm: null, schedule: "Wednesday 19:00", timezone: "America/Toronto", lootMode: "EPGP", decayPercent: 0.1, minEp: 0,
        roster: [{ name: "Sample Tank", className: "WARRIOR", role: "TANK", bench: false, trial: false }, { name: "Sample Healer", className: "PRIEST", role: "HEALER", bench: false, trial: false }, { name: "Sample Mage", className: "MAGE", role: "DPS", bench: false, trial: true }], ranking: [{ name: "Sample Tank", ep: 100, gp: 50, pr: 2 }, { name: "Sample Mage", ep: 80, gp: 50, pr: 1.6 }] };
      response.writeHead(200, { "content-type": "application/json" }); response.end(JSON.stringify({ slug: "sample", name: "Sample guild", language: "en", intro: "What officers wrote about the guild.", edition: "forever", sections: ["cores", "rosters", "rankings"], recruitment: null, dungeonPage: null, cores: [core], dungeons: null, recap: null, armory: null })); return; }
    if (liveOnly.test(url.pathname)) { const res = await fetch(LIVE + url.pathname + url.search, { headers: { "user-agent": "Mozilla/5.0 (preview build check)" } }); response.writeHead(res.status, { "content-type": res.headers.get("content-type") ?? "text/plain" }); response.end(Buffer.from(await res.arrayBuffer())); return; }
    const file = resolve(root, "." + decodeURIComponent(url.pathname));
    if (mime[extname(file)] && file.startsWith(root) && existsSync(file)) { response.writeHead(200, { "content-type": mime[extname(file)]! }); response.end(readFileSync(file)); return; }
    const res = await app.respond({ method: "GET", path: url.pathname, query: url.searchParams, headers: { host: "localhost" } });
    response.writeHead(res?.status ?? 404, { "content-type": res?.headers["content-type"] ?? "text/plain" }); response.end(res?.body ?? "");
  })().catch((error) => { console.log("app server", request.url, String(error)); response.writeHead(500); response.end("error"); }); }); app2.listen(port, "127.0.0.1", () => done(app2)); });
}
if (process.env.APP_PREVIEW) {
  const servers = [await appServer("webapp-new", 8821), await appServer("webapp-old", 8822)];
  const first = top[0]!.name; const browser2 = await chromium.launch(); const seen: Record<string, unknown>[] = [];
  const words = { en: { skip: "Skip", dungeons: "Dungeons", players: "Players", guilds: "Guilds", raids: "Raids", pvp: "PvP", duels: "Duels", race: "Race to 60", roles: "Role grades (beta)", how: "How scores work", filters: "Filters", role: "Role", gear: "Gear, talents and stats", follow: "Find and follow", back: "Back" },
    fr: { skip: "Passer", dungeons: "Donjons", players: "Joueurs", guilds: "Guildes", raids: "Raids", pvp: "PvP", duels: "Duels", race: "Course au 60", roles: "Notes par rôle (bêta)", how: "Comment les scores sont calculés", filters: "Filtres", role: "Rôle", gear: "Équipement, talents et statistiques", follow: "Trouver et suivre", back: "Retour" } } as const;
  const jobs: Promise<void>[] = [];
  for (const tag of ["new", "old"] as const) for (const lang of tag === "new" ? ["en", "fr"] as const : ["en"] as const) for (const tall of [false, true]) jobs.push((async () => {
    const W = words[lang], port = tag === "new" ? 8821 : 8822;
    const context = await browser2.newContext({ viewport: { width: 390, height: tall ? 2600 : 760 }, deviceScaleFactor: tall ? 1 : 2, locale: lang === "fr" ? "fr-CA" : "en-CA", timezoneId: "America/Toronto" });
    await context.addInitScript("globalThis.__name = (f) => f"); await context.addInitScript(`localStorage.setItem("guilded.mobile.intro.v1","1")`);
    const page = await context.newPage(); const errors: string[] = []; page.on("pageerror", (e) => errors.push(String(e).slice(0, 300))); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
    const shot = async (name: string) => {
      await page.waitForTimeout(1200);
      const facts = await page.evaluate((who) => {
        const visible = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
        const all = [...document.querySelectorAll("*")].filter(visible);
        const row = [...document.querySelectorAll("[aria-label]")].filter(visible).find((el) => (el.getAttribute("aria-label") ?? "").includes(who));
        return { wide: all.filter((el) => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 4).map((el) => (el.textContent ?? "").slice(0, 60)), cut: all.filter((el) => el.children.length === 0 && (el as HTMLElement).scrollWidth > (el as HTMLElement).clientWidth + 1 && (el.textContent ?? "").trim()).slice(0, 6).map((el) => (el.textContent ?? "").slice(0, 60)), firstRow: row ? Math.round(row.getBoundingClientRect().top) : null };
      }, first).catch((e) => ({ failed: String(e).slice(0, 200) }));
      seen.push({ tag, lang, tall, name, errors: errors.splice(0), ...facts });
      await page.screenshot({ path: `${OUT}/app-${tag}-${name}-${lang}${tall ? "-long" : ""}.jpg`, type: "jpeg", quality: tall ? 60 : 75 });
    };
    const step = async (name: string, act: () => Promise<unknown>) => { try { await act(); await shot(name); } catch (error) { seen.push({ tag, lang, tall, name, failed: String(error).slice(0, 300), errors: errors.splice(0) }); await page.screenshot({ path: `${OUT}/app-${tag}-${name}-${lang}-failed.jpg`, type: "jpeg", quality: 50 }).catch(() => {}); } };
    const press = (label: string | RegExp, nth = 0) => page.getByLabel(label).filter({ visible: true }).nth(nth).click({ timeout: 8000 });
    const words2 = (label: string) => page.getByText(label, { exact: true }).filter({ visible: true }).first().click({ timeout: 8000 });
    const tab = (label: string) => page.getByRole("tab", { name: label }).filter({ visible: true }).first().click({ timeout: 8000 });
    await step("open", async () => { await page.goto(`http://127.0.0.1:${port}/webapp/`, { waitUntil: "load", timeout: 60000 }); await page.waitForTimeout(3000); });
    await step("stats", async () => { await words2("Stats"); await page.waitForTimeout(2500); });
    if (tag === "old") {
      await step("board", async () => { await page.getByText("60", { exact: true }).filter({ visible: true }).first().click({ timeout: 8000 }); await page.getByText("TOP CHARACTERS").filter({ visible: true }).first().scrollIntoViewIfNeeded(); }); await step("player", () => press(new RegExp(first)));
      await step("duels", async () => { await press("Back"); await tab("Duels"); }); await step("raids", () => tab("Raids")); await step("pvp", () => tab("PvP")); await step("players", () => tab("Players"));
    } else {
      await step("menu", () => tab(lang === "fr" ? "Plus ▾" : "More ▾"));
      await step("dungeons", () => tab(W.dungeons)); await step("dungeon", () => press(/^Scholomance/)); await step("run", () => press(/^\d+:\d\d/)); await step("scoring", () => words2(W.how));
      await step("wings", async () => { await tab(W.dungeons).catch(() => {}); await press(W.back); await press(/^Scholomance/).catch(() => {}); await press(W.dungeons, 1).catch(() => {}); await press(/^Stratholme/); });
      await step("wing-pick", () => press(lang === "fr" ? /Main Gate|Porte|Toutes/ : /Wing|Gate|All wings/));
      await step("players", () => tab(W.players)); await step("filters", () => press(W.filters)); await step("role", () => press(W.role));
      await step("search", () => words2("☆ " + W.follow)); await step("player", async () => { await press(W.players).catch(() => {}); await press(new RegExp(first)); }); await step("gear", async () => { await words2(W.gear); await page.waitForTimeout(2500); });
      await step("guilds", async () => { await press(W.back); await tab(W.guilds); }); await step("guild", async () => { await press(/bec Gold/); await page.waitForTimeout(1200); }); await press(W.back).catch(() => {});
      for (const key of ["raids", "pvp", "duels", "race", "roles"] as const) await step(key, async () => { await page.getByRole("tab").filter({ visible: true }).nth(4).click({ timeout: 8000 }); await words2(W[key]); await page.waitForTimeout(1200); });
    }
    await context.close();
  })());
  await Promise.all(jobs);
  writeFileSync(`${OUT}/app-report.json`, JSON.stringify(seen, null, 1)); await browser2.close(); for (const s2 of servers) s2.close(); process.exit(0);
}

const hero = pathOf(top[0]!), heroHere = `/leaderboards/character/${encodeURIComponent(top[0]!.name)}`;
const skipped = read.filter((row) => row.run.endedAt >= S2 && row.score).find((row) => { const all = ROUTE_BOSSES.find((r) => r.key === row.run.routeKey)!.bosses.filter((b) => !b.optional).length; return ((row.run.evidence as unknown as { encounters: unknown[] }).encounters.length) < all && row.run.players.every((p) => (p.level ?? 0) === 60); })?.run.runId;
const full = read.filter((row) => row.run.endedAt >= S2 && row.score && row.score > 250 && row.score < 390 && row.run.instanceId === 289).sort((a, b) => b.score! - a.score!)[0]?.run.runId ?? runs[0]!.runId;
const guild = [...guildList.values()].find((g) => /bec gold/i.test(g.name) && g.slug) ?? [...guildList.values()][0]!;
const list: [string, string][] = [["overview", "/leaderboards/"], ["dungeons", "/leaderboards/dungeons/"], ["dungeon", "/leaderboards/dungeons/?dungeon=289"], ["wings", "/leaderboards/dungeons/?dungeon=329"], ["wing", "/leaderboards/dungeons/?dungeon=329&wing=service"], ["dungeon-tanks", "/leaderboards/dungeons/?dungeon=289&role=TANK"],
  ["players", "/leaderboards/characters/"], ["player", hero], ["guilds", "/leaderboards/guilds/"], ["guild", `/leaderboards/guild/${guild.slug ?? guild.id}`], ["run", `/leaderboards/run/${full}`], ...(skipped ? [["run-skipped", `/leaderboards/run/${skipped}`] as [string, string]] : []), ["scoring", "/leaderboards/scoring/"],
  ["pvp", "/leaderboards/pvp/"], ["duels", "/leaderboards/duels/"], ["raids", "/leaderboards/raids/"], ["raid", `/leaderboards/raids/${raidBoard.raids[0]?.instanceId ?? 3052}/`], ["levels", "/leaderboards/levels/"], ["roles", "/leaderboards/roles/?role=tank"], ["roles-dps", "/leaderboards/roles/?role=dps"], ["roles-healer", "/leaderboards/roles/?role=healer"]].filter(([n]) => n.startsWith("roles-")) as [string, string][];
const browser = await chromium.launch();
const checks: Record<string, unknown>[] = [];
async function shoot(base: string, tag: string, langs: ("en" | "fr")[]) {
  for (const width of [390, 1280]) for (const lang of langs) {
    const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: width === 390 ? 2 : 1, locale: lang }); await context.addInitScript("globalThis.__name = (f) => f");
    await Promise.all([0, 1, 2].map(async (lane) => { const page = await context.newPage(); const errors: string[] = []; page.on("pageerror", (error) => errors.push(String(error)));
      for (const [index, [name, live]] of list.entries()) { if (index % 3 !== lane) continue; const path = name === "player" && tag === "new" ? heroHere : live;
        const url = `${base}${path}${path.includes("?") ? "&" : "?"}lang=${lang}`;
        try {
          const res = await page.goto(url, { waitUntil: "load", timeout: 45_000 }); await page.waitForTimeout(500);
          const facts = await page.evaluate(() => { const rect = (q: string) => { const el = document.querySelector(q); return el ? Math.round(el.getBoundingClientRect().top + scrollY) : null; };
            const tabs = document.querySelector(".hub-tabs"); const wide = [...document.querySelectorAll("main *")].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > innerWidth + 1 && !el.closest(".table-wrap,.hub-tabs,svg,.pick-menu,.pick-panel,.tab-menu"); }).slice(0, 4).map((el) => `${el.tagName}.${el.className}`);
            const scrollers = [...document.querySelectorAll(".table-wrap")].filter((el) => el.scrollWidth > el.clientWidth + 1).length;
            return { overflow: document.documentElement.scrollWidth - innerWidth, tabsOver: tabs ? tabs.scrollWidth - tabs.clientWidth : null, firstRow: rect("main tbody tr"), scoreTop: rect("main .score"), height: document.documentElement.scrollHeight, wide, scrollers }; });
          checks.push({ tag, name, lang, width, status: res?.status(), errors: errors.splice(0), ...facts });
          await page.screenshot({ path: `${OUT}/${tag}-${name}-${lang}-${width}.jpg`, type: "jpeg", quality: 72 });
          await page.screenshot({ path: `${OUT}/${tag}-${name}-${lang}-${width}-long.jpg`, type: "jpeg", quality: 55, fullPage: true, clip: { x: 0, y: 0, width, height: Math.min(facts.height, width === 390 ? 3400 : 2600) } });
        } catch (error) { checks.push({ tag, name, lang, width, failed: String(error).slice(0, 200) }); }
      } await page.close(); }));
    await context.close();
  }
}
await shoot("http://127.0.0.1:8811", "new", ["en", "fr"]);
await shoot(LIVE, "live", ["en"]);
// The menus open, as on a phone.
for (const lang of ["en", "fr"]) for (const [name, path, open] of [["menu", "/leaderboards/raids/", ".hub-tabs summary"], ["picker", "/leaderboards/characters/", ".board-bar .pick summary"], ["filters", "/leaderboards/dungeons/", ".board-bar .pick:last-of-type summary"], ["gear", heroHere, ".pfold summary"]] as const) for (const width of [390, 1280]) {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: width === 390 ? 2 : 1 }); await context.addInitScript("globalThis.__name = (f) => f"); const page = await context.newPage();
  await page.goto(`http://127.0.0.1:8811${path}?lang=${lang}`); const button = page.locator(open).first(); if (await button.count()) { await button.click(); await page.waitForTimeout(200); }
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  checks.push({ tag: "open", name, lang, width, overflow: over }); await page.screenshot({ path: `${OUT}/open-${name}-${lang}-${width}.jpg`, type: "jpeg", quality: 75 }); await context.close();
}
report["pages"] = list; report["checks"] = checks;
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
await browser.close(); server.close(); process.exit(0);
// round 3
// app round 2
