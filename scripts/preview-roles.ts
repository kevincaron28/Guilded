// Preview only, never merged: the role grade pages drawn from a made-up season (invented names), by this checkout's own code.
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { chromium, type Page } from "@playwright/test";
import { createLeaderboardPages, clearLeaderboardCaches, type LeaderRun, type LeaderPlayer, type LeaderboardStore } from "../src/services/public-leaderboard.js";
import { createWebApp, type WebRoute } from "../src/services/web-app.js";
import { memoryWebStore } from "../tests/helpers/memory-web-store.js";
import { ROUTE_BOSSES } from "../src/services/dungeon-bosses.js";
import { publicRules, snapshotRules } from "../src/services/public-score.js";
import { season2Proposal, SCORING_V2 } from "../src/services/dungeon-season2.js";
import { BOSS_SCORING_V2 } from "../src/services/dungeon-boss-scoring.js";
import { characterRoleGrades, loadRoleBoard, publicRunGrades, regradeRoleGrades, type GradeRun } from "../src/services/role-grades.js";
import { roleBoardBody, roleBoardJson } from "../src/services/role-board-web.js";

const tag = process.argv[2]!, samplePath = process.argv[3]!, OUT = process.argv[4]!, app = process.argv[5] === "app";
mkdirSync(OUT, { recursive: true });
const NOW = new Date("2027-01-10T12:00:00Z"), S2 = new Date("2026-12-09T23:00:00Z"), LIVE = "https://guildedwow.com";
const sample = JSON.parse(readFileSync(samplePath, "utf8")) as (GradeRun & { instanceId: number; endedAt: string })[];
const rows = sample.map((run) => ({ ...run, endedAt: new Date(run.endedAt), startedAt: new Date(new Date(run.endedAt).getTime() - run.durationSec! * 1000), reporters: 2, guildId: "g1", competitionData: { players: run.players.map((p) => ({ name: p.character, level: 60 })) },
  players: run.players.map((p, i) => ({ ...p, id: `${run.runRef}#${i}`, guild: "Sample Guild", roleGrade: null as number | null, roleGradeOf: null as number | null, roleGradeClassOf: null as number | null })) }));
const everyone = rows.flatMap((run) => run.players.map((player) => ({ player, run })));
const byId = new Map(everyone.map((row) => [row.player.id, row.player]));
const db = {
  officialSeason: { findFirst: async () => ({ startsAt: S2 }) }, guildSettings: { findMany: async () => [{ guildId: "g1", publicDungeonRunsSince: null }] },
  dungeonRun: { findMany: async () => rows },
  dungeonRunPlayer: {
    updateMany: async (args: { where: { id: { in: string[] } }; data: object }) => { for (const id of args.where.id.in) Object.assign(byId.get(id)!, args.data); return { count: args.where.id.in.length }; },
    findMany: async ({ where }: { where: { role?: string; roleGradeOf?: { gte: number }; character?: { equals: string }; run?: { instanceId?: number; endedAt?: { gte: Date; lte?: Date } } } }) => everyone.filter(({ player, run }) => player.roleGrade !== null
      && (!where.role || player.role === where.role) && (!where.roleGradeOf || (player.roleGradeOf ?? 0) >= where.roleGradeOf.gte) && (!where.character || player.character.toLowerCase() === where.character.equals.toLowerCase())
      && (!where.run?.instanceId || run.instanceId === where.run.instanceId) && (!where.run?.endedAt?.lte || (run.endedAt >= where.run.endedAt.gte && run.endedAt <= where.run.endedAt.lte))).map(({ player, run }) => ({ ...player, run }))
  }
} as never;
await regradeRoleGrades(db, NOW);
const leader = (run: (typeof rows)[number]): LeaderRun => { const route = ROUTE_BOSSES.find((r) => r.instanceId === run.instanceId)!; return {
  runId: run.runRef, instanceId: run.instanceId, routeKey: route.key, difficultyId: 0, dungeonName: route.name, durationSec: run.durationSec!, endedAt: run.endedAt, confirmations: 2, deaths: run.players.reduce((sum, p) => sum + (p.deaths ?? 0), 0), bracket: null, season: "S2",
  players: run.players.map((p) => ({ character: p.character, realm: "", className: p.class, role: p.role, level: 60, minLevel: 60, presentSec: run.durationSec!, guild: "Sample Guild" }) as unknown as LeaderPlayer),
  evidence: { startedAt: run.startedAt, completedBy: "final boss", encounters: route.bosses.filter((b) => !b.optional).map((b, i) => ({ id: b.ids[0], name: b.name, success: true, at: Math.round(run.endedAt.getTime() / 1000) - 60 * (route.bosses.length - i) })) } } as unknown as LeaderRun; };
