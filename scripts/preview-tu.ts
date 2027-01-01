// Preview only (never merged): writes the French leaderboard pages with made-up players, for before and after pictures.
import { mkdirSync, writeFileSync } from "node:fs";
import { createLeaderboardPages, type LeaderboardStore, type LeaderRun } from "../src/services/public-leaderboard.js";
import { createWebApp, type WebResponse } from "../src/services/web-app.js";
import { memoryWebStore } from "../tests/helpers/memory-web-store.js";
const out = process.argv[2]!, NOW = new Date("2026-11-10T20:00:00Z");
mkdirSync(out, { recursive: true });
const player = (character: string, className: string, role: string) => ({ character, realm: "WoW Forever", className, role, level: 16, minLevel: 16 });
const crew = [player("Aldric Stonehelm", "Warrior", "TANK"), player("Mélodie Dawnwhistle", "Priest", "HEALER"), player("Tobias Rook", "Mage", "DPS"), player("Garrick Ashvale", "Warrior", "DPS"), player("Nessa Quillfeather", "Warlock", "DPS")];
const run = (id: string, sec: number, hoursAgo: number): LeaderRun => { const endedAt = new Date(NOW.getTime() - hoursAgo * 3_600_000); return { runId: id, instanceId: 389, dungeonName: "Ragefire Chasm", durationSec: sec, endedAt, deaths: 1, bracket: "15-29", season: "2026-Q4", confirmations: 2, routeKey: null, difficultyId: 0,
  evidence: { startedAt: new Date(endedAt.getTime() - sec * 1000), completedBy: "final boss", encounters: [] }, players: crew.map((p) => ({ ...p, presentSec: sec })) }; };
const all = [run("a", 1500, 30), run("b", 1260, 6)];
const store: LeaderboardStore = { async run(id) { return all.find((r) => r.runId === id) ?? null; }, async runs(q) { return all.filter((r) => (!q.from || r.endedAt >= q.from) && (!q.to || r.endedAt < q.to)); },
  async characterRuns(name) { return all.filter((r) => r.players.some((p) => p.character.toLowerCase() === name.toLowerCase())); }, async guilds() { return [{ id: "g1", name: "Lantern Watch", slug: "lantern-watch", indexable: true }]; },
  async guildRuns() { return all; }, async guildRoster() { return crew.map((p) => p.character.toLowerCase()); }, async guildStats(ids) { return ids.map((guildId) => ({ guildId, faction: "HORDE", realm: "", members: 12, linked: 9, levelled: 8, at60: 3, levelSum: 400, duels: 7 })); } };
const pages = createLeaderboardPages({ store, personal: {} as never, now: () => NOW });
const app = createWebApp({ store: memoryWebStore().store, auth: { clientId: "1", clientSecret: "x", siteUrl: "https://guildedwow.com", sessionSecret: "s".repeat(40) }, allows: () => true, postApplication: async () => null, routes: [pages.route], meSections: [], now: () => NOW, fetch });
for (const [name, target] of [["players", "/leaderboards/characters/?class=Druid&lang=fr"], ["guilds", "/leaderboards/guilds/?lang=fr"], ["character", "/leaderboards/character/Aldric%20Stonehelm-WoW%20Forever?lang=fr"], ["dungeons", "/leaderboards/dungeons/?lang=fr"]] as const) {
  const url = new URL(target, "https://guildedwow.com");
  const response = await app.respond({ method: "GET", path: url.pathname, query: url.searchParams, headers: {} }) as WebResponse;
  writeFileSync(`${out}/${name}.html`, String(response.body));
}
