// Renders sample weekly recap cards (23 Dec 2026 redesign) to a folder, no network or database: `npx tsx scripts/weekly-recap-preview.ts <dir>`.
// The figures are samples, not a real week. Each card is checked against the card rules (24 px floor, 4.5:1 contrast).
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { assertCardRules } from "../src/services/card-kit.js";
import { drawWeeklyRecap } from "../src/services/card-weekly-recap.js";
import { weeklyReportCard } from "../src/services/weekly-card.js";
import type { WeeklyReport } from "../src/services/weekly-report.js";

const dir = process.argv[2] ?? "weekly-recap-preview";
mkdirSync(dir, { recursive: true });
const stats = (raids: number, bossKills: number, extra: Partial<WeeklyReport["guild"]> = {}) => ({ since: new Date(), raids, averageRaiders: 0, bossKills, lootCount: 0, gpSpent: 0, epAwarded: 0, newMembers: 0, applications: 0, topAttendance: [], topLoot: [], ...extra });

export const sampleWeek: WeeklyReport = {
  weekStart: new Date("2026-12-15T15:00:00Z"), weekEnd: new Date("2026-12-22T15:00:00Z"),
  guild: stats(0, 0, { newMembers: 4, applications: 2 }), previous: stats(0, 0),
  cores: [],
  dungeons: {
    runs: 241, completed: 212, previousCompleted: 174, firsts: [], records: [], marathon: { name: "Détergents", runs: 21 },
    topPoints: [{ name: "Détergents", points: 500, runs: 21 }, { name: "Deifo (Vaneesia)", points: 500, runs: 14 }, { name: "Hogotosensei", points: 500, runs: 11 }],
    fastest: [
      { dungeon: "Alcaz Prison", durationSec: 914, players: ["Daisuke", "Farf", "Elgrone", "Freecss", "Onsenfo"] },
      { dungeon: "Blackfathom Deeps", durationSec: 1933, players: ["Aeris", "Juiceworld", "Skysunder", "Tecla", "Kop"] },
      { dungeon: "Blackmaw Hold", durationSec: 282, players: ["Elgrone", "Im Birra", "Kop", "Tecla", "Farf"] },
      { dungeon: "City of Dalaran", durationSec: 1415, players: ["Adozen", "Largeboulas", "George", "Frothy", "Drezlak"] },
      { dungeon: "Deadmines", durationSec: 1788, players: ["Drezlak", "Frothy", "Ghosttusk", "Latte", "Mira"] },
      { dungeon: "Shadowfang Keep", durationSec: 1622, players: ["Torvak", "Elyss", "Bram"] }
    ]
  },
  raiderOfWeek: null, dungeonHero: { name: "Détergents", points: 500 },
  worldPvp: { kills: 49, defends: 3, helped: 5, deaths: 46 },
  extras: {
    raids: [{ instanceId: 3052, name: "Barrow Deeps", size: 10, total: 8, killed: 1, kills: [{ boss: "Chillhowl", first: true, durationSec: 252 }], tries: [{ boss: "Elder Tangleclaw", wipes: 7, bestPct: 0.18 }], artBoss: "Chillhowl" }],
    previousRaidBosses: 0,
    nextRaid: { title: "Barrow Deeps", at: new Date("2026-12-27T01:00:00Z"), signed: 8, seats: 10 },
    newSixties: [{ name: "Frothy", className: "Rogue" }, { name: "Juiceworld", className: "Hunter" }, { name: "Kop", className: "Paladin" }],
    joined: ["Mira", "Torvak", "Elyss", "Bram"], promoted: [{ name: "Deifo", rank: "Raider" }, { name: "Kop", rank: "Membre" }],
    pvp: { duels: 31, topDueler: { name: "Kop", wins: 9 }, bgPlayed: 8, bgWon: 5 },
    records: [{ kind: "clear", dungeonName: "Blackmaw Hold", valueSec: 282, previousSec: 313 }, { kind: "first", dungeonName: "Deadmines" }, { kind: "deathless", dungeonName: "City of Dalaran" }],
    donors: [
      { name: "Daisuke Freecss", gold: "125g 40s", items: [{ name: "Libram of Tenacity", count: 1 }] },
      { name: "Aeris Vale", gold: "50g", items: [] },
      { name: "Farf Lebrave", gold: "12g 50s", items: [{ name: "Runecloth", count: 60 }, { name: "Silk Cloth", count: 40 }, { name: "Peacebloom", count: 12 }] },
      { name: "Mira Stone", gold: null, items: [{ name: "Linen Cloth", count: 80 }, { name: "Copper Ore", count: 20 }] },
      { name: "Torvak Roy", gold: null, items: [{ name: "Major Healing Potion", count: 10 }] },
      { name: "Elyss Martin", gold: null, items: [{ name: "Tigerseye", count: 5 }] }, { name: "Bram Caron", gold: null, items: [{ name: "Silverleaf", count: 4 }] }, { name: "Kop Tremblay", gold: null, items: [{ name: "Wool Cloth", count: 2 }] }
    ]
  }
};

const quiet: WeeklyReport = { ...sampleWeek, guild: stats(0, 0), dungeons: { ...sampleWeek.dungeons, runs: 40, completed: 38, previousCompleted: 52, fastest: sampleWeek.dungeons.fastest.slice(0, 2), topPoints: sampleWeek.dungeons.topPoints.slice(0, 1), marathon: null },
  worldPvp: null, extras: { ...sampleWeek.extras!, raids: [], nextRaid: null, newSixties: [], joined: [], promoted: [], pvp: null, records: [], donors: sampleWeek.extras!.donors!.slice(0, 3) } };

for (const [name, report, lang] of [["full-fr", sampleWeek, "fr"], ["full-en", sampleWeek, "en"], ["quiet-fr", quiet, "fr"]] as const) {
  const card = weeklyReportCard(report, lang, "America/Toronto");
  card.subtitle += lang === "fr" ? " · EXEMPLE" : " · SAMPLE";
  const { png, report: rules } = await drawWeeklyRecap(card);
  assertCardRules(rules);
  writeFileSync(join(dir, `weekly-recap-${name}.png`), png);
  console.log(`weekly-recap-${name}.png`);
}