const runs = rows.map(leader);
const store = { async run(id: string) { return runs.find((r) => r.runId === id) ?? null; }, async runs(q: { from?: Date; to?: Date; instanceId?: number }) { return runs.filter((r) => (!q.from || r.endedAt >= q.from) && (!q.to || r.endedAt < q.to) && (!q.instanceId || r.instanceId === q.instanceId)); },
  async characterRuns(name: string) { return runs.filter((r) => r.players.some((p) => p.character.toLowerCase() === name.toLowerCase())); }, async guilds() { return []; }, async guildRuns() { return []; }, async guildRoster() { return []; }, async guildStats() { return []; },
  async characterGrades(name: string) { return characterRoleGrades(db, name, NOW); }, async runGrades(run: LeaderRun) { return publicRunGrades(db, run); } } as unknown as LeaderboardStore;
const season2 = season2Proposal({ ...publicRules(), evidencePolicy: "current-v1" }, [], S2, "current-v1", SCORING_V2, BOSS_SCORING_V2).rules;
const calendar = [{ number: 2, name: "Season 2", start: S2, end: null, rules: snapshotRules(season2, S2) }];
const boardOf = (role: string | null) => loadRoleBoard(db, (role === "tank" ? "TANK" : role === "healer" ? "HEALER" : "DPS"), { now: NOW });
const roles: WebRoute = async (ctx, kit) => {
  if (ctx.request.path === "/leaderboards/roles.json") return { status: 200, headers: { "content-type": "application/json", "access-control-allow-origin": "*" }, body: JSON.stringify(roleBoardJson(await boardOf(ctx.request.query.get("role")))) };
  return ctx.request.path === "/leaderboards/roles/" ? kit.page(200, "Role grades", roleBoardBody(await boardOf(ctx.request.query.get("role")), ctx)) : null;
};
clearLeaderboardCaches();
const pages = createLeaderboardPages({ store, personal: null, now: () => NOW, calendar: async () => calendar as never });
const web = createWebApp({ store: memoryWebStore().store, auth: { clientId: "1", clientSecret: "x", siteUrl: LIVE, sessionSecret: "s".repeat(40) }, allows: () => true, postApplication: async () => null, routes: [roles, pages.route], now: () => NOW, fetch });
const root = resolve("dist/site");
const mime: Record<string, string> = { ".html": "text/html", ".json": "application/json", ".wasm": "application/wasm", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".ttf": "font/ttf", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
const answer = async (raw: string) => { const url = new URL(raw, "http://localhost:8811"); const path = url.pathname.replace(/^\/fr(?=\/)/, "").replace(/^\/forever(?=\/)/, "");
  return web.respond({ method: "GET", path, query: url.searchParams, headers: { host: "localhost" } }); };
const server = createServer((request, response) => { void (async () => {
  const url = new URL(request.url!, "http://localhost:8811"); let file = resolve(root, "." + decodeURIComponent(url.pathname)); if (url.pathname === "/webapp/") file = resolve(root, "webapp/index.html");
  if (mime[extname(file)] && file.startsWith(root) && existsSync(file)) { response.writeHead(200, { "content-type": mime[extname(file)]! }); response.end(readFileSync(file)); return; }
  const res = await answer(request.url!); response.writeHead(res?.status ?? 404, { "content-type": res?.headers["content-type"] ?? "text/html; charset=utf-8" }); response.end((res as { binaryBody?: Uint8Array } | null)?.binaryBody ?? res?.body ?? "");
})().catch((error) => { console.log("page error", request.url, error); response.writeHead(500); response.end("error"); }); });
await new Promise<void>((done) => server.listen(8811, "127.0.0.1", () => done()));
const tanks = await boardOf("tank"), hero = tanks.rows.find((r) => r.className === "PALADIN") ?? tanks.rows[0]!;
const heroRun = rows.find((r) => r.players.some((p) => p.character === hero.character) && r.instanceId === 289) ?? rows[0]!;
console.log("BOARDS " + JSON.stringify(Object.fromEntries(await Promise.all(["tank", "healer", "dps"].map(async (role) => [role, (await boardOf(role)).rows.slice(0, 12)])))));
const browser = await chromium.launch(), checks: unknown[] = [];
const facts = (page: Page) => page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - innerWidth, height: document.documentElement.scrollHeight, wide: [...document.querySelectorAll(".table-wrap")].filter((el) => el.scrollWidth > el.clientWidth + 1).length }));
for (const width of [390, 1280]) for (const lang of ["en", "fr"]) {
  const context = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, deviceScaleFactor: width === 390 ? 2 : 1, locale: lang }); await context.addInitScript("globalThis.__name = (f) => f"); const page = await context.newPage();
  for (const [name, path] of [["tanks", "/leaderboards/roles/?role=tank"], ["healers", "/leaderboards/roles/?role=healer"], ["dps", "/leaderboards/roles/?role=dps"], ["player", `/leaderboards/character/${encodeURIComponent(hero.character)}`], ["run", `/leaderboards/run/${heroRun.runRef}`]] as const) {
    await page.goto(`http://127.0.0.1:8811${path}${path.includes("?") ? "&" : "?"}lang=${lang}`, { waitUntil: "load" }); await page.waitForTimeout(400); const f = await facts(page); checks.push({ tag, name, lang, width, ...f });
    await page.screenshot({ path: `${OUT}/${tag}-${name}-${lang}-${width}.jpg`, type: "jpeg", quality: 74 });
    await page.screenshot({ path: `${OUT}/${tag}-${name}-${lang}-${width}-long.jpg`, type: "jpeg", quality: 60, fullPage: true, clip: { x: 0, y: 0, width, height: Math.min(f.height, width === 390 ? 3600 : 2400) } });
    if (name === "player" || name === "run") { const at = await page.evaluate((what) => { const h = [...document.querySelectorAll("h2")].find((el) => new RegExp(what).test(el.textContent ?? "")); return h ? Math.round(h.getBoundingClientRect().top + scrollY) : 0; }, name === "player" ? "Role grades|Notes par" : "Party|Groupe");
      await page.screenshot({ path: `${OUT}/${tag}-${name}-${lang}-${width}-grades.jpg`, type: "jpeg", quality: 78, fullPage: true, clip: { x: 0, y: Math.max(0, at - 12), width, height: 640 } }); }
  }
  await context.close();
}
if (app) for (const lang of ["en", "fr"]) for (const width of [390, 320]) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2, locale: lang === "fr" ? "fr-CA" : "en-US" }); const page = await context.newPage(); page.on("pageerror", (e) => console.log("app error", String(e).slice(0, 200)));
  await context.route(/\/leaderboards\/.*\.json|\/g\/|\/api\//, async (route) => { const url = new URL(route.request().url()); const res = await answer(url.pathname + url.search).catch(() => null); await route.fulfill({ status: res?.status ?? 404, headers: { "content-type": "application/json", "access-control-allow-origin": "*" }, body: res?.body ?? "{}" }); });
  try {
    await page.goto("http://127.0.0.1:8811/webapp/", { waitUntil: "load" }); await page.waitForTimeout(6000); await page.screenshot({ path: `${OUT}/app-open-${lang}-${width}.jpg`, type: "jpeg", quality: 60 });
    await page.getByText(lang === "fr" ? "FR" : "EN", { exact: true }).first().click({ timeout: 8000 }); await page.waitForTimeout(500);
    await page.getByText(lang === "fr" ? "Passer" : "Skip", { exact: true }).first().click({ timeout: 8000 }); await page.waitForTimeout(2500); await page.screenshot({ path: `${OUT}/app-open-${lang}-${width}.jpg`, type: "jpeg", quality: 60 });
    await page.getByText("Stats", { exact: true }).last().click({ timeout: 8000 }); await page.waitForTimeout(1200);
    await page.getByText(lang === "fr" ? "Plus" : "More", { exact: true }).first().click({ timeout: 8000 }); await page.waitForTimeout(800); await page.screenshot({ path: `${OUT}/app-more-${lang}-${width}.jpg`, type: "jpeg", quality: 60 });
    await page.getByText(lang === "fr" ? /Notes par r/ : /Role grades/).first().click({ timeout: 8000 }); await page.waitForTimeout(1500);
    for (const [role, label] of [["dps", "DPS"], ["tanks", "Tanks"], ["healers", lang === "fr" ? "Soigneurs" : "Healers"]] as const) { await page.getByText(label, { exact: true }).first().click({ timeout: 8000 }); await page.waitForTimeout(1200); await page.screenshot({ path: `${OUT}/app-${role}-${lang}-${width}.jpg`, type: "jpeg", quality: 74 }); }
  } catch (error) { console.log("app stop", lang, width, String(error).slice(0, 300)); await page.screenshot({ path: `${OUT}/app-stopped-${lang}-${width}.jpg`, type: "jpeg", quality: 60 }); }
  await context.close();
}
writeFileSync(`${OUT}/${tag}-checks.json`, JSON.stringify(checks, null, 1)); await browser.close(); server.close(); process.exit(0);
