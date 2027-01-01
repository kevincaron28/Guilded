// Preview only, never merged: the real parties of the live runs that still cut a name, drawn by this branch. Reads public pages only.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { createLeaderboardPages, withLostLetters, type LeaderPlayer, type LeaderRun, type LeaderboardStore } from "../src/services/public-leaderboard.js";
import { createWebApp } from "../src/services/web-app.js";
import { memoryWebStore } from "../tests/helpers/memory-web-store.js";
import { lostLetterBook, withWholeNames } from "../src/services/lost-letters.js";
import { publicRules, rateRun } from "../src/services/public-score.js";
const LIVE = "https://guildedwow.com", OUT = "live-out"; rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const ua = { "user-agent": "Mozilla/5.0 (preview build check)", "accept-language": "en-US" };
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").trim();
const ids = ["cmxflumsm1dkq3cqzuglets2q", "cmxfk8pu4150m3cqzkf5jtv1j", "cmxfh0zbv133l3cqz77o74i3p", "cmy7dzpcv07pn6zqztwiypkcl", "cmy7dzpdd07pv6zqz4k3aipmp"];
const roster = ((await (await fetch(`${LIVE}/g/quebec-gold/guild.json`, { headers: ua })).json()) as { armory: { rows: { name: string }[] } }).armory.rows;
// The live site shows these four whole on Race to 60: an addon reported them. The guild's roster holds the cut ones.
const book = lostLetterBook([], undefined, ["Nø Ðøubt", "Nø Ðøg", "Nø Ðøt", "Nø Ðtøx"], roster.map((r) => r.name));
const report: unknown[] = [{ roster: roster.length, changed: withWholeNames(roster, book).filter((r, i) => r.name !== roster[i]!.name).map((r) => r.name) }], runs: LeaderRun[] = [];
for (const id of ids) {
  const html = await (await fetch(`${LIVE}/forever/leaderboards/run/${id}?lang=en`, { headers: ua })).text();
  const part = html.slice(html.indexOf("<h2>Party")), rows = [...part.slice(0, part.indexOf("</table>")).matchAll(/<tr><td>([\s\S]*?)<\/td><td[^>]*>([\s\S]*?)<\/td><td[^>]*>([\s\S]*?)<\/td><td[^>]*>([\s\S]*?)<\/td>/g)];
  const players = rows.map((m): LeaderPlayer => ({ character: plain(m[1]!), realm: "", className: plain(m[2]!) || null, role: plain(m[3]!) ? plain(m[3]!).toUpperCase() : null, level: Number(plain(m[4]!)) || null, presentSec: 1800 }));
  const title = plain(/<h1>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? ""), clock = /clear|(\d+):(\d\d)/.exec(/<title>([\s\S]*?)<\/title>/.exec(html)?.[1]?.match(/\d+:\d\d/)?.[0] ?? "30:00")!;
  const sec = Number(clock[1]) * 60 + Number(clock[2]), endedAt = new Date("2026-12-09T20:00:00Z");
  const raw = { runId: id, instanceId: 230, dungeonName: title, durationSec: sec, endedAt, deaths: 0, bracket: "60", season: "2026-Q4", confirmations: 1, routeKey: null, difficultyId: 0, evidence: { startedAt: new Date(endedAt.getTime() - sec * 1000), completedBy: "final boss", encounters: [] }, players } as unknown as LeaderRun;
  const [shown] = withLostLetters([raw], book); runs.push(shown!);
  report.push({ id, title, live: players.map((p) => `${p.character} · ${p.className ?? "-"} ${p.role ?? "-"} ${p.level ?? "-"}`), sameScore: JSON.stringify(rateRun(raw, publicRules())) === JSON.stringify(rateRun(shown!, publicRules())) });
}
const store = { async run(id: string) { return runs.find((r) => r.runId === id) ?? null; }, async runs() { return runs; }, async guilds() { return []; } } as unknown as LeaderboardStore;
const pages = createLeaderboardPages({ store, personal: null, now: () => new Date() });
const app = createWebApp({ store: memoryWebStore().store, auth: { clientId: "1", clientSecret: "x", siteUrl: LIVE, sessionSecret: "s".repeat(40) }, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => new Date(), fetch });
const get = async (path: string) => { const url = new URL(path, LIVE); return app.respond({ method: "GET", path: url.pathname, query: url.searchParams, headers: {} } as never) as Promise<{ status: number; body: string | Buffer }>; };
const browser = await chromium.launch();
for (const [i, id] of ids.entries()) for (const lang of ["en", "fr"]) {
  const res = await get(`/leaderboards/run/${id}?lang=${lang}`), html = String(res.body), part = html.slice(html.indexOf("<h2>" + (lang === "en" ? "Party" : "Groupe")));
  report.push({ id, lang, status: res.status, party: plain(part.slice(0, part.indexOf("</h2>"))), names: [...part.slice(0, part.indexOf("</table>")).matchAll(/<tr><td>([\s\S]*?)<\/td>/g)].map((m) => plain(m[1]!)), description: /name="description" content="([^"]*)"/.exec(html)?.[1] });
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  await page.setContent(html.replace("<head>", `<head><base href="${LIVE}/">`)); await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/run-${i}-${lang}.jpg`, type: "jpeg", quality: 70, fullPage: true }); await page.close();
  if (lang === "en") { const card = await get(`/leaderboards/run/${id}/card.png?lang=en`); report.push({ id, card: card.status }); if (card.status === 200) writeFileSync(`${OUT}/card-${i}.png`, (card as unknown as { binaryBody: Buffer }).binaryBody); }
}
await browser.close();
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
