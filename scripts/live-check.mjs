// Preview branch only: the two player links, read live in both languages. Read-only.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
const LIVE = "https://guildedwow.com", OUT = "live-out"; rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const ua = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140 Safari/537.36", "accept-language": "en-US" };
const L = "/forever/leaderboards", plain = (h) => h.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), out = { at: new Date().toISOString(), pages: [] };
const get = async (p) => { const r = await fetch(LIVE + p, { headers: ua, redirect: "follow" }); await new Promise((d) => setTimeout(d, 300)); return { status: r.status, url: r.url, body: await r.text() }; };
const read = async (from, href, lang) => { const p = href.replace(/&amp;/g, "&"), r = await get(p + (/[?&]lang=/.test(p) ? "" : (p.includes("?") ? "&" : "?") + "lang=" + lang)), t = plain(r.body);
  out.pages.push({ from, lang, href, status: r.status, title: plain(/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(r.body)?.[1] ?? ""), score: plain(/<section class="pscore">([\s\S]*?)<\/section>/.exec(r.body)?.[1] ?? "").slice(0, 200), runLinks: new Set([...r.body.matchAll(/\/leaderboards\/run\/([a-z0-9]+)/g)].map((m) => m[1])).size,
    empty: /No public run yet|Aucun essai public/.test(t), pvp: /<h2>PvP<\/h2>([\s\S]{0,400})/.exec(r.body) ? plain(/<h2>PvP<\/h2>([\s\S]{0,400})/.exec(r.body)[1]).slice(0, 90) : null, follow: /data-href="([^"]*)"/.exec(r.body)?.[1] ?? null, cut: [...t.matchAll(/Nø (?:øubt|ubt|Ubt)/gu)].length });
  return r; };
for (const lang of ["en", "fr"]) {
  const own = await read("player page", `${L}/character/N%C3%B8%20ubt-WoW%20Forever`, lang);
  await read("Follow button", /data-href="([^"]*)"/.exec(own.body)?.[1] ?? "/missing", lang);
  const guild = await get(`${L}/guild/quebec-gold?lang=${lang}`);
  const links = [...new Set([...guild.body.matchAll(/href="([^"]*\/character\/N%C3%B8%20[^"]*)"/g)].map((m) => m[1]))];
  out[`guildLinks-${lang}`] = links; for (const l of links) await read("guild page", l, lang);
}
writeFileSync(`${OUT}/report.json`, JSON.stringify(out, null, 1));
