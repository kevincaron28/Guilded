// Preview branch only: which public pages and data still print a cut name. Read-only, slow on purpose.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
const LIVE = "https://guildedwow.com", OUT = "live-out"; rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const ua = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140 Safari/537.36", "accept-language": "en-US" };
const MAX = 420, seen = new Set(), queue = [];
const add = (path) => { const clean = path.replace(/&amp;/g, "&").replace(/#.*/, "").replace(/[?&]lang=(en|fr)/, ""); if (!seen.has(clean) && seen.size < 4000) { seen.add(clean); queue.push(clean); } };
const L = "/forever/leaderboards";
["/", "/forever/", "/quebec-gold/", "/g/quebec-gold/", L + "/", L + "/dungeons/", L + "/characters/", L + "/characters/?q=ubt&season=s1", L + "/characters/?q=ubt&season=all", L + "/characters/?q=ubt", L + "/guilds/", L + "/guild/quebec-gold", L + "/guild/quebec-gold?period=week", L + "/guild/quebec-gold?season=s1", L + "/levels/?q=N%C3%B8", L + "/levels/?q=N%C3%B8&source=armory", L + "/roles/?role=dps", L + "/roles/?role=tank", L + "/roles/?role=healer", L + "/pvp/", L + "/duels/", L + "/raids/", L + "/compare/", "/forever/players/", "/forever/recruitment/", "/forever/recruitment/guilds/", L + "/character/N%C3%B8%20ubt-WoW%20Forever", L + "/character/N%C3%B8%20%C3%B8ubt-WoW%20Forever",
  ...["boards.json?dungeons=1&limit=50", "boards.json?player=N%C3%B8%20ubt&detail=1", "boards.json?player=N%C3%B8%20%C3%90%C3%B8ubt&detail=1", "summary.json", "levels.json", "roles.json", "duels.json", "pvp.json", "raids.json", "dungeon-runs.json"].map((f) => L + "/" + f)].forEach(add);
for (const id of [33, 36, 43, 47, 48, 70, 90, 109, 129, 189, 209, 229, 230, 289, 329, 349, 389, 429]) { add(`${L}/dungeon-runs.json?dungeon=${id}`); add(`${L}/dungeons/?dungeon=${id}&season=all`); }
const text = (html) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, "\u0001").replace(/&#39;|&#x27;/g, "'").replace(/&amp;/g, "&");
const cased = (w, up) => { const f = w.charAt(0); return f.toLowerCase() !== f.toUpperCase() && f === (up ? f.toUpperCase() : f.toLowerCase()); };
const cut = (n) => { const w = n.split(" "); return w.length === 2 && w.some((x) => cased(x, true)) && w.some((x) => cased(x, false)); };
const report = { at: new Date().toISOString(), pages: [], names: {} };
while (queue.length && report.pages.length < MAX) {
  const path = queue.shift(); let body = "", status = 0;
  try { const res = await fetch(LIVE + path, { headers: ua }); status = res.status; body = await res.text(); } catch (e) { status = String(e).slice(0, 60); }
  const isJson = path.includes(".json"), hits = new Set(), t = isJson ? body : text(body);
  for (const m of t.matchAll(/Nø [^\s\u0001",·<]+/gu)) if (!/^Nø (Ðøubt|Ðøg|Ðøt|Ðtøx)/.test(m[0])) hits.add(m[0]);
  const names = isJson ? [...body.matchAll(/"(?:name|player|character|winner|loser|displayName)":"([^"]+)"/g)].map((m) => m[1]) : [...body.matchAll(/<a[^>]*\/character\/[^>]*>([\s\S]*?)<\/a>/g)].map((m) => text(m[1]).replace(/\u0001/g, "").trim());
  for (const n of names) if (cut(n)) hits.add(n);
  report.pages.push({ path, status, hits: [...hits] }); for (const h of hits) (report.names[h] ??= []).push(path);
  if (!isJson && status === 200) for (const m of body.matchAll(/href="(\/forever\/leaderboards\/(?:run|dungeons|duels|raids|pvp|guild|roles|characters|levels|week|compare)[^"]*|\/forever\/players\/[^"]*)"/g)) {
    const p = m[1]; if (/card\.png|compare|sitemap|source=armory/.test(p)) continue;
    if (/\/run\//.test(p) && !/N%C3%B8|dungeons|guild|^\/forever\/leaderboards\/$/.test(path)) continue; add(p); }
  await new Promise((r) => setTimeout(r, 250));
}
report.left = queue.length; writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
