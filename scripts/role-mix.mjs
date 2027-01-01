// Preview only, never merged: counts the classes of this season's tanks, healers and DPS per dungeon from the public run lists. Counts only, no names.
const LIVE = "https://guildedwow.com";
const get = async (path) => { for (let i = 0; i < 3; i++) { const res = await fetch(LIVE + path, { headers: { "user-agent": "Mozilla/5.0 (preview build check)" } }).catch((e) => ({ ok: false, status: String(e) })); if (res.ok) return res.json(); console.log("live", res.status, path); await new Promise((d) => setTimeout(d, 1500)); } return null; };
const list = await get("/leaderboards/dungeon-runs.json?lang=en");
const seen = new Set(), out = {}, total = { TANK: {}, HEALER: {}, DPS: {} }; let runs = 0, capped = [];
for (const d of list?.dungeons ?? []) {
  const res = await get(`/leaderboards/dungeon-runs.json?lang=en&dungeon=${d.instanceId}${d.wing ? `&wing=${encodeURIComponent(d.wing)}` : ""}`);
  if (!res) continue;
  if (res.total > res.runs.length) capped.push([d.name, res.total]);
  const here = (out[d.name] ??= { runs: 0, TANK: {}, HEALER: {}, DPS: {} });
  for (const run of res.runs) { if (seen.has(run.runId)) continue; seen.add(run.runId); runs++; here.runs++;
    for (const p of run.players) { const role = p.role === "DAMAGER" ? "DPS" : p.role; if (!here[role]) continue; const c = p.className ?? "?"; here[role][c] = (here[role][c] ?? 0) + 1; total[role][c] = (total[role][c] ?? 0) + 1; } }
}
console.log("MIX " + JSON.stringify({ season: list?.season, runs, capped, total, out }));
