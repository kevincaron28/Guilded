// TEMPORARY (PR #2014 pictures only, removed in the next commit): renders the guild rankings page with made-up guilds
// to dist/site/_pictures/ so the visual workflow can photograph the new written intro.
import { mkdirSync, writeFileSync } from "node:fs";
import { createLeaderboardPages, type LeaderboardStore, type LeaderRun } from "../src/services/public-leaderboard.js";
import { createWebApp } from "../src/services/web-app.js";
import { memoryWebStore } from "../tests/helpers/memory-web-store.js";

const NOW = new Date(process.env.PICTURE_NOW ?? "2026-11-10T20:00:00Z");
const BRACKET = process.env.PICTURE_BRACKET ?? "15-29";
const LEVEL = Number(process.env.PICTURE_LEVEL ?? 16);
const player = (character: string, className: string, role: string) => ({ character, realm: "Doomhowl", className, role, level: LEVEL, minLevel: LEVEL, presentSec: 1500 });
const run = (id: string, durationSec: number, players: ReturnType<typeof player>[]): LeaderRun => ({
  runId: id, instanceId: 389, dungeonName: "Ragefire Chasm", durationSec, endedAt: new Date(NOW.getTime() - 3600_000), deaths: 1, bracket: BRACKET, season: "2026-Q4", confirmations: 2, routeKey: null, difficultyId: 0,
  evidence: { startedAt: new Date(NOW.getTime() - 3600_000 - durationSec * 1000), completedBy: "final boss", encounters: [] }, players
} as LeaderRun);
const guilds = [
  { id: "g1", name: "Quebec Gold", slug: "quebec-gold", roster: ["kev", "amy", "luc"], runs: [run("a", 1250, [player("Kev", "Warrior", "TANK"), player("Amy", "Priest", "HEALER"), player("Luc", "Mage", "DPS")])] },
  { id: "g2", name: "Ashen Vanguard", slug: "ashen-vanguard", roster: ["tor", "mia"], runs: [run("b", 1400, [player("Tor", "Paladin", "TANK"), player("Mia", "Druid", "HEALER")])] },
  { id: "g3", name: "Night Watch", slug: "night-watch", roster: ["zed", "ivy"], runs: [run("c", 1600, [player("Zed", "Rogue", "DPS"), player("Ivy", "Shaman", "HEALER")])] }
];
const all = guilds.flatMap((g) => g.runs);
const store: LeaderboardStore = {
  async run(id) { return all.find((r) => r.runId === id) ?? null; },
  async runs() { return all; },
  async characterRuns(character) { return all.filter((r) => r.players.some((p) => p.character.toLowerCase() === character.toLowerCase())); },
  async guilds() { return guilds.map(({ id, name, slug }) => ({ id, name, slug, indexable: true })); },
  async guildRuns(id) { return guilds.find((g) => g.id === id)?.runs ?? []; },
  async guildRoster(id) { return guilds.find((g) => g.id === id)?.roster ?? []; },
  async guildStats(ids) { return ids.map((guildId) => ({ guildId, faction: "ALLIANCE", realm: "Doomhowl", members: 12, linked: 9, levelled: 8, at60: 3, levelSum: 400, duels: 7 })); }
} as LeaderboardStore;
const pages = createLeaderboardPages({ store, personal: null, now: () => NOW });
const app = createWebApp({ store: memoryWebStore().store, auth: null, allows: () => true, postApplication: async () => null, routes: [pages.route], now: () => NOW });
for (const [dir, target] of [["rankings", "/leaderboards/guilds/"], ["rankings-fr", "/leaderboards/guilds/?lang=fr"]] as const) {
  const url = new URL(target, "https://guildedwow.com");
  const page = await app.respond({ method: "GET", path: url.pathname, query: url.searchParams, headers: {} });
  mkdirSync(`dist/site/_pictures/${dir}`, { recursive: true });
  writeFileSync(`dist/site/_pictures/${dir}/index.html`, String((page as { body: string }).body));
  console.log(dir, (page as { status: number }).status);
}
