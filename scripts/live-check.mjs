// Preview branch only: where on each page a cut name stands. Read-only.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
const LIVE = "https://guildedwow.com", OUT = "live-out"; rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const ua = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140 Safari/537.36", "accept-language": "en-US" };
const L = "/forever/leaderboards", out = [];
for (const path of [L + "/characters/?q=ubt&season=s1", L + "/guild/quebec-gold?season=s1", L + "/guild/hive-wow-forever-2467ee", L + "/guild/unbroken-bond-wow-forever-5f9c7d", L + "/guild/arasaka-wow-forever-135347", L + "/guild/insanos-wow-forever-c290f4", L + "/character/N%C3%B8%20ubt-WoW%20Forever", L + "/character/N%C3%B8%20%C3%B8ubt-WoW%20Forever", L + "/character/N%C3%B8%20%C3%90%C3%B8ubt-WoW%20Forever", L + "/run/cmxflumsm1dkq3cqzuglets2q", L + "/run/cmy7dzpcv07pn6zqztwiypkcl", L + "/run/cmy7dzpdd07pv6zqz4k3aipmp", "/g/quebec-gold/guild.json"]) {
  const res = await fetch(LIVE + path, { headers: ua }), body = (await res.text()).replace(/<(script|style)[\s\S]*?<\/\1>/g, " ");
  const spots = [...body.matchAll(/Nø (?:øubt|ubt|Ubt|Ðøubt|øg|øt|tøx)/gu)].map((m) => body.slice(Math.max(0, m.index - 260), m.index + 260).replace(/\s+/g, " "));
  out.push({ path, status: res.status, spots: spots.slice(0, 14), count: spots.length }); await new Promise((r) => setTimeout(r, 300));
}
writeFileSync(`${OUT}/report.json`, JSON.stringify(out, null, 1));
